'use client';

/* Admin panel shell: auth, navigation and view switching.
   Each view lives in ./_components/. */

import { useState, useEffect, useCallback } from 'react';
import { logoutAdmin, type LogoutResult } from '@/lib/logout';
import { AutomationView } from './_components/AutomationView';
import { BlogView } from './_components/BlogView';
import { DashboardView } from './_components/DashboardView';
import { DatabaseView } from './_components/DatabaseView';
import { JobsView } from './_components/JobsView';
import { LoginScreen } from './_components/LoginScreen';
import { AnalyticsView, PlaceholderView, ReportsView, RoadmapsView, SecurityView, SettingsView, UsersView } from './_components/MiscViews';
import { PendingJobsView } from './_components/PendingJobsView';
import { ToolsView } from './_components/ToolsView';
import type { BlogSummary, Job, Tool, View } from './_components/shared';

/* ═══════════════════════════════════════════════════════════════
   MAIN PAGE — left sidebar + content area
   ═══════════════════════════════════════════════════════════════ */

const NAV_GROUPS = [
  { section: 'OVERVIEW', tabs: [
    { id: 'dashboard', label: 'Dashboard',
      icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg> },
    { id: 'analytics',  label: 'Analytics',
      icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg> },
  ]},
  { section: 'CONTENT', tabs: [
    { id: 'jobs',     label: 'Jobs',         badge: 0,
      icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2"/></svg> },
    { id: 'pending',  label: 'Pending Jobs', badge: 0,
      icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> },
    { id: 'automation', label: 'Automation', badge: 0,
      icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="3" width="6" height="6" rx="1"/><rect x="16" y="3" width="6" height="6" rx="1"/><rect x="9" y="14" width="6" height="6" rx="1"/><path d="M5 9v3a2 2 0 002 2h10a2 2 0 002-2V9"/><line x1="12" y1="14" x2="12" y2="12"/></svg> },
    { id: 'tools',    label: 'AI Tools',     badge: 0,
      icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg> },
    { id: 'roadmaps', label: 'Roadmaps',  badge: 0,
      icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 17l6-6 4 4 8-8"/></svg> },
    { id: 'blog',     label: 'Blog',      badge: 0,
      icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/></svg> },
  ]},
  { section: 'USERS', tabs: [
    { id: 'users',   label: 'Users',   badge: 0,
      icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg> },
    { id: 'reports', label: 'Reports',
      icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg> },
  ]},
  { section: 'SYSTEM', tabs: [
    { id: 'database', label: 'Database',  badge: 0,
      icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg> },
    { id: 'settings', label: 'Settings', badge: 0,
      icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg> },
    { id: 'security', label: 'Security', badge: 0,
      icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg> },
  ]},
] as const;

export default function AdminPage() {
  // null = still checking for an existing session cookie
  const [authed,   setAuthed]   = useState<boolean | null>(null);
  const expireSession = useCallback(() => setAuthed(false), []);
  const [outcome, setOutcome] = useState<LogoutResult | 'pending' | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/admin/verify', { signal: controller.signal })
      .then(res => { if (!controller.signal.aborted) setAuthed(res.ok); })
      .catch(() => { if (!controller.signal.aborted) setAuthed(false); });
    return () => controller.abort();
  }, []);

  /**
   * Exchanges the key for an httpOnly session cookie. The key itself is not
   * kept anywhere in the page. Returns an error message, or null on success.
   */
  async function handleAuth(k: string): Promise<string | null> {
    try {
      const res = await fetch('/api/admin/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: k }),
      });
      if (res.status === 401) return 'Invalid admin key.';
      if (res.status === 429) return 'Too many attempts. Wait a minute and try again.';
      if (res.status === 503) return 'Session verification is unavailable. Please try again.';
      if (!res.ok)            return 'Server error — check ADMIN_SECRET is configured.';
    } catch {
      return 'Cannot reach the server.';
    }
    setOutcome(null);
    setAuthed(true);
    return null;
  }

  async function logout() {
    // Unmount the entire panel (including pending requests' state) immediately.
    setAuthed(false);
    setOutcome('pending');
    setOutcome(await logoutAdmin());
  }

  if (authed === null || outcome === 'pending') {
    return <div className="min-h-screen pt-32 text-center text-white" role="status" aria-busy="true">
      {outcome === 'pending' ? 'Signing out of all sessions…' : 'Checking session…'}
    </div>;
  }
  if (!authed) return (
    <LoginScreen onAuth={handleAuth}>
      {outcome && (
        <div className="mb-5 text-sm text-white/80" role={outcome === 'revoked' ? 'status' : 'alert'}>
          {outcome === 'revoked' && 'Signed out of all admin sessions.'}
          {outcome === 'local' && 'Signed out in this browser. Other sessions may still be active. Sign in again and log out to retry ending all sessions.'}
          {outcome === 'unconfirmed' && <>
            Logout was not confirmed. This browser and other sessions may still be signed in.
            <button className="block mt-2 text-lime underline" onClick={logout}>Retry logout</button>
          </>}
        </div>
      )}
    </LoginScreen>
  );
  return <AdminPanel logout={logout} onExpired={expireSession} />;
}

function AdminPanel({ logout, onExpired }: { logout: () => void; onExpired: () => void }) {
  const [view,     setView]     = useState<View>('dashboard');
  const [pendingCount, setPendingCount] = useState(0);
  useEffect(() => {
    if (view !== 'dashboard') return;
    const controller = new AbortController();
    fetch('/api/admin/jobs/pending?count=1', { signal: controller.signal })
      .then(async res => {
        if (res.status === 401) { onExpired(); return; }
        if (!res.ok) return;
        const data = await res.json();
        if (!controller.signal.aborted && Number.isSafeInteger(data.total)) setPendingCount(data.total);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [view, onExpired]);

  const titles: Record<View, string> = {
    dashboard:'Dashboard', analytics:'Analytics', jobs:'Jobs',
    pending:'Pending Jobs', automation:'Job Automation',
    tools:'AI Tools', roadmaps:'Roadmaps', blog:'Blog', users:'Users',
    reports:'Reports', notifications:'Notifications', settings:'Settings',
    security:'Security', database:'Database',
  };
  const subtitles: Partial<Record<View, string>> = {
    dashboard:  'Overview of your platform activity.',
    jobs:       'Manage job listings and internships.',
    pending:    'Review auto-fetched jobs before they go live.',
    automation: 'Manually search for jobs or configure the auto-fetch schedule.',
    tools:      'Manage the AI tools directory.',
    blog:       'Write and publish blog posts.',
    database:   'Monitor your Supabase connection and configuration.',
  };

  function renderView() {
    if (view === 'dashboard') return <DashboardView pendingCount={pendingCount} onGoToPending={() => setView('pending')} />;
    if (view === 'jobs' || view === 'tools' || view === 'blog') {
      return <ContentList key={view} view={view} onExpired={onExpired} />;
    }
    if (view === 'pending')    return <PendingJobsView onBadgeUpdate={setPendingCount} />;
    if (view === 'automation') return <AutomationView />;
    if (view === 'database')  return <DatabaseView />;
    if (view === 'analytics') return <AnalyticsView />;
    if (view === 'roadmaps')  return <RoadmapsView />;
    if (view === 'users')     return <UsersView />;
    if (view === 'reports')   return <ReportsView />;
    if (view === 'settings')  return <SettingsView />;
    if (view === 'security')  return <SecurityView />;
    return <PlaceholderView title={titles[view]} />;
  }

  return (
    <div style={{ display:'flex', minHeight:'100vh', background:'#080808', fontFamily:'var(--font-outfit)' }}>

      {/* ══════════════════════════════════════════════════════
          FLOATING SIDEBAR — gap from edges, rounded card
          ══════════════════════════════════════════════════════ */}
      <aside style={{
        width: 256, flexShrink: 0,
        padding: '16px 0 16px 16px',
        position: 'fixed', top: 0, left: 0, height: '100vh',
        display: 'flex', flexDirection: 'column',
        overflowY: 'auto',
        zIndex: 50,
      }} className="hide-scrollbar">

        {/* The floating card itself */}
        <div style={{
          flex: 1, display: 'flex', flexDirection: 'column',
          background: '#0E0E0E',
          border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 16,
          boxShadow: '0 4px 32px rgba(0,0,0,0.5)',
          overflow: 'hidden',
        }}>

          {/* ── Brand ─────────────────────────────────────── */}
          <div style={{
            padding: '20px 18px 16px',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
          }}>
            <p className="font-poppins font-bold text-lime" style={{ fontSize: 16, marginBottom: 8 }}>
              techwithshailu
            </p>
            <span style={{
              background: 'rgba(168,230,61,0.1)',
              border: '1px solid rgba(168,230,61,0.25)',
              color: '#A8E63D', fontSize: 10,
              padding: '3px 10px', borderRadius: 20,
              fontWeight: 700, letterSpacing: '0.07em',
            }}>
              ADMIN PANEL
            </span>
          </div>

          {/* ── Nav ───────────────────────────────────────── */}
          <nav style={{ flex: 1, padding: '10px 0', overflowY: 'auto' }} className="hide-scrollbar">
            {NAV_GROUPS.map(group => (
              <div key={group.section} style={{ marginBottom: 2 }}>

                <p style={{
                  fontSize: 10, fontWeight: 700, letterSpacing: '0.1em',
                  textTransform: 'uppercase', padding: '10px 18px 4px',
                  color: 'rgba(255,255,255,0.22)',
                }}>
                  {group.section}
                </p>

                {(group.tabs as ReadonlyArray<{id:string;label:string;badge?:number;icon:React.ReactNode}>).map(tab => {
                  const active = view === tab.id;
                  return (
                    <button key={tab.id} onClick={() => setView(tab.id as View)}
                      style={{
                        width: '100%', display: 'flex', alignItems: 'center',
                        justifyContent: 'space-between', gap: 8,
                        padding: '9px 18px', border: 'none', cursor: 'pointer',
                        background: active ? 'rgba(168,230,61,0.09)' : 'transparent',
                        borderLeft: `3px solid ${active ? '#A8E63D' : 'transparent'}`,
                        transition: 'all 0.15s', textAlign: 'left',
                        fontFamily: 'var(--font-outfit)',
                      }}
                      onMouseEnter={e => {
                        if (!active) (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.04)';
                      }}
                      onMouseLeave={e => {
                        if (!active) (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
                      }}>

                      <span style={{
                        display: 'flex', alignItems: 'center', gap: 10,
                        color: active ? '#A8E63D' : 'rgba(255,255,255,0.55)',
                        fontSize: 13, fontWeight: active ? 600 : 400,
                        transition: 'color 0.15s',
                      }}>
                        <span style={{ opacity: active ? 1 : 0.6, lineHeight: 0, flexShrink: 0 }}>
                          {tab.icon}
                        </span>
                        {tab.label}
                      </span>

                      {((tab.id === 'pending' ? pendingCount : tab.badge) ?? 0) > 0 && (
                        <span style={{
                          background: tab.id === 'pending' ? 'rgba(251,146,60,0.15)' : 'rgba(248,113,113,0.15)',
                          color: tab.id === 'pending' ? '#fb923c' : '#f87171',
                          border: `1px solid ${tab.id === 'pending' ? 'rgba(251,146,60,0.3)' : 'rgba(248,113,113,0.3)'}`,
                          fontSize: 10, fontWeight: 700,
                          borderRadius: 20, padding: '1px 7px', flexShrink: 0,
                        }}>
                          {tab.id === 'pending' ? pendingCount : tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* ── Logout ────────────────────────────────────── */}
          <div style={{ padding: '10px 12px 12px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
            <button
              onClick={logout}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 8,
                padding: '9px 12px', borderRadius: 10,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.08)',
                color: 'rgba(255,255,255,0.4)', fontSize: 13,
                cursor: 'pointer', transition: 'all 0.15s',
                fontFamily: 'var(--font-outfit)',
              }}
              onMouseEnter={e => {
                const b = e.currentTarget as HTMLButtonElement;
                b.style.color = '#A8E63D';
                b.style.borderColor = 'rgba(168,230,61,0.3)';
                b.style.background = 'rgba(168,230,61,0.06)';
              }}
              onMouseLeave={e => {
                const b = e.currentTarget as HTMLButtonElement;
                b.style.color = 'rgba(255,255,255,0.4)';
                b.style.borderColor = 'rgba(255,255,255,0.08)';
                b.style.background = 'rgba(255,255,255,0.03)';
              }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/>
                <polyline points="16 17 21 12 16 7"/>
                <line x1="21" y1="12" x2="9" y2="12"/>
              </svg>
              Logout
            </button>
          </div>

        </div>
      </aside>

      {/* ════════════════════════════════════════════════════════
          MAIN COLUMN
          ════════════════════════════════════════════════════════ */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, padding: '16px 16px 16px 8px', marginLeft: 256 }}>

        {/* Sticky top bar — page title + actions */}
        <header style={{
          position: 'sticky', top: 16, zIndex: 10,
          background: 'rgba(17,17,17,0.95)', backdropFilter: 'blur(12px)',
          border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 14,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '0 22px', height: 58,
          marginBottom: 20,
          boxShadow: '0 2px 16px rgba(0,0,0,0.3)',
        }}>
          <div>
            <h1 className="font-poppins font-bold text-white" style={{ fontSize: 18 }}>
              {titles[view]}
            </h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {/* Avatar */}
            <div style={{
              width: 34, height: 34, borderRadius: '50%',
              background: 'rgba(168,230,61,0.1)', border: '2px solid rgba(168,230,61,0.3)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#A8E63D', fontSize: 11, fontWeight: 800, fontFamily: 'var(--font-poppins)',
            }}>
              AS
            </div>
          </div>
        </header>

        {/* Page content */}
        <main style={{ flex: 1, overflowY: 'auto', paddingBottom: 24 }} className="hide-scrollbar">
          {/* Page subtitle */}
          {subtitles[view] && (
            <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13, marginBottom: 24 }}>
              {subtitles[view]}
            </p>
          )}
          {renderView()}
        </main>
      </div>
    </div>
  );
}

// Keyed by tab so navigation cancels stale reads and releases the previous list.
function ContentList({ view, onExpired }: { view: 'jobs' | 'tools' | 'blog'; onExpired: () => void }) {
  const [offsets, setOffsets] = useState([0]);
  const [reload, setReload] = useState(0);
  const [page, setPage] = useState<{ rows: unknown[]; total: number; published?: number; offset: number }>({
    rows: [], total: 0, offset: 0,
  });
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const offset = offsets[offsets.length - 1];

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setFailed(false);
      try {
        const route = view === 'blog' ? 'blogs' : view;
        const res = await fetch('/api/admin/' + route + '?offset=' + offset, { signal: controller.signal });
        if (res.status === 401) { onExpired(); return; }
        if (!res.ok) throw new Error('List unavailable');
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (!Array.isArray(data.rows) || !Number.isSafeInteger(data.total)) throw new Error('Invalid page');
        if (!data.rows.length && offset > 0) {
          setOffsets(previous => previous.slice(0, -1));
          return;
        }
        setPage({ ...data, offset });
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [view, offset, reload, onExpired]);

  const refresh = () => setReload(n => n + 1);
  const end = page.offset + page.rows.length;
  const props = { loading, onRefresh: refresh, total: page.total };
  return (
    <>
      {failed && <p role="alert" className="mb-4 text-red-300">
        Could not load the requested records. <button onClick={refresh} className="underline">Retry</button>
      </p>}
      {(offset > 0 || end < page.total) && (
        <nav aria-label="Records" className="mb-4 flex gap-4 text-sm text-white/80">
          <button className="text-lime disabled:opacity-40" disabled={loading || !offset}
            onClick={() => setOffsets(list => list.slice(0, -1))}>Previous</button>
          <span>{page.offset + 1}–{end} of {page.total}</span>
          <button className="text-lime disabled:opacity-40" disabled={loading || failed || end >= page.total}
            onClick={() => setOffsets(list => [...list, end])}>Next</button>
        </nav>
      )}
      {view === 'jobs' && <JobsView jobs={page.rows as Job[]} {...props} />}
      {view === 'tools' && <ToolsView tools={page.rows as Tool[]} {...props} />}
      {view === 'blog' && <BlogView blogs={page.rows as BlogSummary[]} published={page.published ?? 0} {...props} />}
    </>
  );
}
