

const path = require('path');
const express = require('express');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;

const ADZUNA_APP_ID = process.env.ADZUNA_APP_ID;
const ADZUNA_APP_KEY = process.env.ADZUNA_APP_KEY;
const ADZUNA_BASE_URL = 'https://api.adzuna.com/v1/api/jobs';

const SUPPORTED_COUNTRIES = [
  'gb', 'us', 'at', 'au', 'be', 'br', 'ca', 'de', 'es',
  'fr', 'in', 'it', 'mx', 'nl', 'nz', 'pl', 'sg', 'za'
];

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', server: process.env.SERVER_NAME || 'unknown', time: new Date().toISOString() });
});

// Fetch a single Adzuna analytics endpoint with a timeout, returning
// either { ok: true, data } or { ok: false, error } — never throws, so one
// slow/failing panel never takes the other three down with it.
async function fetchAdzunaEndpoint(endpoint, params) {
  const url = `${ADZUNA_BASE_URL}/${endpoint}?${params.toString()}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (!response.ok) {
      const detail = await response.text();
      return { ok: false, error: `Status ${response.status}`, detail: detail.slice(0, 200) };
    }
    const data = await response.json();
    return { ok: true, data };
  } catch (err) {
    clearTimeout(timeout);
    if (err.name === 'AbortError') return { ok: false, error: 'Request timed out' };
    return { ok: false, error: err.message };
  }
}

app.get('/api/insights', async (req, res) => {
  if (!ADZUNA_APP_ID || !ADZUNA_APP_KEY) {
    return res.status(500).json({
      error: 'Server misconfiguration: Adzuna API credentials are missing. Set ADZUNA_APP_ID and ADZUNA_APP_KEY in your .env file.'
    });
  }

  const { what = '', where = '', category = '', country = 'us' } = req.query;

  if (!what.trim()) {
    return res.status(400).json({ error: 'Please enter a job title or keyword to research.' });
  }

  const countryCode = SUPPORTED_COUNTRIES.includes(country.toLowerCase()) ? country.toLowerCase() : 'us';

  const baseParams = () => {
    const p = new URLSearchParams({
      app_id: ADZUNA_APP_ID,
      app_key: ADZUNA_APP_KEY,
      'content-type': 'application/json'
    });
    if (what) p.set('what', what);
    if (category) p.set('category', category);
    return p;
  };

  // histogram and top_companies accept free-text location ("where");
  // geodata and history are keyed off Adzuna's location hierarchy, so we
  // deliberately leave location filtering off those two and let them
  // report nationwide figures.
  const histogramParams = baseParams();
  if (where) histogramParams.set('where', where);

  const topCompaniesParams = baseParams();
  if (where) topCompaniesParams.set('where', where);

  const geodataParams = baseParams();
  const historyParams = baseParams();

  const [histogram, topCompanies, geodata, history] = await Promise.all([
    fetchAdzunaEndpoint(`${countryCode}/histogram`, histogramParams),
    fetchAdzunaEndpoint(`${countryCode}/top_companies`, topCompaniesParams),
    fetchAdzunaEndpoint(`${countryCode}/geodata`, geodataParams),
    fetchAdzunaEndpoint(`${countryCode}/history`, historyParams)
  ]);

  res.json({
    query: { what, where, category, country: countryCode },

    histogram: histogram.ok
      ? Object.entries(histogram.data.histogram || {})
          .map(([band, count]) => ({ band: Number(band), count }))
          .sort((a, b) => a.band - b.band)
      : { error: histogram.error },

    topCompanies: topCompanies.ok
      ? (topCompanies.data.leaderboard || []).map((c) => ({
          name: c.canonical_name,
          count: c.count,
          averageSalary: c.average_salary || null
        }))
      : { error: topCompanies.error },

    geodata: geodata.ok
      ? (geodata.data.locations || []).map((l) => ({
          name: l.location?.display_name || 'Unknown region',
          count: l.count
        }))
      : { error: geodata.error },

    history: history.ok
      ? Object.entries(history.data.month || {})
          .map(([month, avgSalary]) => ({ month, avgSalary }))
          .sort((a, b) => a.month.localeCompare(b.month))
      : { error: history.error }
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Career Insights Explorer running on http://localhost:${PORT} (${process.env.SERVER_NAME || 'local'})`);
});
