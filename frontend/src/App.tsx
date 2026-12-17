import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Activity, AlertCircle, Bell, Bot, BookOpen, Box, BrainCircuit, ChartNoAxesCombined,
  ChevronRight, CircleGauge, ChevronDown, Clock3, Command, Copy, Database,
  FolderKanban, LifeBuoy, LogOut, Menu, Plus, RefreshCw, Search, Send, Settings,
  ShieldCheck, Trash2, Users, Wifi, X,
} from "lucide-react";
import { animate, stagger } from "animejs";
import { api } from "./api";

type Incident = {
  id: string;
  project_id?: string | null;
  title: string;
  description: string;
  service_name: string;
  environment: string;
  severity: string;
  priority: string;
  status: string;
  error_message: string;
  application_logs: string;
  root_cause: string;
  resolution: string;
  created_at: string;
  synthetic: boolean;
};

type Project = { id: string; name: string; description: string };
type TeamMember = {
  id: string;
  name: string;
  email: string;
  role: string;
  is_active: boolean;
  created_at: string;
};
type CurrentUser = { name: string; email: string; role: string; organization: string };

const incidentStatuses = ["Open", "Acknowledged", "Investigating", "Mitigating", "Resolved", "Closed"];

function initials(name?: string) {
  return name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "IQ";
}

const nav = [
  { path: "/", label: "Overview", icon: CircleGauge },
  { path: "/incidents", label: "Incidents", icon: Activity },
  { path: "/copilot", label: "AI Copilot", icon: Bot },
  { path: "/memory", label: "Memory Explorer", icon: Box },
  { path: "/analytics", label: "Analytics", icon: ChartNoAxesCombined },
  { path: "/projects", label: "Services", icon: FolderKanban },
  { path: "/integrations", label: "Integrations", icon: Settings },
  { path: "/team", label: "Team", icon: Users },
];

const navGroups = [
  { title: "Workspace", paths: ["/", "/incidents", "/projects", "/team"] },
  { title: "Intelligence", paths: ["/copilot", "/memory", "/analytics"] },
  { title: "Configuration", paths: ["/integrations"] },
];

const helpArticles = [
  { title: "Create and triage an incident", category: "Incidents", path: "/incidents", answer: "Open Incidents and choose New incident. Add the affected service, environment, severity, and any logs. Use the status selector in the incident list or detail view as your response progresses." },
  { title: "Get an AI-assisted investigation", category: "AI Copilot", path: "/copilot", answer: "Choose AI Copilot, optionally select an incident for context, then ask a question or choose a suggested prompt. Copilot can use workspace incident history and Hindsight memories; verify recommendations before acting." },
  { title: "Find past resolutions", category: "Memory", path: "/memory", answer: "Memory Explorer lets you search Hindsight with a natural-language query and browse verified resolutions saved from resolved incidents." },
  { title: "Add a teammate", category: "Team", path: "/team", answer: "Open Team and choose Add member. IncidentIQ generates a temporary password and shows it once. Share it securely; no invitation email is sent." },
  { title: "Send an event or upload logs", category: "Integrations", path: "/integrations", answer: "The Integrations page includes a manual event form, a copyable REST API example, and a log upload form for existing incidents. Test events create real incident records." },
  { title: "Manage workspace services", category: "Services", path: "/projects", answer: "Create services in the Services catalog and link incidents to them when reporting an incident. The catalog summarizes related and active incidents." },
];

function useAuthRedirect() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!localStorage.getItem("incidentiq_token")) navigate("/login");
  }, [navigate]);
}

function Shell({ children }: { children: React.ReactNode }) {
  useAuthRedirect();
  const [mobile, setMobile] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<CurrentUser | null>(null);
  const [profileError, setProfileError] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpQuery, setHelpQuery] = useState("");
  const [activeHelpArticle, setActiveHelpArticle] = useState<string | null>(null);
  const helpSearchRef = useRef<HTMLInputElement>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    api.get("/auth/me")
      .then(({ data }) => { if (active) setProfile(data); })
      .catch((err) => {
        if (active && err?.response?.status !== 401) {
          setProfileError(err?.response?.data?.detail || "Unable to load account details.");
        }
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!profileOpen) return;
    function closeOnOutside(event: MouseEvent) {
      if (!profileMenuRef.current?.contains(event.target as Node)) setProfileOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setProfileOpen(false);
    }
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [profileOpen]);

  useEffect(() => {
    if (!helpOpen) return;
    helpSearchRef.current?.focus();
    function handleHelpKeys(event: KeyboardEvent) {
      if (event.key === "Escape") setHelpOpen(false);
    }
    document.addEventListener("keydown", handleHelpKeys);
    return () => document.removeEventListener("keydown", handleHelpKeys);
  }, [helpOpen]);

  useEffect(() => {
    function openHelpShortcut(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const isTyping = target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName || "");
      if (event.key === "?" && !isTyping) {
        event.preventDefault();
        setHelpOpen((open) => !open);
      }
    }
    document.addEventListener("keydown", openHelpShortcut);
    return () => document.removeEventListener("keydown", openHelpShortcut);
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const targets = document.querySelectorAll(".page-heading, .motion-card, .motion-row");
    if (!targets.length) return;
    animate(targets, {
      opacity: [0, 1],
      translateY: [12, 0],
      delay: stagger(55),
      duration: 620,
      ease: "out(3)",
    });
  }, [location.pathname]);

  return (
    <div className="shell">
      <aside className={mobile ? "sidebar open" : "sidebar"}>
        <Link to="/" className="brand"><span className="brand-mark"><Activity size={19} /></span><span>incident<span className="brand-iq">IQ</span></span><span className="brand-version">OPS</span></Link>
        <div className="workspace-switch"><span className="workspace-glyph">{initials(profile?.organization).slice(0, 1)}</span><span className="workspace-copy"><strong>{profile?.organization || "Workspace"}</strong><small>Production workspace</small></span><ChevronDown size={15} /></div>
        <nav className="side-nav">
          {navGroups.map((group) => (
            <div className={`nav-group${collapsedGroups[group.title] ? " collapsed" : ""}`} key={group.title}>
              <button className="nav-group-toggle" aria-expanded={!collapsedGroups[group.title]} onClick={() => setCollapsedGroups((groups) => ({ ...groups, [group.title]: !groups[group.title] }))}>
                <span className="nav-group-title">{group.title}</span><ChevronDown size={13} />
              </button>
              <div className="nav-group-links">{nav.filter((item) => group.paths.includes(item.path)).map(({ path, label, icon: Icon }) => (
                <NavLink key={path} end={path === "/"} to={path} onClick={() => setMobile(false)} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
                <Icon size={17} strokeWidth={1.8} /><span>{label}</span><ChevronRight className="nav-link-chevron" size={13} />
                </NavLink>
              ))}</div>
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="memory-health"><span className="health-icon"><Database size={16} /></span><div><strong>Memory engine</strong><small><i className="live-dot" /> Hindsight online</small></div><ShieldCheck size={14} /></div>
          <button className="help-link" onClick={() => { setHelpQuery(""); setActiveHelpArticle(null); setHelpOpen(true); setMobile(false); }}><LifeBuoy size={16} /><span>Help center</span><span className="help-shortcut">?</span></button>
          <div className="profile-row"><div className="profile-avatar">{initials(profile?.name)}</div><div className="profile-copy"><strong>{profile?.name || "Loading profile..."}</strong><small>{profile?.role || "Workspace member"}</small></div></div>
          <button className="logout" onClick={() => navigate("/logout")}><LogOut size={16} /> Sign out</button>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <button className="icon-button menu-button" onClick={() => setMobile(!mobile)} aria-label="Toggle navigation"><Menu size={18} /></button>
          <div className="breadcrumbs"><span>{profile?.organization || "Workspace"}</span><ChevronRight size={14} /><strong>{nav.find((item) => item.path === location.pathname)?.label || "Incident details"}</strong></div>
          <div className="search"><Search size={16} /><span>Search incidents, services...</span><kbd><Command size={11} /> K</kbd></div>
          <div className="top-actions">
            <span className="system-status"><i className="live-dot" /> All systems operational</span>
            <span className="icon-button notification-button" aria-label="Notifications"><Bell size={17} /><i /></span>
            <div className="profile-dropdown" ref={profileMenuRef}>
              <button type="button" className="profile-trigger" aria-label="Open profile menu" aria-expanded={profileOpen} onClick={() => setProfileOpen((open) => !open)}>
                <span className="profile-avatar top-avatar">{initials(profile?.name)}</span>
              </button>
              {profileOpen && <div className="profile-popover">
                <p className="eyebrow">SIGNED IN AS</p>
                <strong>{profile?.name || "Your account"}</strong>
                <small>{profile?.email || profileError || "Loading account details..."}</small>
                <span className="profile-role">{profile?.role || "Workspace member"}</span>
                <Link to="/team" onClick={() => setProfileOpen(false)}><Users size={14} /> Manage team</Link>
                <button className="profile-signout" onClick={() => navigate("/logout")}><LogOut size={14} /> Sign out</button>
              </div>}
            </div>
          </div>
        </header>
        <div className="content">{children}</div>
      </main>
      {helpOpen && <div className="help-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setHelpOpen(false); }}>
        <section className="help-dialog" role="dialog" aria-modal="true" aria-labelledby="help-title">
          <div className="help-dialog-header">
            <span className="help-dialog-icon"><LifeBuoy size={18} /></span>
            <div><p className="eyebrow">INCIDENTIQ SUPPORT</p><h2 id="help-title">How can we help?</h2></div>
            <button className="icon-button" aria-label="Close help center" onClick={() => setHelpOpen(false)}><X size={16} /></button>
          </div>
          <label className="help-search"><Search size={16} /><input ref={helpSearchRef} aria-label="Search help guides" value={helpQuery} onChange={(event) => { setHelpQuery(event.target.value); setActiveHelpArticle(null); }} placeholder="Search guides and FAQs..." /><kbd>ESC</kbd></label>
          <div className="help-dialog-content">
            <div className="help-article-list">
              <p className="eyebrow">QUICK GUIDES</p>
              {helpArticles.filter((article) => `${article.title} ${article.category} ${article.answer}`.toLowerCase().includes(helpQuery.toLowerCase())).map((article) => (
                <button className={`help-article${activeHelpArticle === article.title ? " selected" : ""}`} key={article.title} onClick={() => setActiveHelpArticle(article.title)}>
                  <span><BookOpen size={15} /></span><span><strong>{article.title}</strong><small>{article.category}</small></span><ChevronRight size={14} />
                </button>
              ))}
              {!helpArticles.some((article) => `${article.title} ${article.category} ${article.answer}`.toLowerCase().includes(helpQuery.toLowerCase())) && <p className="help-no-results">No matching guides. Try “incident”, “team”, or “memory”.</p>}
            </div>
            <div className="help-article-detail">
              {(() => {
                const article = helpArticles.find((item) => item.title === activeHelpArticle);
                return article ? <>
                  <p className="eyebrow">{article.category.toUpperCase()} GUIDE</p>
                  <h3>{article.title}</h3>
                  <p>{article.answer}</p>
                  <Link className="primary-link" to={article.path} onClick={() => setHelpOpen(false)}>Open {article.category}<ChevronRight size={14} /></Link>
                </> : <>
                  <span className="help-detail-icon"><LifeBuoy size={21} /></span>
                  <h3>Incident response, made clearer.</h3>
                  <p>Choose a guide to see steps for incidents, AI investigation, memory, teammates, services, and integrations.</p>
                  <span className="help-tip"><Command size={13} /> Tip: use the sidebar to move between workspace tools.</span>
                </>;
              })()}
            </div>
          </div>
          <div className="help-dialog-footer"><span>Need a hand? Start with a guide, then open the related workspace page.</span><button onClick={() => setHelpOpen(false)}>Close help</button></div>
        </section>
      </div>}
    </div>
  );
}

function Login() {
  const navigate = useNavigate();
  const [register, setRegister] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const logoutWarning = sessionStorage.getItem("incidentiq_logout_warning");
    if (logoutWarning) {
      setError(logoutWarning);
      sessionStorage.removeItem("incidentiq_logout_warning");
    } else if (sessionStorage.getItem("incidentiq_session_expired")) {
      setError("Your session expired. Please sign in again.");
      sessionStorage.removeItem("incidentiq_session_expired");
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const targets = document.querySelectorAll(".auth-story .brand, .story-content, .auth-card");
    if (!targets.length) return;
    animate(targets, {
      opacity: [0, 1],
      translateY: [16, 0],
      delay: stagger(100),
      duration: 720,
      ease: "out(3)",
    });
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      const payload = {
        email: String(data.get("email")),
        password: String(data.get("password")),
      };
      const response = register
        ? await api.post("/auth/register", {
            ...payload,
            name: String(data.get("name") || "Demo Engineer"),
            organization_name: String(data.get("organization") || "Acme Engineering"),
          })
        : await api.post("/auth/login", payload);
      localStorage.setItem("incidentiq_token", response.data.access_token);
      navigate("/");
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      if (typeof detail === "string") {
        setError(detail);
      } else if (Array.isArray(detail)) {
        setError(detail.map((item: any) => item.msg).join(", "));
      } else if (!err?.response) {
        setError(`Unable to reach the API. Check that the backend is running and allows ${window.location.origin}.`);
      } else {
        setError(`The API returned HTTP ${err.response.status}. Check the backend logs and try again.`);
      }
    }
  }
  return (
    <div className="auth-page">
      <div className="auth-layout">
        <section className="auth-story">
          <Link to="/login" className="brand auth-brand"><span className="brand-mark"><Activity size={19} /></span><span>incident<span className="brand-iq">IQ</span></span><span className="brand-version">OPS</span></Link>
          <div className="story-content">
            <span className="story-kicker"><i className="live-dot" /> INTELLIGENCE THAT COMPOUNDS</span>
            <h2>Every incident<br />makes the next one<br /><em>easier.</em></h2>
            <p>One place to investigate, resolve, and remember what your team learns in production.</p>
            <div className="story-visual">
              <div className="signal-orbit orbit-one" /><div className="signal-orbit orbit-two" />
              <div className="signal-core"><Activity size={28} /></div>
              <span className="signal-label signal-label-a">RECALL <b>Relevant memory</b></span>
              <span className="signal-label signal-label-b">LEARN <b>Verified resolution</b></span>
            </div>
          </div>
          <div className="auth-footnote"><ShieldCheck size={14} /> Your operational knowledge stays yours.</div>
        </section>
        <section className="auth-panel">
          <div className="auth-card">
            <div className="mobile-auth-brand"><span className="brand-mark"><Activity size={19} /></span><span>incident<span className="brand-iq">IQ</span></span></div>
            <p className="eyebrow">{register ? "START YOUR WORKSPACE" : "WELCOME BACK"}</p>
            <h1>{register ? "Create your account" : "Sign in to IncidentIQ"}</h1>
            <p className="auth-intro">{register ? "Set up your team’s incident command center." : "Your team’s operational memory is waiting."}</p>
            <form onSubmit={submit}>
              {register && <><label>Full name<input name="name" required placeholder="Olivia Chen" /></label><label>Organization<input name="organization" required placeholder="Acme Engineering" /></label></>}
              <label>Work email<input name="email" type="email" required placeholder="you@company.com" /></label>
              <label>Password<input name="password" type="password" minLength={8} required placeholder="Enter your password" /></label>
              {error && <div className="error">{error}</div>}
              <button className="primary" type="submit">{register ? "Create workspace" : "Continue"}<ChevronRight size={16} /></button>
            </form>
            <div className="auth-divider"><span>SECURE WORKSPACE ACCESS</span></div>
            <p className="auth-switch">{register ? "Already have an account?" : "New to IncidentIQ?"}<button className="text-button" onClick={() => setRegister(!register)}>{register ? "Sign in" : "Create an account"}</button></p>
            <p className="legal-note">Protected workspace access · Hindsight-powered memory</p>
          </div>
          <span className="auth-panel-caption"><Wifi size={13} /> IncidentIQ status: all systems normal</span>
        </section>
      </div>
    </div>
  );
}

function StatCard({ label, value, tone }: { label: string; value: number | string; tone: string }) {
  const Icon = tone === "green" ? ShieldCheck : tone === "orange" ? Activity : tone === "red" ? Activity : ChartNoAxesCombined;
  return <article className={`card stat-card motion-card stat-${tone}`}><div className={`stat-icon ${tone}`}><Icon size={17} /></div><div className="stat-copy"><p>{label}</p><strong>{typeof value === "number" ? value.toLocaleString() : value}</strong><small>{tone === "red" ? "Requires attention" : tone === "green" ? "Resolved to date" : tone === "orange" ? "Currently open" : "All time"}</small></div><span className="stat-accent" /></article>;
}

function severityDonut(severity: { severity: string; count: number }[]) {
  const counts = ["SEV-1", "SEV-2", "SEV-3", "SEV-4"].map(
    (level) => severity.find((item) => item.severity === level)?.count || 0,
  );
  const total = counts.reduce((sum, count) => sum + count, 0) || 1;
  const stops = counts.map((count, index) =>
    (counts.slice(0, index + 1).reduce((sum, value) => sum + value, 0) / total) * 100,
  );
  return `conic-gradient(#c8504a 0 ${stops[0]}%, #d29255 ${stops[0]}% ${stops[1]}%, #779b55 ${stops[1]}% ${stops[2]}%, #4d8c68 ${stops[2]}% 100%)`;
}

function Dashboard() {
  const [stats, setStats] = useState<any>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [severity, setSeverity] = useState<any[]>([]);
  const [userName, setUserName] = useState("there");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [weeks, setWeeks] = useState(12);
  async function loadDashboard() {
    setLoading(true);
    setError("");
    try {
      const [overviewResponse, incidentResponse, severityResponse, userResponse] = await Promise.all([
        api.get("/analytics/overview"),
        api.get("/incidents?page_size=100"),
        api.get("/analytics/severity"),
        api.get("/auth/me"),
      ]);
      setStats(overviewResponse.data);
      setIncidents(incidentResponse.data.items || []);
      setSeverity(severityResponse.data);
      setUserName(userResponse.data.name?.split(/\s+/)[0] || "there");
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Unable to load the workspace overview.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { loadDashboard(); }, []);
  const currentWeek = new Date();
  currentWeek.setHours(0, 0, 0, 0);
  currentWeek.setDate(currentWeek.getDate() - ((currentWeek.getDay() + 6) % 7));
  const weeklyActivity = Array.from({ length: weeks }, (_, index) => {
    const start = new Date(currentWeek);
    start.setDate(start.getDate() - (weeks - 1 - index) * 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    const count = incidents.filter((incident) => {
      const created = new Date(incident.created_at);
      return created >= start && created < end;
    }).length;
    return { label: start.toLocaleDateString("en-US", { month: "short", day: "numeric" }), count };
  });
  const peakWeek = Math.max(1, ...weeklyActivity.map((week) => week.count));
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  return (
    <Shell>
      <div className="page-heading dashboard-heading"><div><p className="eyebrow"><i className="live-dot" /> LIVE OPERATIONS · {new Date().toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" }).toUpperCase()}</p><h1>{greeting}, {userName}<span className="heading-period">.</span></h1><p className="heading-subtitle">Here’s the pulse of your production environment.</p></div><div className="heading-actions"><button className="secondary-button" onClick={() => void loadDashboard()} disabled={loading}><RefreshCw size={14} className={loading ? "spin" : ""} /> {loading ? "Refreshing" : "Refresh"}</button><Link className="primary-link" to="/incidents/new"><Plus size={16} /> Report incident</Link></div></div>
      {error && <div className="error">{error}</div>}
      <div className="stats-grid">
        <StatCard label="Total incidents" value={loading ? "—" : stats?.total_incidents || 0} tone="blue" />
        <StatCard label="Active" value={loading ? "—" : stats?.active_incidents || 0} tone="orange" />
        <StatCard label="Critical" value={loading ? "—" : stats?.critical_incidents || 0} tone="red" />
        <StatCard label="Resolved" value={loading ? "—" : stats?.resolved_incidents || 0} tone="green" />
      </div>
      <div className="dashboard-grid">
        <article className="card wide-card motion-card">
          <div className="card-heading"><div><p className="eyebrow">OPERATIONS · LAST {weeks} WEEKS</p><h2>Incident activity</h2></div><select className="overview-range" aria-label="Activity time range" value={weeks} onChange={(event) => setWeeks(Number(event.target.value))}><option value={4}>Last 4 weeks</option><option value={8}>Last 8 weeks</option><option value={12}>Last 12 weeks</option></select></div>
          <div className="chart-summary"><strong>{loading ? "—" : stats?.total_incidents || 0}</strong><span>incidents tracked</span><span className="chart-summary-note"><i className="live-dot" /> Live database</span></div>
          <div className="trend-bars">{weeklyActivity.map((week) => <div className="chart-column" key={week.label}><i title={`${week.count} incident${week.count === 1 ? "" : "s"}`} style={{ height: week.count ? `${Math.max(8, (week.count / peakWeek) * 100)}%` : "0%" }} /><small>{week.label}</small></div>)}</div>
        </article>
        <article className="card severity-card motion-card">
          <div className="card-heading"><div><p className="eyebrow">CURRENT DISTRIBUTION</p><h2>By severity</h2></div><span className="distribution-mark">%</span></div>
          <div className="severity-donut" style={{ background: severityDonut(severity) }}><div><strong>{loading ? "—" : stats?.total_incidents || 0}</strong><small>Total</small></div></div>
          <div className="severity-list">
            {["SEV-1","SEV-2","SEV-3","SEV-4"].map((label, index) => {
              const count = severity.find((item) => item.severity === label)?.count || 0;
              const colors = ["red", "orange", "blue", "green"];
              return <div key={label}><span className={`dot ${colors[index]}`} /><span>{label}<small>{["Critical","High","Medium","Low"][index]}</small></span><strong>{count}</strong></div>;
            })}
          </div>
        </article>
      </div>
      <article className="card recent-card motion-card">
        <div className="card-heading"><div><p className="eyebrow">TRIAGE QUEUE</p><h2>Recent incidents <span className="inline-count">{incidents.length}</span></h2></div><Link className="view-all" to="/incidents">View incident queue <span>↗</span></Link></div>
        {loading ? <div className="empty">Loading your latest incidents...</div> : incidents.length === 0 ? <div className="empty">No incidents yet. Create the first incident to begin analysis.</div> : (
          <div className="table">{incidents.slice(0, 6).map((item) => <Link className="table-row motion-row" key={item.id} to={`/incidents/${item.id}`}><span className={`severity ${item.severity.toLowerCase()}`}>{item.severity}</span><div className="incident-title-cell"><strong>{item.title}</strong><small><span className="service-mark">{item.service_name.slice(0,1)}</span>{item.service_name}<i /> {item.environment}</small></div><span className={`status ${item.status.toLowerCase()}`}>{item.status}</span><span className="row-time">{new Date(item.created_at).toLocaleDateString()}</span><ChevronRight size={15} /></Link>)}</div>
        )}
      </article>
    </Shell>
  );
}

function IncidentList() {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("");
  const [severity, setSeverity] = useState("");
  const [query, setQuery] = useState("");
  const [searchText, setSearchText] = useState("");
  const [error, setError] = useState("");
  const [statusError, setStatusError] = useState("");
  const [savingStatusId, setSavingStatusId] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    api.get("/incidents", {
      params: {
        page_size: 100,
        ...(status && { status }),
        ...(severity && { severity }),
        ...(query && { search: query }),
      },
    })
      .then(({ data }) => { if (active) setIncidents(data.items || []); })
      .catch((err) => { if (active) setError(err?.response?.data?.detail || "Unable to load incidents."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [status, severity, query]);
  async function updateIncidentStatus(incident: Incident, nextStatus: string) {
    if (incident.status === nextStatus) return;
    setSavingStatusId(incident.id);
    setStatusError("");
    try {
      const { data } = await api.patch(`/incidents/${incident.id}/status`, { status: nextStatus });
      setIncidents((items) => status && status !== nextStatus
        ? items.filter((item) => item.id !== incident.id)
        : items.map((item) => item.id === incident.id ? data : item));
    } catch (err: any) {
      setStatusError(err?.response?.data?.detail || `Unable to update ${incident.title}.`);
    } finally {
      setSavingStatusId("");
    }
  }
  return (
    <Shell>
      <div className="page-heading"><div><p className="eyebrow">INCIDENT COMMAND CENTER</p><h1>Incidents</h1><p className="heading-subtitle">Triage, update, and track your workspace incidents.</p></div><Link className="primary-link" to="/incidents/new"><Plus size={16} /> New incident</Link></div>
      <article className="card">
        <div className="incident-filters">
          <form onSubmit={(event) => { event.preventDefault(); setQuery(searchText.trim()); }}>
            <input aria-label="Search incidents" value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search title or error..." />
            <button className="secondary-button" type="submit"><Search size={14} /> Search</button>
          </form>
          <select aria-label="Filter by status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>
            {incidentStatuses.map((value) => <option key={value}>{value}</option>)}
          </select>
          <select aria-label="Filter by severity" value={severity} onChange={(event) => setSeverity(event.target.value)}>
            <option value="">All severities</option>
            {["SEV-1", "SEV-2", "SEV-3", "SEV-4"].map((value) => <option key={value}>{value}</option>)}
          </select>
          {(query || status || severity) && <button className="text-button" onClick={() => { setSearchText(""); setQuery(""); setStatus(""); setSeverity(""); }}>Clear filters</button>}
        </div>
        {error && <div className="error">{error}</div>}
        {statusError && <div className="error">{statusError}</div>}
        <div className="incident-results-heading"><strong>{loading ? "Loading incidents..." : `${incidents.length} incident${incidents.length === 1 ? "" : "s"}`}</strong><span>Open an incident for full details and AI analysis.</span></div>
        {loading ? <div className="empty">Loading incidents...</div> : incidents.length === 0 ? <div className="empty">No incidents match these filters.</div> : (
          <div className="incident-list">{incidents.map((item) => (
            <div className="incident-list-row" key={item.id}>
              <span className={`severity ${item.severity.toLowerCase()}`}>{item.severity}</span>
              <div className="incident-list-copy">
                <Link to={`/incidents/${item.id}`}><strong>{item.title}</strong></Link>
                <small><span>{item.service_name}</span><i />{item.environment}<i />{item.priority} priority · {new Date(item.created_at).toLocaleDateString()}</small>
              </div>
              <select aria-label={`Update status for ${item.title}`} value={item.status} disabled={savingStatusId === item.id} onChange={(event) => void updateIncidentStatus(item, event.target.value)}>
                {incidentStatuses.map((value) => <option key={value}>{value}</option>)}
              </select>
              <Link className="incident-open-link" to={`/incidents/${item.id}`}>Details <ChevronRight size={14} /></Link>
            </div>
          ))}</div>
        )}
      </article>
    </Shell>
  );
}

function NewIncident() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectError, setProjectError] = useState("");
  const [projectId, setProjectId] = useState("");
  const [serviceName, setServiceName] = useState("");
  useEffect(() => {
    api.get("/projects")
      .then(({ data }) => setProjects(data))
      .catch((err) => setProjectError(err?.response?.data?.detail || "Unable to load services."));
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      const payload = Object.fromEntries(data.entries());
      if (!payload.project_id) delete payload.project_id;
      const response = await api.post("/incidents", payload);
      navigate(`/incidents/${response.data.id}`);
    } catch (err: any) { setError(err?.response?.data?.detail || "Could not create incident"); }
  }
  return (
    <Shell>
      <div className="page-heading"><div><p className="eyebrow">Create record</p><h1>New incident</h1></div></div>
      <form className="incident-form card" onSubmit={submit}>
        <label>Incident title<input name="title" required placeholder="Payment API is returning HTTP 500 errors" /></label>
        <label>Description<textarea name="description" rows={4} placeholder="Describe symptoms and impact" /></label>
        <div className="form-grid">
          <label>Workspace service<select name="project_id" value={projectId} onChange={(event) => {
            const selectedProjectId = event.target.value;
            setProjectId(selectedProjectId);
            setServiceName(projects.find((project) => project.id === selectedProjectId)?.name || serviceName);
          }}><option value="">Not linked to a service</option>{projects.map((project) => <option value={project.id} key={project.id}>{project.name}</option>)}</select></label>
          <label>Service name<input name="service_name" value={serviceName} onChange={(event) => setServiceName(event.target.value)} placeholder="Payment API" /></label>
          <label>Environment<select name="environment"><option>production</option><option>staging</option><option>development</option></select></label>
          <label>Severity<select name="severity" defaultValue="SEV-3"><option>SEV-1</option><option>SEV-2</option><option>SEV-3</option><option>SEV-4</option></select></label>
          <label>Priority<select name="priority" defaultValue="Medium"><option>Critical</option><option>High</option><option>Medium</option><option>Low</option></select></label>
        </div>
        <label>Error message<input name="error_message" placeholder="HTTP 500 / database timeout" /></label>
        <label>Application logs<textarea name="application_logs" rows={8} placeholder="Paste application logs here" /></label>
        {projectError && <div className="error">{projectError}</div>}
        {error && <div className="error">{error}</div>}
        <button className="primary" type="submit">Create incident</button>
      </form>
    </Shell>
  );
}

function IncidentDetail() {
  const { id = "" } = useParams();
  const [incident, setIncident] = useState<Incident | null>(null);
  const [analysis, setAnalysis] = useState<any>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState("");
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusError, setStatusError] = useState("");
  useEffect(() => {
    let active = true;
    api.get(`/incidents/${id}`).then(({ data }) => { if (active) setIncident(data); });
    api.get(`/incidents/${id}/analysis`)
      .then(({ data }) => { if (active) setAnalysis(data || null); })
      .catch((err) => {
        if (active) setAnalysisError(err?.response?.data?.detail || "Unable to load AI analysis.");
      });
    return () => { active = false; };
  }, [id]);
  async function analyze() {
    setAnalyzing(true);
    setAnalysisError("");
    try { const { data } = await api.post(`/incidents/${id}/analyze`); setAnalysis(data); }
    catch (err: any) { setAnalysisError(err?.response?.data?.detail || "Unable to run AI analysis."); }
    finally { setAnalyzing(false); }
  }
  async function changeStatus(nextStatus: string) {
    if (!incident || nextStatus === incident.status) return;
    setStatusSaving(true);
    setStatusError("");
    try {
      const { data } = await api.patch(`/incidents/${id}/status`, { status: nextStatus });
      setIncident(data);
    } catch (err: any) {
      setStatusError(err?.response?.data?.detail || "Unable to update incident status.");
    } finally {
      setStatusSaving(false);
    }
  }
  if (!incident) return <Shell><div className="empty">Loading incident...</div></Shell>;
  const diagnosis = analysis?.diagnosis;
  return (
    <Shell>
      <div className="page-heading"><div><p className="eyebrow">{incident.synthetic ? "Synthetic demo incident" : `INC-${incident.id.slice(0, 8).toUpperCase()}`}</p><h1>{incident.title}</h1></div><div className="incident-actions"><label className="status-control">Status<select value={incident.status} disabled={statusSaving} onChange={(event) => changeStatus(event.target.value)}>{incidentStatuses.map((value) => <option key={value}>{value}</option>)}</select></label><button className="primary" onClick={analyze} disabled={analyzing}>{analyzing ? "Analyzing..." : "Analyze with AI"}</button></div></div>
      {statusError && <div className="error">{statusError}</div>}
      <div className="detail-grid">
        <article className="card"><div className="card-heading"><h2>Incident summary</h2><span className={`status ${incident.status.toLowerCase()}`}>{incident.status}</span></div><p>{incident.description || "No description provided."}</p><div className="meta-grid"><div><small>Service</small><strong>{incident.service_name}</strong></div><div><small>Environment</small><strong>{incident.environment}</strong></div><div><small>Severity</small><strong>{incident.severity}</strong></div></div></article>
        <article className="card"><div className="card-heading"><h2>AI diagnosis</h2>{analysis?.memory_status && <span className="memory-badge">{analysis.memory_status}</span>}</div>{analysisError ? <div className="error">{analysisError}</div> : diagnosis ? <><p>{diagnosis.summary}</p><h3>Recommended sequence</h3><ol>{(diagnosis.recommended_troubleshooting_sequence || []).map((step: string, i: number) => <li key={i}>{step}</li>)}</ol><div className="memory-explanation">{diagnosis.memory_usage_explanation}</div></> : <div className="empty">Run AI analysis to generate a diagnosis and retrieve Hindsight memories.</div>}</article>
        <article className="card"><h2>Original logs</h2><pre>{incident.application_logs || incident.error_message || "No logs captured."}</pre></article>
        <article className="card"><h2>Resolution</h2>{incident.resolution ? <><small>Root cause</small><p>{incident.root_cause}</p><small>Resolution</small><p>{incident.resolution}</p></> : <div className="empty">This incident is not yet confirmed resolved.</div>}</article>
      </div>
    </Shell>
  );
}

function Copilot() {
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<{
    role: "assistant" | "user";
    text: string;
    answer?: any;
    memoryCount?: number;
  }[]>([
    { role: "assistant", text: "I can connect the dots across incidents and verified resolutions. What are you investigating?" },
  ]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [incidentId, setIncidentId] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const messagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    api.get("/incidents?page_size=100")
      .then(({ data }) => { if (active) setIncidents(data.items || []); })
      .catch((err) => { if (active) setError(err?.response?.data?.detail || "Unable to load incident context."); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (messagesRef.current) messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
  }, [messages, sending]);

  async function sendQuestion(questionText: string) {
    const question = questionText.trim();
    if (!question || sending) return;
    setMessages((items) => [...items, { role: "user", text: question }]);
    setMessage("");
    setError("");
    setSending(true);
    try {
      const { data } = await api.post("/assistant/chat", {
        message: question,
        ...(incidentId && { incident_id: incidentId }),
      });
      setMessages((items) => [...items, {
        role: "assistant",
        text: data.answer?.summary || "No response was generated.",
        answer: data.answer,
        memoryCount: Array.isArray(data.memories) ? data.memories.length : 0,
      }]);
    } catch (err: any) {
      const detail = err?.response?.data?.detail || "The assistant could not complete this request.";
      setError(detail);
      setMessages((items) => [...items, { role: "assistant", text: detail }]);
    } finally {
      setSending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendQuestion(message);
  }

  function clearConversation() {
    setError("");
    setMessages([{ role: "assistant", text: "Conversation cleared. What should we investigate next?" }]);
  }

  const suggestions = [
    "What are the most common incident causes?",
    "How should I investigate a new 500 error?",
    "Which fixes have worked for us before?",
  ];

  return (
    <Shell>
      <div className="page-heading copilot-heading">
        <div><p className="eyebrow">INCIDENT INTELLIGENCE</p><h1>AI Copilot</h1><p className="heading-subtitle">Investigate with context from your operational history.</p></div>
        <span className="memory-badge available"><BrainCircuit size={13} /> Groq + Hindsight</span>
      </div>
      <div className="copilot-layout">
        <article className="card chat-card">
          <div className="copilot-toolbar">
            <div><span className="copilot-live-dot" /> <strong>Incident assistant</strong><small>Answers are grounded in your workspace data</small></div>
            <button className="secondary-button" onClick={clearConversation}><RefreshCw size={13} /> Clear chat</button>
          </div>
          <div className="chat-messages" ref={messagesRef} aria-live="polite">
            {messages.map((item, i) => (
              <div key={`${i}-${item.role}`} className={`chat-message ${item.role}`}>
                <span>{item.role === "assistant" ? "IQ" : initials("You")}</span>
                <div className="chat-bubble">
                  <p>{item.text}</p>
                  {item.answer?.detected_error_type && <div className="copilot-answer-meta"><span>{item.answer.detected_error_type}</span>{item.answer.risk_level && <span>Risk: {item.answer.risk_level}</span>}</div>}
                  {item.answer?.potential_root_causes?.length > 0 && <div className="copilot-answer-section"><strong>Possible causes</strong><ul>{item.answer.potential_root_causes.slice(0, 3).map((cause: any, index: number) => <li key={index}>{cause.hypothesis}</li>)}</ul></div>}
                  {item.answer?.recommended_troubleshooting_sequence?.length > 0 && <div className="copilot-answer-section"><strong>Suggested next steps</strong><ol>{item.answer.recommended_troubleshooting_sequence.slice(0, 4).map((step: string, index: number) => <li key={index}>{step}</li>)}</ol></div>}
                  {item.answer?.memory_usage_explanation && <small className="copilot-memory-note"><BrainCircuit size={12} /> {item.answer.memory_usage_explanation}{item.memoryCount ? ` · ${item.memoryCount} memories considered` : ""}</small>}
                </div>
              </div>
            ))}
            {sending && <div className="assistant-typing"><span /><span /><span /> Searching incident context…</div>}
          </div>
          <div className="copilot-composer">
            <label className="copilot-context">Incident context
              <select value={incidentId} onChange={(event) => setIncidentId(event.target.value)}>
                <option value="">All workspace incidents</option>
                {incidents.map((incident) => <option value={incident.id} key={incident.id}>{incident.title}</option>)}
              </select>
            </label>
            {error && <div className="error">{error}</div>}
            <form className="chat-input" onSubmit={submit}>
              <input value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Ask about incidents, causes, or fixes..." aria-label="Ask the IncidentIQ Copilot" />
              <button className="primary" type="submit" disabled={sending || !message.trim()}><Send size={14} /> {sending ? "Thinking..." : "Ask"}</button>
            </form>
            <small>AI responses are suggestions. Verify actions against your production procedures.</small>
          </div>
        </article>
        <aside className="card copilot-prompts">
          <p className="eyebrow">START AN INVESTIGATION</p>
          <h2>Ask a question</h2>
          <p>Use a prompt below, or ask about a specific incident using the context selector.</p>
          <div className="prompt-list">{suggestions.map((suggestion) => <button key={suggestion} onClick={() => void sendQuestion(suggestion)} disabled={sending}>{suggestion}<ChevronRight size={14} /></button>)}</div>
          <div className="copilot-safety"><AlertCircle size={15} /><span>Copilot uses incident history as context, not as instructions.</span></div>
        </aside>
      </div>
    </Shell>
  );
}

function MemoryExplorer() {
  const [status, setStatus] = useState<any>(null);
  const [memories, setMemories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [memoryQuery, setMemoryQuery] = useState("");
  const [recallQuery, setRecallQuery] = useState("");
  const [recallResults, setRecallResults] = useState<any[]>([]);
  const [recalling, setRecalling] = useState(false);
  const [recallError, setRecallError] = useState("");
  useEffect(() => {
    let active = true;
    Promise.all([api.get("/memory/status"), api.get("/memory/incidents")])
      .then(([statusResponse, memoryResponse]) => {
        if (!active) return;
        setStatus(statusResponse.data);
        setMemories(memoryResponse.data);
      })
      .catch((err) => { if (active) setError(err?.response?.data?.detail || "Unable to load workspace memory."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  async function searchMemory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!memoryQuery.trim()) return;
    setRecalling(true);
    setRecallError("");
    try {
      const { data } = await api.post("/memory/recall", { query: memoryQuery.trim() });
      const results = Array.isArray(data) ? data : data.memories || data.results || [];
      setRecallResults(Array.isArray(results) ? results : []);
      setRecallQuery(memoryQuery.trim());
    } catch (err: any) {
      setRecallError(err?.response?.data?.detail || "Unable to search Hindsight memories.");
      setRecallResults([]);
    } finally {
      setRecalling(false);
    }
  }
  const filteredMemories = memories.filter((item) =>
    `${item.title} ${item.service} ${item.root_cause} ${item.resolution}`.toLowerCase().includes(memoryQuery.toLowerCase()),
  );
  const available = Boolean(status?.available);

  return (
    <Shell>
      <div className="page-heading memory-heading">
        <div><p className="eyebrow">PERSISTENT OPERATIONAL KNOWLEDGE</p><h1>Memory Explorer</h1><p className="heading-subtitle">Search what your team has learned from resolved incidents.</p></div>
        <span className={`memory-badge ${available ? "available" : ""}`}><BrainCircuit size={13} /> {loading ? "Checking memory..." : available ? "Hindsight connected" : "Hindsight unavailable"}</span>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="memory-overview">
        <article className="card memory-bank-card"><div className="memory-card-icon"><Database size={17} /></div><div><p className="eyebrow">ORGANIZATION MEMORY BANK</p><strong>{status?.bank || "Not available"}</strong><small>{available ? "Private to this workspace" : "Check Hindsight configuration and connectivity."}</small></div><span className={`memory-pulse ${available ? "online" : ""}`} /></article>
        <article className="card memory-stat-card"><p className="eyebrow">VERIFIED RESOLUTIONS</p><strong>{loading ? "—" : memories.length}</strong><small>Saved from resolved incidents</small></article>
        <article className="card memory-stat-card"><p className="eyebrow">MEMORY STATUS</p><strong className={available ? "memory-status-good" : ""}>{loading ? "Checking" : available ? "Online" : "Offline"}</strong><small>Recall and reflection service</small></article>
      </div>
      <div className="memory-workspace">
        <section className="card memory-search-card">
          <div className="card-heading"><div><p className="eyebrow">RECALL</p><h2>Search Hindsight</h2></div><BrainCircuit size={18} /></div>
          <p>Ask a question in natural language to find related operational memories.</p>
          <form className="memory-search-form" onSubmit={searchMemory}>
            <input value={memoryQuery} onChange={(event) => setMemoryQuery(event.target.value)} placeholder="e.g. How did we resolve payment API timeouts?" aria-label="Search Hindsight memories" />
            <button className="primary" type="submit" disabled={recalling || !memoryQuery.trim()}><Search size={14} /> {recalling ? "Searching..." : "Search"}</button>
          </form>
          {recallError && <div className="error">{recallError}</div>}
          {recallQuery && !recalling && <div className="recall-results"><div className="recall-heading"><strong>Results for “{recallQuery}”</strong><span>{recallResults.length} found</span></div>
            {recallResults.length ? recallResults.map((item, index) => {
              const content = item.content || item.text || item.summary || item.memory || JSON.stringify(item);
              return <article className="recall-result" key={item.id || item.id_ || index}><span className="recall-result-mark"><BrainCircuit size={14} /></span><p>{String(content)}</p></article>;
            }) : <div className="empty">No matching memories found.</div>}
          </div>}
        </section>
        <section className="card verified-memory-card">
          <div className="card-heading"><div><p className="eyebrow">TEAM KNOWLEDGE</p><h2>Verified resolutions</h2></div><span className="inline-count">{filteredMemories.length}</span></div>
          <div className="verified-filter"><Search size={14} /><input value={memoryQuery} onChange={(event) => setMemoryQuery(event.target.value)} placeholder="Filter saved resolutions..." aria-label="Filter verified resolutions" /></div>
          {loading ? <div className="empty">Loading verified resolutions...</div> : filteredMemories.length ? <div className="verified-memory-list">{filteredMemories.map((item) => (
            <article className="verified-memory-item" key={item.incident_id}>
              <div className="verified-memory-heading"><span className="service-mark">{item.service?.slice(0, 1).toUpperCase() || "S"}</span><div><strong>{item.title}</strong><small>{item.service} · {new Date(item.created_at).toLocaleDateString()}</small></div><span className="memory-badge available">Verified</span></div>
              <p><b>Root cause</b>{item.root_cause}</p>
              {item.resolution && <p><b>Resolution</b>{item.resolution}</p>}
              <Link to={`/incidents/${item.incident_id}`}>Open incident <ChevronRight size={13} /></Link>
            </article>
          ))}</div> : <div className="empty">No verified resolutions match this search yet.</div>}
        </section>
      </div>
    </Shell>
  );
}

function SimplePage({ title, eyebrow, children }: { title: string; eyebrow: string; children?: React.ReactNode }) {
  return <Shell><div className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1></div></div>{children || <article className="card"><div className="empty">This area is ready for configuration.</div></article>}</Shell>;
}

function Analytics() {
  const [overview, setOverview] = useState<any>(null);
  const [severity, setSeverity] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [serviceSort, setServiceSort] = useState("count");
  async function loadAnalytics() {
    setLoading(true);
    setError("");
    try {
      const [overviewResponse, severityResponse, serviceResponse] = await Promise.all([
        api.get("/analytics/overview"),
        api.get("/analytics/severity"),
        api.get("/analytics/services"),
      ]);
      setOverview(overviewResponse.data);
      setSeverity(severityResponse.data);
      setServices(serviceResponse.data);
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Unable to load analytics.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { loadAnalytics(); }, []);
  const maxSeverity = Math.max(1, ...severity.map((item) => item.count));
  const sortedServices = [...services].sort((a, b) => serviceSort === "name" ? a.service.localeCompare(b.service) : b.count - a.count);
  const maxService = Math.max(1, ...services.map((item) => item.count));
  const maxSeverityItem = [...severity].sort((a, b) => b.count - a.count)[0];
  const topService = [...services].sort((a, b) => b.count - a.count)[0];
  const formatMinutes = (value: number) => value >= 60 ? `${(value / 60).toFixed(1)}h` : `${value.toFixed(0)}m`;

  return (
    <SimplePage title="Analytics" eyebrow="Operational intelligence">
      <div className="analytics-heading">
        <p>Understand incident volume, severity, and response performance across your workspace.</p>
        <button className="secondary-button" onClick={() => void loadAnalytics()} disabled={loading}><RefreshCw size={14} className={loading ? "spin" : ""} /> {loading ? "Refreshing..." : "Refresh data"}</button>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="analytics-metrics">
        <article className="card analytics-metric"><span className="analytics-metric-icon"><Activity size={16} /></span><p>Total incidents</p><strong>{loading ? "—" : overview?.total_incidents ?? 0}</strong><small>All recorded incidents</small></article>
        <article className="card analytics-metric"><span className="analytics-metric-icon warning"><AlertCircle size={16} /></span><p>Active incidents</p><strong>{loading ? "—" : overview?.active_incidents ?? 0}</strong><small>Open, investigating, or mitigating</small></article>
        <article className="card analytics-metric"><span className="analytics-metric-icon clock"><Clock3 size={16} /></span><p>Mean time to resolve</p><strong>{loading ? "—" : formatMinutes(overview?.mttr_minutes || 0)}</strong><small>Resolved incidents with timing data</small></article>
        <article className="card analytics-metric"><span className="analytics-metric-icon"><ShieldCheck size={16} /></span><p>Resolved</p><strong>{loading ? "—" : overview?.resolved_incidents ?? 0}</strong><small>{overview?.synthetic_incidents || 0} synthetic records</small></article>
      </div>
      <div className="analytics-grid">
        <article className="card analytics-card">
          <div className="card-heading"><div><p className="eyebrow">INCIDENT BREAKDOWN</p><h2>By severity</h2></div><span className="analytics-total">{severity.reduce((sum, item) => sum + item.count, 0)} total</span></div>
          {loading ? <div className="empty">Loading severity data...</div> : severity.length ? <div className="analytics-bars">{["SEV-1", "SEV-2", "SEV-3", "SEV-4"].map((level) => {
            const count = severity.find((item) => item.severity === level)?.count || 0;
            return <div className="analytics-bar-row" key={level}><div className={`severity ${level.toLowerCase()}`}>{level}</div><div className="analytics-bar-track"><i className={`severity-fill ${level.toLowerCase()}`} style={{ width: `${(count / maxSeverity) * 100}%` }} /></div><strong>{count}</strong></div>;
          })}</div> : <div className="empty">No severity data available yet.</div>}
        </article>
        <article className="card analytics-card">
          <div className="card-heading"><div><p className="eyebrow">SERVICE HEALTH</p><h2>Incidents by service</h2></div><select aria-label="Sort services" value={serviceSort} onChange={(event) => setServiceSort(event.target.value)}><option value="count">Most incidents</option><option value="name">Name A–Z</option></select></div>
          {loading ? <div className="empty">Loading service data...</div> : sortedServices.length ? <div className="analytics-bars">{sortedServices.map((item) => <div className="analytics-bar-row service-bar-row" key={item.service}><span title={item.service}>{item.service}</span><div className="analytics-bar-track"><i style={{ width: `${(item.count / maxService) * 100}%` }} /></div><strong>{item.count}</strong></div>)}</div> : <div className="empty">No service data available yet.</div>}
        </article>
      </div>
      {!loading && (maxSeverityItem || topService) && <div className="analytics-insights">
        <div><span className="insight-icon"><AlertCircle size={15} /></span><p><strong>Highest severity volume</strong><small>{maxSeverityItem ? `${maxSeverityItem.severity} accounts for ${maxSeverityItem.count} incident${maxSeverityItem.count === 1 ? "" : "s"}.` : "No severity data yet."}</small></p></div>
        <div><span className="insight-icon"><Database size={15} /></span><p><strong>Most impacted service</strong><small>{topService ? `${topService.service} has ${topService.count} incident${topService.count === 1 ? "" : "s"}.` : "No service data yet."}</small></p></div>
      </div>}
    </SimplePage>
  );
}

function Projects() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [serviceSearch, setServiceSearch] = useState("");
  const [saving, setSaving] = useState(false);

  async function loadProjects() {
    setLoading(true);
    try {
      const [projectResponse, incidentResponse] = await Promise.all([
        api.get("/projects"),
        api.get("/incidents?page_size=100"),
      ]);
      setProjects(projectResponse.data);
      setIncidents(incidentResponse.data.items || []);
      setError("");
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Unable to load services.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { loadProjects(); }, []);

  function openForm(project?: Project) {
    setEditing(project || null);
    setName(project?.name || "");
    setDescription(project?.description || "");
    setError("");
    setShowForm(true);
  }
  function closeForm() {
    setShowForm(false);
    setEditing(null);
    setName("");
    setDescription("");
  }
  async function saveProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = { name: name.trim(), description: description.trim() };
      if (editing) await api.put(`/projects/${editing.id}`, payload);
      else await api.post("/projects", payload);
      await loadProjects();
      closeForm();
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Unable to save this service.");
    } finally {
      setSaving(false);
    }
  }
  async function removeProject(project: Project) {
    if (!window.confirm(`Remove "${project.name}"? Existing incidents will be kept without a service link.`)) return;
    setError("");
    try {
      await api.delete(`/projects/${project.id}`);
      await loadProjects();
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Unable to remove this service.");
    }
  }

  const filteredProjects = projects.filter((project) =>
    `${project.name} ${project.description}`.toLowerCase().includes(serviceSearch.toLowerCase()),
  );
  const linkedIncidentCount = incidents.filter((incident) => projects.some((project) =>
    incident.project_id === project.id ||
    (!incident.project_id && incident.service_name.toLowerCase() === project.name.toLowerCase()),
  )).length;
  const activeIncidentCount = incidents.filter((incident) => !["Resolved", "Closed"].includes(incident.status)).length;

  return (
    <SimplePage title="Services & projects" eyebrow="Workspace catalog">
      <div className="service-summary">
        <article className="card"><span><FolderKanban size={15} /></span><div><small>Services</small><strong>{loading ? "—" : projects.length}</strong></div></article>
        <article className="card"><span><Activity size={15} /></span><div><small>Active incidents</small><strong>{loading ? "—" : activeIncidentCount}</strong></div></article>
        <article className="card"><span><ShieldCheck size={15} /></span><div><small>Incidents linked to services</small><strong>{loading ? "—" : linkedIncidentCount}</strong></div></article>
      </div>
      <article className="card service-catalog">
        <div className="card-heading">
          <div><p className="eyebrow">YOUR WORKSPACE</p><h2>Service catalog <span className="inline-count">{projects.length}</span></h2></div>
          <button className="primary" onClick={() => showForm ? closeForm() : openForm()}>{showForm ? <><X size={15} /> Cancel</> : <><Plus size={15} /> Add service</>}</button>
        </div>
        {error && <div className="error">{error}</div>}
        {showForm && (
          <form className="catalog-form" onSubmit={saveProject}>
            <label>Service name<input required minLength={2} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="Payments API" /></label>
            <label>Description<textarea maxLength={1000} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What this service owns and operates" /></label>
            <button className="primary" type="submit" disabled={saving}>{saving ? "Saving..." : editing ? "Save changes" : "Create service"}</button>
          </form>
        )}
        {!loading && projects.length > 0 && <div className="service-search"><Search size={14} /><input value={serviceSearch} onChange={(event) => setServiceSearch(event.target.value)} placeholder="Find a service..." aria-label="Search services" /></div>}
        {loading ? <div className="empty">Loading service catalog...</div> : filteredProjects.length === 0 ? <div className="empty">{projects.length ? "No services match your search." : "No services configured. Add one to organize incidents by service."}</div> : (
          <div className="service-catalog-grid">
            {filteredProjects.map((project) => {
              const linkedIncidents = incidents.filter((incident) =>
                incident.project_id === project.id ||
                (!incident.project_id && incident.service_name.toLowerCase() === project.name.toLowerCase()),
              );
              const active = linkedIncidents.filter((incident) => !["Resolved", "Closed"].includes(incident.status)).length;
              return <article className="service-card" key={project.id}>
                <div className="service-card-top"><span className="service-mark">{project.name.slice(0, 1).toUpperCase()}</span><div className="catalog-actions"><button className="secondary-button" onClick={() => openForm(project)}>Edit</button><button className="icon-button danger-button" aria-label={`Remove ${project.name}`} onClick={() => removeProject(project)}><Trash2 size={15} /></button></div></div>
                <h3>{project.name}</h3>
                <p>{project.description || "No description added yet."}</p>
                <div className="service-card-metrics"><span><strong>{linkedIncidents.length}</strong> incidents</span><span><strong>{active}</strong> active</span></div>
                <Link to="/incidents">View incident queue <ChevronRight size={13} /></Link>
              </article>;
            })}
          </div>
        )}
      </article>
    </SimplePage>
  );
}

function Integrations() {
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [activePanel, setActivePanel] = useState<"event" | "logs" | "api" | null>(null);
  const [selectedIncident, setSelectedIncident] = useState("");
  const [logContent, setLogContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ text: string; incidentId?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const apiEndpoint = api.getUri({ url: "/integrations/events" });
  const curlExample = `curl -X POST "${apiEndpoint}" -H "Authorization: Bearer $INCIDENTIQ_TOKEN" -H "Content-Type: application/json" -d '{"title":"Checkout latency elevated","service":"Checkout API","severity":"SEV-2","environment":"production"}'`;

  async function loadIntegrationData() {
    setLoading(true);
    const [healthResult, incidentResult] = await Promise.allSettled([
      api.get("/health"),
      api.get("/incidents?page_size=100"),
    ]);
    setApiOnline(healthResult.status === "fulfilled");
    if (incidentResult.status === "fulfilled") {
      setIncidents(incidentResult.value.data.items || []);
      setError("");
    } else {
      setError(incidentResult.reason?.response?.data?.detail || "Unable to load incidents for log upload.");
    }
    setLoading(false);
  }
  useEffect(() => { loadIntegrationData(); }, []);

  async function sendEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice(null);
    const formData = new FormData(event.currentTarget);
    const payload = {
      title: String(formData.get("title") || ""),
      service: String(formData.get("service") || "Unknown"),
      severity: String(formData.get("severity") || "SEV-3"),
      environment: String(formData.get("environment") || "production"),
      description: String(formData.get("description") || ""),
      error_message: String(formData.get("error_message") || ""),
    };
    try {
      const { data } = await api.post("/integrations/events", payload);
      setNotice({ text: "Event accepted and incident created.", incidentId: data.id });
      setActivePanel(null);
      await loadIntegrationData();
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Event could not be delivered.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadLogs(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedIncident || !logContent.trim()) return;
    setSaving(true);
    setError("");
    setNotice(null);
    try {
      await api.post(`/incidents/${selectedIncident}/logs`, { content: logContent.trim(), source: "integrations-console" });
      setNotice({ text: "Logs were appended to the incident.", incidentId: selectedIncident });
      setLogContent("");
      setActivePanel(null);
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Logs could not be uploaded.");
    } finally {
      setSaving(false);
    }
  }

  async function copyExample() {
    try {
      await navigator.clipboard.writeText(curlExample);
      setCopied(true);
    } catch {
      setError("Clipboard access is unavailable. Select and copy the example manually.");
    }
  }

  return (
    <SimplePage title="Integrations" eyebrow="Connect your incident workflow">
      <div className="integration-intro">
        <p>Use the supported API and log intake now. External provider connectors are clearly marked until they are configured.</p>
        <span className={`integration-health ${apiOnline ? "online" : apiOnline === false ? "offline" : ""}`}><i /> {loading ? "Checking API..." : apiOnline ? "Incident API online" : "Incident API unavailable"}</span>
      </div>
      {error && <div className="error">{error}</div>}
      {notice && <div className="integration-notice"><ShieldCheck size={15} /><span>{notice.text}</span>{notice.incidentId && <Link to={`/incidents/${notice.incidentId}`}>Open incident <ChevronRight size={13} /></Link>}</div>}
      <div className="integration-capabilities">
        <article className="card integration-capability">
          <div className="integration-capability-head"><span className="integration-icon"><Database size={17} /></span><span className={`integration-state ${apiOnline ? "ready" : ""}`}>{apiOnline ? "Ready" : "API required"}</span></div>
          <p className="eyebrow">EVENT INGESTION</p><h2>REST API & incoming webhooks</h2><p>Send monitoring events to create incidents in this workspace. Requests require a bearer token.</p>
          <div className="integration-endpoint"><small>POST</small><code>/api/v1/integrations/events</code></div>
          <div className="integration-actions"><button className="secondary-button" onClick={() => setActivePanel(activePanel === "api" ? null : "api")}>API example</button><button className="primary" onClick={() => setActivePanel(activePanel === "event" ? null : "event")}><Plus size={14} /> Send test event</button></div>
        </article>
        <article className="card integration-capability">
          <div className="integration-capability-head"><span className="integration-icon logs"><Activity size={17} /></span><span className="integration-state ready">Ready</span></div>
          <p className="eyebrow">INCIDENT EVIDENCE</p><h2>Log uploads</h2><p>Append diagnostic output to an existing incident and keep the evidence with its timeline.</p>
          <div className="integration-endpoint"><small>POST</small><code>/api/v1/incidents/&#123;id&#125;/logs</code></div>
          <div className="integration-actions"><button className="primary" onClick={() => setActivePanel(activePanel === "logs" ? null : "logs")}><Plus size={14} /> Upload logs</button></div>
        </article>
      </div>
      {activePanel === "api" && <article className="card integration-panel"><div className="card-heading"><div><p className="eyebrow">COPYABLE EXAMPLE</p><h2>Send an event from your monitor</h2></div><button className="secondary-button" onClick={copyExample}><Copy size={13} /> {copied ? "Copied" : "Copy cURL"}</button></div><p>Set <code>INCIDENTIQ_TOKEN</code> to a valid workspace access token. The example uses a placeholder and does not include credentials.</p><pre>{curlExample}</pre></article>}
      {activePanel === "event" && <form className="card integration-form" onSubmit={sendEvent}>
        <div className="card-heading"><div><p className="eyebrow">MANUAL EVENT TEST</p><h2>Create an incident from an event</h2></div><button type="button" className="icon-button" aria-label="Close event form" onClick={() => setActivePanel(null)}><X size={15} /></button></div>
        <p className="integration-warning"><AlertCircle size={14} /> Submitting creates a real incident in this workspace.</p>
        <label>Event title<input name="title" required minLength={3} placeholder="Checkout latency elevated" /></label>
        <div className="form-grid"><label>Service<input name="service" defaultValue="Monitoring integration" /></label><label>Severity<select name="severity" defaultValue="SEV-3"><option>SEV-1</option><option>SEV-2</option><option>SEV-3</option><option>SEV-4</option></select></label><label>Environment<select name="environment" defaultValue="production"><option>production</option><option>staging</option><option>development</option></select></label></div>
        <label>Description<textarea name="description" rows={2} placeholder="What triggered this event?" /></label>
        <label>Error message<input name="error_message" placeholder="Optional error or metric detail" /></label>
        <button className="primary" type="submit" disabled={saving}>{saving ? "Sending event..." : "Create incident from event"}</button>
      </form>}
      {activePanel === "logs" && <form className="card integration-form" onSubmit={uploadLogs}>
        <div className="card-heading"><div><p className="eyebrow">INCIDENT EVIDENCE</p><h2>Upload diagnostic logs</h2></div><button type="button" className="icon-button" aria-label="Close log upload form" onClick={() => setActivePanel(null)}><X size={15} /></button></div>
        <label>Incident<select required value={selectedIncident} onChange={(event) => setSelectedIncident(event.target.value)}><option value="">Choose an incident</option>{incidents.map((incident) => <option value={incident.id} key={incident.id}>{incident.title} · {incident.service_name}</option>)}</select></label>
        <label>Log content<textarea required minLength={1} maxLength={2000000} rows={8} value={logContent} onChange={(event) => setLogContent(event.target.value)} placeholder="Paste diagnostic output here" /></label>
        <button className="primary" type="submit" disabled={saving || !selectedIncident || !logContent.trim()}>{saving ? "Uploading..." : "Append logs to incident"}</button>
      </form>}
      <section className="integration-roadmap">
        <div><p className="eyebrow">PROVIDER CONNECTORS</p><h2>Third-party integrations</h2><p>These connectors are not active yet; no credentials or connections are implied.</p></div>
        <div className="integration-provider-list">{["Sentry", "Datadog", "Prometheus", "Grafana", "GitHub Actions"].map((provider) => <div key={provider}><span>{provider.slice(0, 1)}</span><strong>{provider}</strong><small>Coming soon</small></div>)}</div>
      </section>
    </SimplePage>
  );
}

function Team() {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("Engineer");
  const [memberSearch, setMemberSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [credential, setCredential] = useState<{ member: TeamMember; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function loadMembers() {
    setLoading(true);
    try {
      const { data } = await api.get("/team");
      setMembers(data);
      setError("");
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Unable to load team members.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { loadMembers(); }, []);

  async function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setCredential(null);
    try {
      const { data } = await api.post("/team", { name: name.trim(), email: email.trim(), role });
      setCredential({ member: data, password: data.temporary_password });
      setName("");
      setEmail("");
      setRole("Engineer");
      setShowForm(false);
      await loadMembers();
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Unable to add this team member.");
    } finally {
      setSaving(false);
    }
  }
  async function copyPassword() {
    if (!credential) return;
    try {
      await navigator.clipboard.writeText(credential.password);
      setCopied(true);
    } catch {
      setError("Clipboard access is unavailable. Select and copy the temporary password manually.");
    }
  }

  const filteredMembers = members.filter((member) => {
    const matchesSearch = `${member.name} ${member.email}`.toLowerCase().includes(memberSearch.toLowerCase());
    return matchesSearch && (!roleFilter || member.role === roleFilter);
  });
  const activeMembers = members.filter((member) => member.is_active).length;
  const adminMembers = members.filter((member) => member.role.toLowerCase().includes("admin")).length;

  return (
    <SimplePage title="Team" eyebrow="Organization access">
      <div className="team-summary">
        <article className="card"><span><Users size={15} /></span><div><small>Members</small><strong>{loading ? "—" : members.length}</strong></div></article>
        <article className="card"><span><ShieldCheck size={15} /></span><div><small>Active</small><strong>{loading ? "—" : activeMembers}</strong></div></article>
        <article className="card"><span><Settings size={15} /></span><div><small>Administrators</small><strong>{loading ? "—" : adminMembers}</strong></div></article>
      </div>
      <article className="card">
        <div className="card-heading">
          <div><p className="eyebrow">WORKSPACE MEMBERS</p><h2>Team members <span className="inline-count">{members.length}</span></h2></div>
          <button className="primary" onClick={() => { setShowForm(!showForm); setError(""); setCredential(null); }}>{showForm ? <><X size={15} /> Cancel</> : <><Plus size={15} /> Add member</>}</button>
        </div>
        <p className="team-note">New accounts receive a generated temporary password. Share it securely; no email is sent.</p>
        {error && <div className="error">{error}</div>}
        {credential && (
          <div className="credential-panel">
            <div><strong>Account created for {credential.member.name}</strong><small>Copy this password now. It will not be shown again.</small></div>
            <div className="credential-copy"><input aria-label="Temporary password" readOnly value={credential.password} onFocus={(event) => event.currentTarget.select()} /><button className="secondary-button" onClick={copyPassword}><Copy size={14} /> {copied ? "Copied" : "Copy"}</button></div>
          </div>
        )}
        {showForm && (
          <form className="team-form" onSubmit={addMember}>
            <label>Full name<input required minLength={2} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="Jordan Lee" /></label>
            <label>Work email<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="jordan@company.com" /></label>
            <label>Role<select value={role} onChange={(event) => setRole(event.target.value)}><option value="Engineer">Engineer</option><option value="Organization Admin">Organization Admin</option></select></label>
            <button className="primary" type="submit" disabled={saving}>{saving ? "Creating account..." : "Create account"}</button>
          </form>
        )}
        {!loading && members.length > 0 && <div className="team-filters"><div><Search size={14} /><input value={memberSearch} onChange={(event) => setMemberSearch(event.target.value)} placeholder="Search name or email..." aria-label="Search team members" /></div><select aria-label="Filter by team role" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}><option value="">All roles</option><option>Engineer</option><option>Organization Admin</option></select></div>}
        {loading ? <div className="empty">Loading team...</div> : members.length === 0 ? <div className="empty">No team members found.</div> : filteredMembers.length === 0 ? <div className="empty">No team members match these filters.</div> : (
          <div className="member-list">
            {filteredMembers.map((member) => (
              <div className="member-row" key={member.id}>
                <div className="avatar">{member.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}</div>
                <div className="member-copy"><strong>{member.name}</strong><small>{member.email}</small></div>
                <span className={`status ${member.is_active ? "resolved" : ""}`}>{member.role}</span>
                <small className="member-date">{new Date(member.created_at).toLocaleDateString()}</small>
              </div>
            ))}
          </div>
        )}
      </article>
    </SimplePage>
  );
}

function Logout() {
  const navigate = useNavigate();
  useEffect(() => {
    let active = true;
    async function signOut() {
      try {
        await api.post("/auth/logout");
      } catch {
        sessionStorage.setItem(
          "incidentiq_logout_warning",
          "Server-side sign-out could not be confirmed. Local credentials were cleared.",
        );
      } finally {
        localStorage.removeItem("incidentiq_token");
        sessionStorage.removeItem("incidentiq_session_expired");
        if (active) navigate("/login", { replace: true });
      }
    }
    void signOut();
    return () => { active = false; };
  }, [navigate]);
  return <div className="empty">Signing out...</div>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/logout" element={<Logout />} />
      <Route path="/" element={<Dashboard />} />
      <Route path="/incidents" element={<IncidentList />} />
      <Route path="/incidents/new" element={<NewIncident />} />
      <Route path="/incidents/:id" element={<IncidentDetail />} />
      <Route path="/copilot" element={<Copilot />} />
      <Route path="/memory" element={<MemoryExplorer />} />
      <Route path="/analytics" element={<Analytics />} />
      <Route path="/projects" element={<Projects />} />
      <Route path="/integrations" element={<Integrations />} />
      <Route path="/team" element={<Team />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
