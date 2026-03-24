# Weather Markets — Forecast Backend

## What this does
- Receives hourly weather data from your Google Apps Script each morning
- Sends each location's data to Claude API for over/undershoot analysis
- Stores results and serves them to your forecast dashboard

---

## Deploy to Railway (free, ~5 minutes)

### Step 1 — Create a GitHub repo
1. Go to github.com → New repository → name it `weather-backend`
2. Upload all files from this folder into it (drag & drop on GitHub works)

### Step 2 — Deploy on Railway
1. Go to railway.app → New Project → Deploy from GitHub repo
2. Select your `weather-backend` repo
3. Railway will auto-detect it as a Node.js app

### Step 3 — Set environment variables
In Railway → your project → Variables tab, add:

| Variable | Value |
|---|---|
| `ANTHROPIC_API_KEY` | Your Anthropic API key (from console.anthropic.com) |
| `WEBHOOK_SECRET` | Any random string, e.g. `wx-secret-abc123` (you choose this) |

### Step 4 — Get your Railway URL
Railway gives you a URL like `https://weather-backend-production-xxxx.up.railway.app`
Copy it — you'll need it in both steps below.

---

## Update your Apps Script

1. Open your existing Apps Script
2. Paste the contents of `apps-script-addition.js` at the **bottom**
3. Update these two lines at the top of that addition:
   ```javascript
   const BACKEND_URL = 'https://YOUR-APP.railway.app/api/forecast';
   const WEBHOOK_SECRET = 'wx-secret-abc123'; // must match Railway env var
   ```
4. At the very end of `runFullForecastPipeline()`, add:
   ```javascript
   sendToBackend();
   ```
5. Set a time-driven trigger: Apps Script → Triggers → Add Trigger
   - Function: `runFullForecastPipeline`
   - Time: 7am ET daily

---

## Set up your forecast dashboard

1. Host `forecast.html` alongside your existing `pnl-tracker.html`
   (both can go in the same Netlify Drop)
2. Open the forecast page → enter your Railway URL → click Save
3. The page auto-refreshes every 5 minutes

---

## Test it manually

Before waiting for 7am, test the pipeline:
1. Open Apps Script → run `runFullForecastPipeline` manually
2. Check the Apps Script execution log — should see `✅ Backend notified`
3. Open your forecast dashboard → click Refresh → results should appear

---

## Get your Anthropic API key
1. Go to console.anthropic.com
2. API Keys → Create Key
3. Paste it as the `ANTHROPIC_API_KEY` env var in Railway

Cost estimate: ~7 locations × ~$0.003 per analysis = ~$0.02/day = ~$7/year
