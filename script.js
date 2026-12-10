const form = document.getElementById('query-form');
const statusEl = document.getElementById('status');
const panelsEl = document.getElementById('panels');
const querySummaryEl = document.getElementById('query-summary');

const currencyFmt = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const monthFmt = (m) => {
    const [y, mo] = m.split('-');
      const d = new Date(Number(y), Number(mo) - 1, 1);
        return d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
};

// Raw data from the last successful search, kept so sort/filter controls
// can re-render client-side without re-hitting the API.
let latest = { histogram: [], topCompanies: [], geodata: [], history: [] };

form.addEventListener('submit', (e) => {
    e.preventDefault();
    runSurvey();
  });

async function runSurvey() {
    const what = document.getElementById('what').ariaValueMax.trim();
    const where = document.getElementById('where').ariaValueMax.trim();
    const country = document.getElementById('country').ariaValueMax;
    const category = document.getElementById('category').ariaValueMax;
  
    if (!what) {
          statusEl.className = 'status status--error';
              statusEl.textContent = 'Enter a job title or keyword to research.';
                  return;
    }

      statusEl.className = 'status';
        statusEl.textContent = 'Surveying the market…';
          panelsEl.hidden = true;
            querySummaryEl.textContent = '';

              const params = new URLSearchParams({ what, where, country, category });

                try {
                      const res = await fetch(`/api/insights?${params.toString()}`);
                          const data = await res.json();

                              if (!res.ok) throw new Error(data.error || `Request failed with status ${res.status}`);

                                  statusEl.textContent = '';
                                      querySummaryEl.textContent = [what, where, country.toUpperCase(), category].filter(Boolean).join(' · ');
                                          panelsEl.hidden = false;

                                              latest.histogram = Array.isArray(data.histogram) ? data.histogram : [];
                                                  latest.topCompanies = Array.isArray(data.topCompanies) ? data.topCompanies : [];
                                                      latest.geodata = Array.isArray(data.geodata) ? data.geodata : [];
                                                          latest.history = Array.isArray(data.history) ? data.history : [];

                                                              renderHistogram();
                                                                  renderTrend();
                                                                      renderCompanies();
                                                                          renderRegions();

                                                                              setPanelError('histogram-empty', data.histogram, 'Salary distribution data is unavailable for this search.');
                                                                                  setPanelError('company-empty', data.topCompanies, 'Top-companies data is unavailable for this search.');
                                                                                      setPanelError('region-empty', data.geodata, 'Regional demand data is unavailable for this search.');
                                                                                          setPanelError('trend-empty', data.history, 'Historical trend data is unavailable for this search.');
                } catch (err) {
                      statusEl.className = 'status status--error';
                          statusEl.textContent = `Survey failed: ${err.message}`;
                              panelsEl.hidden = true;
                }
              }

              function setPanelError(emptyElId, rawValue, message) {
                  const el = document.getElementById(emptyElId);
                    const isError = rawValue && !Array.isArray(rawValue) && rawValue.error;
                      el.hidden = !isError;
                        if (isError) el.textContent = message;
              }

              // ---------- Histogram ----------
              document.getElementById('hist-sort').addEventListener('change', renderHistogram);

              function renderHistogram() {
                  const container = document.getElementById('histogram-chart');
                    const sortMode = document.getElementById('hist-sort').value;
                      const rows = [...latest.histogram];

                        if (rows.length === 0) { container.innerHTML = ''; return; }

                          if (sortMode === 'count') rows.sort((a, b) => b.count - a.count);
                            else rows.sort((a, b) => a.band - b.band);

                              const max = Math.max(...rows.map((r) => r.count), 1);

                                container.innerHTML = rows.map((r) => `
                                    <div class="histogram__row">
                                          <span class="histogram__label">${currencyFmt.format(r.band)}</span>
                                                <span class="histogram__track"><span class="histogram__bar" style="width:${(r.count / max) * 100}%"></span></span>
                                                      <span class="histogram__count">${r.count}</span>
                                                          </div>
                                                            `).join('');
              }
              
              // ---------- Trend ----------
              // document.getElementById('trend-range').addEventListener('change', renderTrend);
              // 
              function renderTrend() {
                  const container = document.getElementById('trend-chart');
                    const range = document.getElementById('trend-range').value;
                      let rows = [...latest.history];
                      
                        if (rows.length === 0) { container.innerHTML = ''; return; }
                          if (range !== 'all') rows = rows.slice(-Number(range));
                          
                            const width = 600, height = 150, padX = 36, padY = 20;
                              const values = rows.map((r) => r.avgSalary);
                                const min = Math.min(...values), max = Math.max(...values);
                                  const span = max - min || 1;
                                  
                                    const points = rows.map((r, i) => {
                                          const x = padX + (i / Math.max(rows.length - 1, 1)) * (width - padX * 2);
                                              const y = height - padY - ((r.avgSalary - min) / span) * (height - padY * 2);
                                                  return { x, y, r };
                                    });

                                      const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

                                        const dots = points.map((p) => `<circle class="trend-dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3"></circle>`).join('');

                                          const labelStep = Math.ceil(points.length / 6);
                                            const labels = points.filter((_, i) => i % labelStep === 0).map((p) =>
                                                  `<text class="trend-label" x="${p.x.toFixed(1)}" y="${height - 2}" text-anchor="middle">${monthFmt(p.r.month)}</text>`
                                          ).join('');

                                            container.innerHTML = `
                                                <svg viewBox="0 0 ${width} ${height}">
                                                      <path class="trend-line" d="${path}"></path>
                                                            ${dots}
                                                                  ${labels}
                                                                      </svg>
                                                                        `;
                                        }
                                        
                                        // ---------- Top companies ----------
                                        // ['company-min', 'company-sort'].forEach((id) => document.getElementById(id).addEventListener('input', renderCompanies));
                                        // 
                                        function renderCompanies() {
                                            const tbody = document.querySelector('#company-table tbody');
                                              const min = Number(document.getElementById('company-min').value) || 0;
                                                const sortMode = document.getElementById('company-sort').value;
                                                
                                                  let rows = latest.topCompanies.filter((c) => c.count >= min);
                                                  
                                                    if (sortMode === 'count-desc') rows.sort((a, b) => b.count - a.count);
                                                      else if (sortMode === 'salary-desc') rows.sort((a, b) => (b.averageSalary || 0) - (a.averageSalary || 0));
                                                        else if (sortMode === 'name-asc') rows.sort((a, b) => a.name.localeCompare(b.name));
                                                        
                                                          tbody.innerHTML = rows.map((c) => `
                                                              <tr>
                                                                    <td>${escapeHtml(c.name)}</td>
                                                                          <td>${c.count}</td>
                                                                                <td>${c.averageSalary ? currencyFmt.format(c.averageSalary) : '—'}</td>
                                                                                    </tr>
                                                                                      `).join('');
                                        }
                                        
                                        // ---------- Regional demand ----------
                                        // ['region-search', 'region-min', 'region-sort'].forEach((id) => document.getElementById(id).addEventListener('input', renderRegions));
                                        // 
                                        function renderRegions() {
                                            const tbody = document.querySelector('#region-table tbody');
                                              const search = document.getElementById('region-search').value.trim().toLowerCase();
                                                const min = Number(document.getElementById('region-min').value) || 0;
                                                  const sortMode = document.getElementById('region-sort').value;
                                                  
                                                    let rows = latest.geodata.filter((r) => r.count >= min && (!search || r.name.toLowerCase().includes(search)));
                                                    
                                                     if (sortMode === 'count-desc') rows.sort((a, b) => b.count - a.count);
                                                        else rows.sort((a, b) => a.name.localeCompare(b.name));
                                                        
                                                          tbody.innerHTML = rows.map((r) => `
                                                              <tr><td>${escapeHtml(r.name)}</td><td>${r.count}</td></tr>
                                                                `).join('');
                                        }
                                        
                                        function escapeHtml(str) {
                                            const div = document.createElement('div');
                                              div.textContent = str;
                                                return div.innerHTML;
                                        }
                                    
    
