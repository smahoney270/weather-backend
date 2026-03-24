const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.static('public'));

const DB_PATH = path.join(__dirname, 'data.json');

function readDB() {
  if (!fs.existsSync(DB_PATH)) return { forecasts: [] };
  try { return JSON.parse(fs.readFileSync(DB_PATH, 'utf8')); }
  catch { return { forecasts: [] }; }
}

function writeDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

async function analyzeWithClaude(locationName, hourlyRows) {
  const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
  if (!ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY not set');

  const headers = [
    'Hour (ET)', 'GFS F', 'ECMWF F', 'NBM F', 'TomorrowIO F', 'WeatherAPI F',
    'Dew Pt F', 'Cloud %', 'PBL (m)',
    'Wind mph', 'Wind Dir deg',
    '950hPa', '925hPa', '850hPa', '800hPa', '750hPa', '700hPa'
  ];

  const tableLines = [headers.join('\t')];
  for (const row of hourlyRows) {
    tableLines.push([
      row.datetime,
      row.gfs, row.ecmwf, row.nbm, row.tomorrow, row.weatherapi,
      row.dewPoint, row.cloudCover, row.pbl,
      row.windSpeed, row.windDir,
      row.t950, row.t925, row.t850, row.t800, row.t750, row.t700
    ].join('\t'));
  }

  const table = tableLines.join('\n');

  const promptLines = [
    'You are an expert meteorologist analyzing whether today\'s high temperature at a weather station',
    'is likely to OVERSHOOT or UNDERSHOOT the model forecast, or come in on target.',
    '',
    'Location: ' + locationName,
    '',
    'Hourly forecast data:',
    '',
    table,
    '',
    'Analyze every factor below using actual numbers from the data. Be direct and specific.',
    'This is used for real betting decisions on temperature prediction markets.',
    '',
    'Return ONLY valid JSON — no markdown fences, no preamble — in this exact shape:',
    '{',
    '  "location": "LOCATION_NAME",',
    '  "verdict": "OVERSHOOT",',
    '  "confidence": "MEDIUM",',
    '  "analysis": {',
    '    "modelAgreement": "...",',
    '    "pbl": "...",',
    '    "elevationTemps": "...",',
    '    "dewPoint": "...",',
    '    "cloudCover": "...",',
    '    "wind": "...",',
    '    "risks": "..."',
    '  },',
    '  "conclusion": "..."',
    '}',
    '',
    'Field definitions:',
    '',
    'verdict: OVERSHOOT means models are running cold and the actual high will exceed forecast.',
    'UNDERSHOOT means models are running warm and the actual will fall short.',
    'ON TARGET means models look well-calibrated.',
    '',
    'confidence: HIGH = multiple factors clearly aligned in one direction.',
    'MEDIUM = signal is reasonably clear with some uncertainty.',
    'LOW = significant competing factors or wide model spread.',
    '',
    'analysis.modelAgreement: Compare all five model temps hour by hour especially during peak heating',
    '11am to 5pm local time. Report the specific degree spread during peak hours.',
    'Which model runs hottest, which coldest, and by how much?',
    '',
    'analysis.pbl: Report actual PBL height values during peak heating hours.',
    'PBL above 1500m means strong mixing, can push temps above guidance.',
    'PBL below 800m means suppressed mixing, caps heating.',
    'Is PBL rising aggressively or plateauing early?',
    '',
    'analysis.elevationTemps: Examine all pressure levels 950 925 850 800 750 700 hPa.',
    'A warm 850 and 700 hPa layer relative to surface supports stronger surface heating.',
    'Note any inversions. How does mid-level temp compare to seasonal norms for this location?',
    '',
    'analysis.dewPoint: Report dew point specifically during peak heating hours.',
    'Above 60F adds moisture and promotes clouds, limits max temp.',
    'Below 35F means dry air, favors strong sensible heating.',
    'Is dew point dropping through the day (drying out) or rising (moistening)?',
    '',
    'analysis.cloudCover: Report cloud cover percent hour by hour during peak heating 11am to 5pm.',
    'Under 20 percent means unimpeded heating. 40 to 60 percent or more is a meaningful suppressor.',
    'Is cloud cover burning off in the morning or building in the afternoon?',
    '',
    'analysis.wind: Report speed and direction through the day.',
    'Winds above 15mph increase mixing and can raise surface temps.',
    'Onshore or maritime directions advect cooler moister air.',
    'Calm morning winds may let nocturnal inversion linger and delay heating.',
    'Does wind direction shift during the day?',
    '',
    'analysis.risks: State explicitly what could flip the verdict.',
    'Give at least one specific quantified risk scenario even if confidence is HIGH.',
    'Example: The primary risk to the OVERSHOOT call is cloud cover.',
    'If afternoon coverage exceeds 40 percent rather than the forecast 15 percent,',
    'heating will be significantly suppressed and temps could come in 2 to 3F below models.',
    '',
    'conclusion: 2 to 3 sentences. Start with verdict and confidence level.',
    'Name the 1 to 2 most decisive factors. Plain English.',
  ];

  const prompt = promptLines.join('\n');

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: 2048,
      messages: [{ role: 'user', content: prompt }]
    })
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error('Claude API error ' + response.status + ': ' + err);
  }

  const data = await response.json();
  const raw = data.content?.[0]?.text || '';
  const clean = raw.replace(/```json|```/g, '').trim();
  const jsonMatch = clean.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('Could not parse Claude response as JSON');
  const parsed = JSON.parse(jsonMatch[0]);
  // Ensure location is always set correctly
  parsed.location = locationName;
  return parsed;
}

// POST /api/forecast — called by Apps Script
app.post('/api/forecast', async (req, res) => {
  const { date, locations, secret } = req.body;

  if (secret !== process.env.WEBHOOK_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (!date || !Array.isArray(locations) || !locations.length) {
    return res.status(400).json({ error: 'Missing date or locations' });
  }

  console.log('[' + new Date().toISOString() + '] Forecast received for ' + date + ' — ' + locations.length + ' locations');

  const results = [];
  const errors = [];

  for (const loc of locations) {
    try {
      console.log('  Analyzing ' + loc.name + '...');
      const analysis = await analyzeWithClaude(loc.name, loc.rows);
      results.push(analysis);
      console.log('  OK ' + loc.name + ': ' + analysis.verdict + ' (' + analysis.confidence + ')');
    } catch (e) {
      console.error('  ERR ' + loc.name + ': ' + e.message);
      errors.push({ location: loc.name, error: e.message });
      results.push({
        location: loc.name,
        verdict: 'ERROR',
        confidence: 'LOW',
        analysis: { modelAgreement: '', pbl: '', elevationTemps: '', dewPoint: '', cloudCover: '', wind: '', risks: '' },
        conclusion: 'Analysis failed: ' + e.message
      });
    }
  }

  const db = readDB();
  db.forecasts = db.forecasts.filter(f => f.date !== date);
  db.forecasts.unshift({ date, generatedAt: new Date().toISOString(), results, errors: errors.length ? errors : undefined });
  db.forecasts = db.forecasts.slice(0, 30);
  writeDB(db);

  res.json({ success: true, date, analysed: results.length, errors: errors.length });
});

app.get('/api/forecast/latest', (req, res) => {
  const db = readDB();
  res.json(db.forecasts[0] || null);
});

app.get('/api/forecast/:date', (req, res) => {
  const db = readDB();
  const entry = db.forecasts.find(f => f.date === req.params.date) || null;
  if (!entry) return res.status(404).json({ error: 'Not found' });
  res.json(entry);
});

app.get('/api/forecast', (req, res) => {
  const db = readDB();
  res.json(db.forecasts.map(f => ({ date: f.date, generatedAt: f.generatedAt })));
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Weather backend running on port ' + PORT));
