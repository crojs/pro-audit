import { useState, useEffect } from 'react';
import './index.css';

interface Check {
  success: number;
  response_ms: number;
  checked_at: number;
}

interface Monitor {
  id: number;
  name: string;
  url: string;
  lastCheck: Check;
  recent: Check[];
}

const Spinner = () => (
  <i className="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>
);

const ScoreCircle = ({ score, label }: { score: number; label: string }) => {
  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;

  let color = 'var(--success)';
  if (score < 50) color = 'var(--danger)';
  else if (score < 90) color = 'var(--warning)';

  return (
    <div>
      <div className="score-circle">
        <svg>
          <circle className="bg" cx="30" cy="30" r={radius} />
          <circle
            cx="30"
            cy="30"
            r={radius}
            style={{
              stroke: color,
              strokeDasharray: circumference,
              strokeDashoffset: offset,
              transition: 'stroke-dashoffset 1s ease',
            }}
          />
        </svg>
        <div className="score-value" style={{ color }}>{score}</div>
      </div>
      <div style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)' }}>
        {label}
      </div>
    </div>
  );
};

function App() {
  const [view, setView] = useState<'dashboard' | 'tools'>('dashboard');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'light');

  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [monitorBusy, setMonitorBusy] = useState<number[]>([]);
  const [monitorNotice, setMonitorNotice] = useState('');

  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'speed'>('name');

  const [speedUrl, setSpeedUrl] = useState('');
  const [speedRes, setSpeedRes] = useState<any>(null);

  const [insightUrl, setInsightUrl] = useState('');
  const [insightRes, setInsightRes] = useState<any>(null);

  const [schemaUrl, setSchemaUrl] = useState('');
  const [schemaRes, setSchemaRes] = useState<any>(null);

  const [codeUrl, setCodeUrl] = useState('');
  const [codeRes, setCodeRes] = useState<any>(null);

  const [linksUrl, setLinksUrl] = useState('');
  const [linksRes, setLinksRes] = useState<any>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  const loadMonitors = async () => {
    try {
      const res = await fetch('/api/monitors');
      if (!res.ok) throw new Error('Could not load monitors.');
      setMonitors(await res.json());
    } catch (error) {
      setMonitorNotice(error instanceof Error ? error.message : 'Failed to load monitors.');
    }
  };

  useEffect(() => {
    loadMonitors();
  }, []);

  const addMonitor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAdding) return;

    setIsAdding(true);
    setMonitorNotice('');

    try {
      const res = await fetch('/api/monitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, url }),
      });

      if (!res.ok) throw new Error('Could not add monitor.');

      setName('');
      setUrl('');
      await loadMonitors();
      setMonitorNotice('Monitor added successfully!');
    } catch (error) {
      setMonitorNotice(error instanceof Error ? error.message : 'Failed to add monitor.');
    } finally {
      setIsAdding(false);
    }
  };

  const deleteMonitor = async (id: number) => {
    if (monitorBusy.includes(id)) return;
    if (!confirm('Delete this monitor?')) return;

    setMonitorBusy(current => [...current, id]);
    setMonitorNotice('');

    try {
      const res = await fetch(`/api/monitors/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete monitor.');

      await loadMonitors();
      setMonitorNotice('Monitor deleted successfully!');
    } catch (error) {
      setMonitorNotice(error instanceof Error ? error.message : 'Delete failed.');
    } finally {
      setMonitorBusy(current => current.filter(item => item !== id));
    }
  };

  const checkNow = async (id: number) => {
    if (monitorBusy.includes(id)) return;

    setMonitorBusy(current => [...current, id]);
    setMonitorNotice('');

    try {
      const res = await fetch(`/api/monitors/${id}/check`, { method: 'POST' });
      if (!res.ok) throw new Error('Monitor check failed.');

      await loadMonitors();
      setMonitorNotice('Monitor checked successfully!');
    } catch (error) {
      setMonitorNotice(error instanceof Error ? error.message : 'Check failed.');
    } finally {
      setMonitorBusy(current => current.filter(item => item !== id));
    }
  };

  const fetchTool = async (
    endpoint: string,
    paramValue: string,
    setter: (value: any) => void
  ) => {
    if (!paramValue.trim()) {
      setter({ error: 'Please enter a website URL.' });
      return;
    }

    setter({ loading: true, error: null });

    try {
      const res = await fetch(
        `/api/tools/${endpoint}?url=${encodeURIComponent(paramValue)}`
      );

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.detail || 'Request failed. Please try again.');
      }

      setter({ ...data, loading: false, error: null });
    } catch (error) {
      setter({
        loading: false,
        error: error instanceof Error ? error.message : 'Something went wrong.',
      });
    }
  };

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      alert('Copied to clipboard!');
    } catch {
      alert('Could not copy. Please try again.');
    }
  };

  const renderAreaChart = (recent: Check[]) => {
    if (!recent || recent.length < 2) {
      return (
        <div style={{
          height: '40px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '0.75rem',
          color: 'var(--text-muted)',
        }}>
          Not enough data
        </div>
      );
    }

    const max = Math.max(...recent.map(r => r.response_ms), 100);
    const width = 100;
    const height = 40;

    const points = recent.map((r, i) => {
      const x = (i / (recent.length - 1)) * width;
      const y = height - (r.response_ms / max) * (height - 10);
      return `${x},${y}`;
    });

    const pathData = `M 0 ${height} L ${points.join(' L ')} L ${width} ${height} Z`;
    const lineData = `M ${points.join(' L ')}`;

    return (
      <div className="sparkline-container">
        <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none"
          style={{ width: '100%', height: '100%' }}>
          <defs>
            <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--text-main)" stopOpacity="0.15" />
              <stop offset="100%" stopColor="var(--text-main)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={pathData} fill="url(#chartGradient)" />
          <path d={lineData} fill="none" stroke="var(--text-main)"
            strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    );
  };

  const renderUptimeBar = (recent: Check[]) => {
    if (!recent || recent.length === 0) return null;

    return (
      <div className="uptime-bar-container">
        {recent.slice(-20).map((c, i) => (
          <div key={i}
            className={`uptime-block ${c.success ? 'up' : 'down'}`}
            title={`${c.response_ms}ms at ${new Date(c.checked_at * 1000).toLocaleTimeString()}`}
          />
        ))}
      </div>
    );
  };

  const filteredMonitors = monitors
    .filter(m =>
      m.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.url.toLowerCase().includes(searchTerm.toLowerCase())
    )
    .sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'speed') {
        return (a.lastCheck?.response_ms || 9999) -
          (b.lastCheck?.response_ms || 9999);
      }
      return 0;
    });

  return (
    <div className="app">
      <header className="header">
        <div className="logo">
          <i className="fa-solid fa-layer-group text-primary"></i> Pro Audit
        </div>

        <div className="header-right">
          <nav className={`nav-links ${isMenuOpen ? 'open' : ''}`}>
            <button className={`btn-interactive ${view === 'dashboard' ? 'active' : ''}`}
              onClick={() => { setView('dashboard'); setIsMenuOpen(false); }}>
              Uptime
            </button>
            <button className={`btn-interactive ${view === 'tools' ? 'active' : ''}`}
              onClick={() => { setView('tools'); setIsMenuOpen(false); }}>
              Audit Tools
            </button>
          </nav>

          <div className="header-actions">
            <button className="theme-btn btn-interactive"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>
              <i className={theme === 'light' ? 'fa-regular fa-moon' : 'fa-regular fa-sun'}></i>
            </button>
            <button className="mobile-menu-btn btn-interactive"
              onClick={() => setIsMenuOpen(!isMenuOpen)}>
              <i className={isMenuOpen ? 'fa-solid fa-xmark' : 'fa-solid fa-bars'}></i>
            </button>
          </div>
        </div>
      </header>

      <main className="container">
        {view === 'dashboard' && (
          <div className="animate-up">
            <h1>Uptime Monitors</h1>
            <p className="subtitle">Real-time website health tracking.</p>

            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-icon blue"><i className="fa-solid fa-globe"></i></div>
                <div className="stat-info"><h4>Total</h4><span>{monitors.length}</span></div>
              </div>
              <div className="stat-card">
                <div className="stat-icon green"><i className="fa-solid fa-check"></i></div>
                <div className="stat-info"><h4>Online</h4>
                  <span>{monitors.filter(m => m.lastCheck?.success).length}</span>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-icon red"><i className="fa-solid fa-xmark"></i></div>
                <div className="stat-info"><h4>Offline</h4>
                  <span>{monitors.filter(m => !m.lastCheck?.success).length}</span>
                </div>
              </div>
            </div>

            <form className="add-form" onSubmit={addMonitor}>
              <input type="text" placeholder="Website Name" value={name}
                onChange={e => setName(e.target.value)} required />
              <input type="url" placeholder="https://example.com" value={url}
                onChange={e => setUrl(e.target.value)} required />
              <button type="submit" className="btn-primary btn-interactive"
                disabled={isAdding}>
                {isAdding ? <><Spinner /> Adding...</> :
                  <><i className="fa-solid fa-plus"></i> Add</>}
              </button>
            </form>

            {monitorNotice && (
              <div className="action-feedback" role="status">{monitorNotice}</div>
            )}

            <div className="toolbar">
              <div className="search-box">
                <i className="fa-solid fa-magnifying-glass"></i>
                <input type="text" placeholder="Search monitors..."
                  value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
              </div>
              <div className="sort-box">
                <select value={sortBy} onChange={e => setSortBy(e.target.value as any)}>
                  <option value="name">Sort by Name</option>
                  <option value="speed">Sort by Speed</option>
                </select>
              </div>
            </div>

            <div className="grid">
              {filteredMonitors.length === 0 ? (
                <div className="empty-state" style={{ gridColumn: '1 / -1' }}>
                  <i className="fa-solid fa-server"></i><br />
                  {searchTerm ? 'No monitors match your search.' :
                    'No monitors found. Add your first website above.'}
                </div>
              ) : (
                filteredMonitors.map(m => (
                  <div key={m.id} className="card">
                    <div className="monitor-title">
                      <h3>{m.name}</h3>
                      <button className="icon-btn-sm btn-interactive"
                        onClick={() => deleteMonitor(m.id)}
                        disabled={monitorBusy.includes(m.id)}
                        title="Delete">
                        {monitorBusy.includes(m.id) ?
                          <Spinner /> :
                          <i className="fa-regular fa-trash-can"></i>}
                      </button>
                    </div>

                    <a href={m.url} target="_blank" rel="noreferrer" className="monitor-url">
                      {m.url}
                    </a>

                    {renderAreaChart(m.recent)}
                    {renderUptimeBar(m.recent)}

                    <div className="status-row">
                      <span className={`badge ${m.lastCheck?.success ? '' : 'down'}`}>
                        {m.lastCheck?.success ? 'ONLINE' : 'OFFLINE'}
                      </span>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        {m.lastCheck?.response_ms || 0} ms
                      </span>
                      <button className="icon-btn-sm btn-interactive"
                        onClick={() => checkNow(m.id)}
                        disabled={monitorBusy.includes(m.id)}
                        title="Refresh">
                        {monitorBusy.includes(m.id) ?
                          <Spinner /> :
                          <i className="fa-solid fa-arrows-rotate"></i>}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {view === 'tools' && (
          <div className="animate-up">
            <h1>Audit Tools</h1>
            <p className="subtitle">Native, deep-scanning utilities.</p>

            <div className="grid">

              <div className="card">
                <h3><i className="fa-solid fa-gauge-high text-primary"></i> Speed Waterfall</h3>
                <div className="input-group">
                  <input type="url" placeholder="https://example.com"
                    value={speedUrl} onChange={e => setSpeedUrl(e.target.value)} />
                  <button type="button" className="btn-outline btn-interactive"
                    onClick={() => fetchTool('speed', speedUrl, setSpeedRes)}
                    disabled={!!speedRes?.loading}>
                    {speedRes?.loading ? <><Spinner /> Testing...</> : 'Test'}
                  </button>
                </div>
                {speedRes?.loading && <div className="tool-feedback" role="status"><Spinner /> Testing website speed...</div>}
                {speedRes?.error && <div className="tool-error" role="alert">{speedRes.error}</div>}
                {speedRes && !speedRes.loading && !speedRes.error && speedRes.timings && (
                  <div className="waterfall-container">
                    <div className="wf-row">
                      <span className="wf-label">DNS</span>
                      <div className="wf-bar-container">
                        <div className="wf-bar bg-dns"
                          style={{ width: `${Math.min(100, (speedRes.timings.dns / 1000) * 100)}%` }}></div>
                      </div>
                      <span className="wf-val">{speedRes.timings.dns}ms</span>
                    </div>
                    <div className="wf-row">
                      <span className="wf-label">TTFB</span>
                      <div className="wf-bar-container">
                        <div className="wf-bar bg-ttfb"
                          style={{ width: `${Math.min(100, (speedRes.timings.ttfb / 1000) * 100)}%` }}></div>
                      </div>
                      <span className="wf-val">{speedRes.timings.ttfb}ms</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="card" style={{ gridColumn: '1 / -1' }}>
                <h3><i className="fa-solid fa-lightbulb text-primary"></i> Insights (Lighthouse)</h3>
                <div className="input-group">
                  <input type="url" placeholder="https://example.com"
                    value={insightUrl} onChange={e => setInsightUrl(e.target.value)} />
                  <button type="button" className="btn-outline btn-interactive"
                    onClick={() => fetchTool('insights', insightUrl, setInsightRes)}
                    disabled={!!insightRes?.loading}>
                    {insightRes?.loading ? <><Spinner /> Auditing...</> : 'Audit'}
                  </button>
                </div>
                {insightRes?.loading && <div className="tool-feedback" role="status"><Spinner /> Running Lighthouse audit...</div>}
                {insightRes?.error && <div className="tool-error" role="alert">{insightRes.error}</div>}
                {insightRes && !insightRes.loading && !insightRes.error && insightRes.scores && (
                  <div className="lighthouse-grid">
                    <ScoreCircle score={insightRes.scores.performance ?? 0} label="Performance" />
                    <ScoreCircle score={insightRes.scores.accessibility ?? 0} label="Accessibility" />
                    <ScoreCircle score={insightRes.scores.best_practices ?? 0} label="Best Practices" />
                    <ScoreCircle score={insightRes.scores.seo ?? 0} label="SEO" />
                  </div>
                )}
              </div>

              <div className="card">
                <h3><i className="fa-solid fa-code text-primary"></i> HTML Code Checker</h3>
                <div className="input-group">
                  <input type="url" placeholder="https://example.com"
                    value={codeUrl} onChange={e => setCodeUrl(e.target.value)} />
                  <button type="button" className="btn-outline btn-interactive"
                    onClick={() => fetchTool('code-check', codeUrl, setCodeRes)}
                    disabled={!!codeRes?.loading}>
                    {codeRes?.loading ? <><Spinner /> Checking...</> : 'Check'}
                  </button>
                </div>
                {codeRes?.loading && <div className="tool-feedback" role="status"><Spinner /> Checking HTML...</div>}
                {codeRes?.error && <div className="tool-error" role="alert">{codeRes.error}</div>}
                {codeRes && !codeRes.loading && !codeRes.error && (
                  <div className="result-box">
                    {(codeRes.issues || []).length === 0 ?
                      <span className="text-success">✅ No HTML errors found!</span> :
                      codeRes.issues.map((item: string, idx: number) => (
                        <div key={idx} className="text-danger" style={{ marginBottom: '4px' }}>
                          <i className="fa-solid fa-triangle-exclamation"></i> {item}
                        </div>
                      ))}
                  </div>
                )}
              </div>

              <div className="card">
                <h3><i className="fa-solid fa-link-slash text-primary"></i> Broken Links</h3>
                <div className="input-group">
                  <input type="url" placeholder="https://example.com"
                    value={linksUrl} onChange={e => setLinksUrl(e.target.value)} />
                  <button type="button" className="btn-outline btn-interactive"
                    onClick={() => fetchTool('broken-links', linksUrl, setLinksRes)}
                    disabled={!!linksRes?.loading}>
                    {linksRes?.loading ? <><Spinner /> Scanning...</> : 'Scan'}
                  </button>
                </div>
                {linksRes?.loading && <div className="tool-feedback" role="status"><Spinner /> Scanning website links...</div>}
                {linksRes?.error && <div className="tool-error" role="alert">{linksRes.error}</div>}
                {linksRes && !linksRes.loading && !linksRes.error && (
                  <div className="result-box">
                    {(linksRes.broken || []).length === 0 ?
                      <span className="text-success">✅ No broken links found!</span> :
                      linksRes.broken.map((item: any, idx: number) => (
                        <div key={idx} style={{ marginBottom: '4px' }}>
                          <span className="text-danger">[{item.status}]</span> {item.url}
                        </div>
                      ))}
                  </div>
                )}
              </div>

              <div className="card" style={{ gridColumn: '1 / -1' }}>
                <h3><i className="fa-solid fa-code text-primary"></i> Schema Validator</h3>
                <div className="input-group">
                  <input type="url" placeholder="https://example.com"
                    value={schemaUrl} onChange={e => setSchemaUrl(e.target.value)} />
                  <button type="button" className="btn-outline btn-interactive"
                    onClick={() => fetchTool('schema', schemaUrl, setSchemaRes)}
                    disabled={!!schemaRes?.loading}>
                    {schemaRes?.loading ? <><Spinner /> Validating...</> : 'Validate'}
                  </button>
                </div>
                {schemaRes?.loading && <div className="tool-feedback" role="status"><Spinner /> Validating structured data...</div>}
                {schemaRes?.error && <div className="tool-error" role="alert">{schemaRes.error}</div>}
                {schemaRes && !schemaRes.loading && !schemaRes.error && (
                  <div>
                    <p style={{ marginBottom: '10px', fontSize: '0.85rem' }}>
                      Found <b>{schemaRes.found}</b> blocks.
                    </p>
                    {(schemaRes.schemas || []).map((s: any, i: number) => (
                      <div key={i} style={{ marginBottom: '12px' }}>
                        <div style={{
                          color: s.valid ? 'var(--success)' : 'var(--danger)',
                          fontWeight: 'bold',
                          fontSize: '0.8rem',
                          marginBottom: '6px',
                        }}>
                          {s.valid ? '✅ Valid JSON-LD' : '❌ Invalid JSON-LD'}
                        </div>
                        {s.valid && (
                          <div className="code-block">
                            <button className="copy-btn btn-interactive"
                              onClick={() => copyToClipboard(JSON.stringify(s.data, null, 2))}>
                              Copy
                            </button>
                            {JSON.stringify(s.data, null, 2)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
