/***********************
 * ADD THIS TO THE BOTTOM OF YOUR EXISTING APPS SCRIPT
 * Then update runFullForecastPipeline() to call sendToBackend()
 * at the very end (after summarizeForecastData())
 ***********************/

// ── Step 1: Update runFullForecastPipeline ─────────────────────────
// At the very end of runFullForecastPipeline(), AFTER summarizeForecastData(),
// add this one line:
//
//   sendToBackend();
//
// That's it. The rest is handled below.


// ── Step 2: Config — update these two values ───────────────────────
const BACKEND_URL = 'https://YOUR-APP.railway.app/api/forecast'; // ← paste your Railway URL here
const WEBHOOK_SECRET = 'YOUR_SECRET_HERE';                        // ← must match Railway env var


// ── Step 3: Paste this entire function into your script ────────────
function sendToBackend() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME); // uses your existing SHEET_NAME constant
  if (!sheet) {
    console.warn('sendToBackend: Forecast Data sheet not found, skipping.');
    return;
  }

  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const rows = data.slice(1);

  // Column index helpers (matches your existing header row exactly)
  const col = name => headers.indexOf(name);
  const iLoc      = col('Location');
  const iDatetime = col('Datetime (ET)');
  const iGFS      = col('Temp (GFS °F)');
  const iECMWF    = col('Temp (ECMWF °F)');
  const iNBM      = col('Temp (NBM °F)');
  const iTomorrow = col('Temp (TomorrowIO °F)');
  const iWeather  = col('Temp (WeatherAPI °F)');
  const iDew      = col('Dew Point (°F)');
  const iCloud    = col('Cloud Cover (%)');
  const iPBL      = col('PBL Height (m)');
  const iWindSpd  = col('Wind Speed 10m (mph)');
  const iWindDir  = col('Wind Dir 10m (deg)');
  const iT950     = col('Temp 950 hPa (GFS °F)');
  const iT925     = col('Temp 925 hPa (GFS °F)');
  const iT850     = col('Temp 850 hPa (GFS °F)');
  const iT800     = col('Temp 800 hPa (GFS °F)');
  const iT750     = col('Temp 750 hPa (GFS °F)');
  const iT700     = col('Temp 700 hPa (GFS °F)');

  // Group rows by location
  const byLocation = {};
  for (const row of rows) {
    const locName = row[iLoc];
    if (!locName) continue;
    if (!byLocation[locName]) byLocation[locName] = [];
    byLocation[locName].push({
      datetime:   row[iDatetime],
      gfs:        row[iGFS],
      ecmwf:      row[iECMWF],
      nbm:        row[iNBM],
      tomorrow:   row[iTomorrow],
      weatherapi: row[iWeather],
      dewPoint:   row[iDew],
      cloudCover: row[iCloud],
      pbl:        row[iPBL],
      windSpeed:  row[iWindSpd],
      windDir:    row[iWindDir],
      t950:       row[iT950],
      t925:       row[iT925],
      t850:       row[iT850],
      t800:       row[iT800],
      t750:       row[iT750],
      t700:       row[iT700]
    });
  }

  const today = Utilities.formatDate(new Date(), 'America/New_York', 'yyyy-MM-dd');

  const payload = {
    secret: WEBHOOK_SECRET,
    date: today,
    locations: Object.entries(byLocation).map(([name, rows]) => ({ name, rows }))
  };

  const options = {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };

  try {
    const response = UrlFetchApp.fetch(BACKEND_URL, options);
    const code = response.getResponseCode();
    const body = response.getContentText();
    if (code === 200) {
      console.log(`✅ Backend notified successfully: ${body}`);
    } else {
      console.warn(`⚠️ Backend returned ${code}: ${body}`);
    }
  } catch (e) {
    console.warn(`❌ Failed to notify backend: ${e}`);
  }
}
