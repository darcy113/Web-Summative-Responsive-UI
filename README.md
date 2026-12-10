# Career Insights Explorer

A salary and labor-market research tool for job seekers. Instead of listing
individual job ads, it answers the questions people actually ask before
applying or negotiating: *What does this role typically pay? Is  pay
trending up? Who's hiring the most? Where are the openings?*

**Live demo:** `web-infrastructure-od0bs03ds-darcy4.vercel.app
**Demo video:** `https://www.youtube.com/watch?v=jBBrRev7w4k

This is a companion app to the **Job Search Explorer** (a separate
project), which handles finding individual listings. This one handles
researching a role before you apply.

---

## Table of contents

- [Features](#features)
- [How it works](#how-it-works)
- [API used](#api-used)
- [Running locally](#running-locally)
- [Project structure](#project-structure)
- [Deployment (Web01, Web02, Lb01)](#deployment-web01-web02-lb01)
- [Security notes](#security-notes)
- [Error handling](#error-handling)
- [Challenges & how they were solved](#challenges--how-they-were-solved)
- [Credits](#credits)

---

## Features

Search any job title (optionally narrowed by location, country, and
category) and get four research panels, each independently interactive:

- **Salary Distribution** — a histogram of current live listings by pay
  band. Sortable by pay band or by number of listings.
- **Salary Trend** — average advertised salary by month, rendered as a
  line chart. Filterable to the last 6, last 12, or all available months.
- **Top Hiring Companies** — a leaderboard of employers advertising the
  most openings for the search, with their average salary. Filterable by
  a minimum-openings threshold, sortable by openings, salary, or name.
- **Where the Jobs Are** — regional demand nationwide. Searchable by
  region name, filterable by a minimum-openings threshold, sortable by
  openings or name.

## How it works

```
Browser  ──▶  Express server (this app)  ──▶  Adzuna analytics endpoints
             /api/insights   (adds app_id/app_key, fans out to 4 calls)
```

One search on the frontend triggers a single call to our own
`/api/insights` endpoint. The server fans that out into four parallel
calls to Adzuna's analytics endpoints (histogram, history, top_companies,
geodata), attaches the secret credentials to each, and combines the
results into one response. If any one of the four calls fails or times
out, the other three still render — a slow/broken salary-trend endpoint,
for example, doesn't take down the histogram or company data.

The browser never talks to Adzuna directly and never sees API
credentials.

## API used

**[Adzuna Jobs API](https://developer.adzuna.com/)** — specifically its
labor-market analytics endpoints, used here under the free developer tier:

- `GET /jobs/{country}/histogram` — salary distribution — [docs](https://developer.adzuna.com/docs/histogram)
- `GET /jobs/{country}/history` — historical average salary — [docs](https://developer.adzuna.com/docs/historical)
- `GET /jobs/{country}/top_companies` — top hiring employers — [docs](https://developer.adzuna.com/docs/companies)
- `GET /jobs/{country}/geodata` — regional vacancy counts — [docs](https://developer.adzuna.com/docs/regional)
- Registration (free): https://developer.adzuna.com/signup

All salary, company, and regional-demand data shown in this app is
sourced from Adzuna. Full credit to the Adzuna team for making this
analytics data available.

## Running locally

**Prerequisites:** Node.js 18+ and a free [Adzuna API account](https://developer.adzuna.com/signup).

```bash
git clone <YOUR_REPO_URL>
cd career-insights-explorer
npm install

cp .env.example .env
# edit .env and fill in ADZUNA_APP_ID and ADZUNA_APP_KEY

npm start
```

Visit `http://localhost:3001`.

## Project structure

```
career-insights-explorer/
├── server.js               # Express server + secure analytics proxy
├── ecosystem.config.js     # pm2 process definition (used in deployment)
├── package.json
├── .env.example
├── .gitignore
├── public/
│   ├── index.html
│   ├── style.css
│   └── script.js
├── deployment/
│   ├── nginx-web-server.conf   # Reverse proxy config for Web01 & Web02
│   ├── haproxy.cfg              # Load balancer config for Lb01 (HAProxy)
│   └── nginx-lb.conf            # Alternative load balancer config (Nginx)
└── README.md
```

## Deployment (Web01, Web02, Lb01)

Deployed identically on **Web01** and **Web02**, with **Lb01** splitting
traffic between them. This app listens on port **3001** by default (the
companion Job Search Explorer uses 3000), so both can run side by side on
the same servers if needed.

### 1. On Web01 and Web02 (repeat on both)

```bash
sudo apt update && sudo apt install -y nodejs npm
sudo npm install -g pm2

git clone <YOUR_REPO_URL>
cd career-insights-explorer
npm install

cp .env.example .env
nano .env   # fill in ADZUNA_APP_ID, ADZUNA_APP_KEY, and set SERVER_NAME=web01 (or web02)

pm2 start ecosystem.config.js
pm2 save
pm2 startup
```

Install Nginx as a reverse proxy in front of the Node app:

```bash
sudo apt install -y nginx
sudo cp deployment/nginx-web-server.conf /etc/nginx/sites-available/career-insights-explorer
sudo ln -s /etc/nginx/sites-available/career-insights-explorer /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

Verify each server independently:

```bash
curl http://<WEB01_IP>/api/health
curl http://<WEB02_IP>/api/health
```

### 2. On Lb01

Using **HAProxy**:

```bash
sudo apt install -y haproxy
# Edit deployment/haproxy.cfg first: replace <WEB01_IP> and <WEB02_IP>
sudo cp deployment/haproxy.cfg /etc/haproxy/haproxy.cfg
sudo systemctl restart haproxy
```

(Use `deployment/nginx-lb.conf` instead if Lb01 runs Nginx.)

### 3. Test load balancing

```bash
curl http://<LB01_IP>/api/health
curl http://<LB01_IP>/api/health
curl http://<LB01_IP>/api/health
```

Because `SERVER_NAME` differs on each backend, the `"server"` field
should alternate between `web01` and `web02` across repeated requests,
confirming round-robin distribution. HAProxy's `option httpchk` also
means a downed backend is automatically taken out of rotation.

## Security notes

- API credentials live only in `.env` on each server, excluded from
  version control via `.gitignore`.
- `.env.example` documents required variables without exposing real
  values.
- The browser only ever talks to our own server — Adzuna credentials
  never reach client-side JavaScript or a request visible in devtools.

## Error handling

- Each of the four analytics calls is fetched independently
  (`Promise.all` over four isolated try/catch-wrapped requests), so one
  failing or slow endpoint degrades gracefully instead of breaking the
  whole page — the affected panel shows a clear "data unavailable"
  message while the others render normally.
- A 10-second timeout guards every outbound request.
- Missing/invalid server credentials return a clear 500 error rather
  than a silent failure.
- Submitting an empty job title is rejected client-side and
  server-side with a clear message, since none of the four endpoints
  are meaningful without a search term.

## Challenges & how they were solved

- **One search needs four separate API calls, and any one of them can
  fail independently.** Solved by fetching all four with `Promise.all`
  over individually try/catch-wrapped requests, so a single failure
  degrades only its own panel instead of the whole response.
- **Adzuna's regional (`geodata`) and historical (`history`) endpoints
  key off a location *hierarchy*, not free-text search, unlike the plain
  job-search endpoint.** Rather than guess at Adzuna's internal location
  tree and risk silently wrong results, this app deliberately reports
  those two panels nationwide (keyword/category filtered, but not
  location-filtered) and documents that tradeoff here, while still
  applying free-text location filtering to the two endpoints that
  support it (histogram, top_companies).
- **Keeping four numeric datasets independently sortable/filterable
  without four separate re-fetches on every control change.** Solved by
  caching the last successful response client-side and re-rendering from
  that cached data whenever a sort/filter control changes, so the UI
  stays responsive without hammering the API.

## Credits

- Labor-market data: [Adzuna Jobs API](https://developer.adzuna.com/) (free developer tier)
- Fonts: [Fraunces](https://fonts.google.com/specimen/Fraunces),
  [Inter](https://fonts.google.com/specimen/Inter),
  [JetBrains Mono](https://fonts.google.com/specimen/JetBrains+Mono) via Google Fonts
- Backend: [Express](https://expressjs.com/), [dotenv](https://www.npmjs.com/package/dotenv)
- Process management: [pm2](https://pm2.keymetrics.io/)
