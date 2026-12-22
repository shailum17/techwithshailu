'use client';

/* Smaller views: analytics, roadmaps, users, reports, settings, security, placeholder. */

import { useState, useEffect } from 'react';

export function AnalyticsView() {
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:20 }}>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:14 }}>
        {[
          { label:'Page Views', value:'—', sub:'Connect analytics to track', color:'#A8E63D' },
          { label:'Unique Visitors', value:'—', sub:'Connect analytics to track', color:'#60A5FA' },
          { label:'Avg. Session', value:'—', sub:'Connect analytics to track', color:'#FBBF24' },
        ].map(s => (
          <div key={s.label} style={{ background:'#0E0E0E', border:'1px solid rgba(255,255,255,0.08)',
                                       borderRadius:16, padding:'22px 24px' }}>
            <p style={{ color:'rgba(255,255,255,0.35)', fontSize:11, fontWeight:600,
                         textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:8 }}>{s.label}</p>
            <p className="font-poppins font-bold text-white" style={{ fontSize:28, lineHeight:1, marginBottom:6 }}>{s.value}</p>
            <p style={{ color:'rgba(255,255,255,0.3)', fontSize:12 }}>{s.sub}</p>
          </div>
        ))}
      </div>
      <div style={{ background:'#0E0E0E', border:'1px solid rgba(255,255,255,0.08)', borderRadius:16, padding:24 }}>
        <p className="font-poppins font-bold text-white" style={{ fontSize:15, marginBottom:8 }}>Analytics Integration</p>
        <p style={{ color:'rgba(255,255,255,0.4)', fontSize:13, lineHeight:1.7 }}>
          Connect a provider like <span style={{ color:'#A8E63D' }}>Vercel Analytics</span>, <span style={{ color:'#60A5FA' }}>Plausible</span>, or <span style={{ color:'#FBBF24' }}>Google Analytics</span> to see real visitor data here.
        </p>
        <div style={{ marginTop:16, display:'flex', gap:10, flexWrap:'wrap' }}>
          {['Vercel Analytics','Plausible','Google Analytics','Umami'].map(p => (
            <span key={p} style={{ background:'rgba(255,255,255,0.05)', border:'1px solid rgba(255,255,255,0.1)',
                                    color:'rgba(255,255,255,0.5)', borderRadius:8, padding:'6px 14px', fontSize:12 }}>
              {p}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function RoadmapsView() {
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:20 }}>
      <div style={{ background:'#0E0E0E', border:'1px solid rgba(255,255,255,0.08)', borderRadius:16, padding:24 }}>
        <p className="font-poppins font-bold text-white" style={{ fontSize:15, marginBottom:4 }}>Roadmaps</p>
        <p style={{ color:'rgba(255,255,255,0.4)', fontSize:13, marginBottom:20 }}>
          Roadmap content is managed via code in <code style={{ color:'#A8E63D', background:'rgba(168,230,61,0.08)', padding:'1px 6px', borderRadius:4 }}>app/resources/roadmaps</code>. Edit the data files there to update roadmap content.
        </p>
        <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:12 }}>
          {['Frontend', 'DSA', 'Backend', 'System Design', 'AI / ML', 'DevOps'].map(r => (
            <div key={r} style={{ background:'rgba(255,255,255,0.03)', border:'1px solid rgba(255,255,255,0.08)',
                                   borderRadius:12, padding:'16px 18px',
                                   display:'flex', alignItems:'center', gap:10 }}>
              <span style={{ fontSize:18 }}>🗺️</span>
              <p style={{ color:'rgba(255,255,255,0.7)', fontSize:13, fontWeight:600 }}>{r}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function UsersView() {
  const [count, setCount] = useState<number|null>(null);
  useEffect(() => {
    fetch('/api/users').then(r => r.ok ? r.json() : null)
      .then(d => setCount(Number.isSafeInteger(d?.count) ? d.count : null)).catch(() => {});
  }, []);
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:20 }}>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:14 }}>
        {[
          { label:'Subscribers', value: count !== null ? String(count) : '—', color:'#A8E63D' },
          { label:'Active Today', value:'—', color:'#22D3EE' },
          { label:'New This Week', value:'—', color:'#FBBF24' },
        ].map(s => (
          <div key={s.label} style={{ background:'#0E0E0E', border:'1px solid rgba(255,255,255,0.08)',
                                       borderRadius:16, padding:'22px 24px' }}>
            <p style={{ color:'rgba(255,255,255,0.35)', fontSize:11, fontWeight:600,
                         textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:8 }}>{s.label}</p>
            <p className="font-poppins font-bold text-white" style={{ fontSize:28, lineHeight:1 }}>{s.value}</p>
          </div>
        ))}
      </div>
      <div style={{ background:'#0E0E0E', border:'1px solid rgba(255,255,255,0.08)', borderRadius:16, padding:24 }}>
        <p className="font-poppins font-bold text-white" style={{ fontSize:15, marginBottom:16 }}>User Management</p>
        <p style={{ color:'rgba(255,255,255,0.3)', fontSize:13 }}>
          This count includes newsletter subscribers. Subscriber details stay on the server.
        </p>
      </div>
    </div>
  );
}

export function ReportsView() {
  return (
    <section className="rounded-2xl p-6 bg-[#0E0E0E] border border-white/10">
      <h2 className="text-white font-semibold">Moderation reports</h2>
      <p className="mt-2 text-sm text-white/60">No reporting service is connected. Report counts are unavailable.</p>
    </section>
  );
}

export function SettingsView() {
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:20 }}>
      {[
        {
          title: 'Site Configuration',
          items: [
            { label:'Site Name', value:'techwithshailu', type:'text' },
            { label:'Site URL', value:'https://techwithshailu.in', type:'text' },
            { label:'Contact Email', value:'admin@techwithshailu.in', type:'email' },
          ],
        },
        {
          title: 'SEO & Meta',
          items: [
            { label:'Meta Title', value:'techwithshailu — CS Jobs & Resources', type:'text' },
            { label:'Meta Description', value:'Curated tech jobs, AI tools, and resources for CS students in India.', type:'text' },
          ],
        },
      ].map(section => (
        <div key={section.title} style={{ background:'#0E0E0E', border:'1px solid rgba(255,255,255,0.08)',
                                           borderRadius:16, padding:24 }}>
          <p className="font-poppins font-bold text-white" style={{ fontSize:15, marginBottom:18 }}>{section.title}</p>
          <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
            {section.items.map(item => (
              <div key={item.label}>
                <p style={{ color:'rgba(255,255,255,0.35)', fontSize:11, fontWeight:600,
                             textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:6 }}>{item.label}</p>
                <input type={item.type} defaultValue={item.value} readOnly
                  style={{ width:'100%', background:'rgba(255,255,255,0.04)',
                            border:'1px solid rgba(255,255,255,0.08)', borderRadius:10,
                            padding:'9px 13px', color:'rgba(255,255,255,0.55)', fontSize:13,
                            outline:'none', fontFamily:'var(--font-outfit)', cursor:'not-allowed' }} />
              </div>
            ))}
          </div>
          <p style={{ color:'rgba(255,255,255,0.2)', fontSize:11, marginTop:14 }}>
            ⓘ Edit these values in your environment variables or codebase configuration.
          </p>
        </div>
      ))}
    </div>
  );
}

export function SecurityView() {
  const controls = [
    ['Admin authentication', 'Configured', 'A shared key or a signed session is required.'],
    ['Response headers', 'Configured', 'Review the headers served by the deployed site.'],
    ['Rate limiting', 'Configured', 'Monitor shared_rate_limit_fallback for database errors.'],
    ['Row level security', 'Unverified', 'Check the deployed policies and grants using the Supabase preflight checks.'],
    ['Two-factor authentication', 'Missing', 'The admin login uses a single factor.'],
  ];
  return (
    <section className="rounded-2xl p-6 bg-[#0E0E0E] border border-white/10">
      <h2 className="text-white font-semibold">Security configuration</h2>
      <p className="my-3 text-sm text-white/60">This checklist describes the code. Deployment checks are manual.</p>
      <dl className="divide-y divide-white/10">
        {controls.map(([name, status, note]) => (
          <div key={name} className="py-3">
            <dt className="flex justify-between text-sm text-white">
              {name}<span className={status === 'Configured' ? 'text-white/70' : 'text-amber-300'}>{status}</span>
            </dt>
            <dd className="text-xs mt-1 text-white/60">{note}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function PlaceholderView({ title }: { title: string }) {
  return (
    <div style={{ display:'flex',alignItems:'center',justifyContent:'center',minHeight:380 }}>
      <div style={{ textAlign:'center' }}>
        <div style={{ width:56,height:56,borderRadius:14,
                       background:'rgba(168,230,61,0.08)',
                       border:'1px solid rgba(168,230,61,0.2)',
                       display:'flex',alignItems:'center',justifyContent:'center',
                       margin:'0 auto 16px' }}>
          <span className="text-lime" style={{ fontSize:22 }}>⊞</span>
        </div>
        <p className="font-poppins font-bold text-white" style={{ fontSize:18 }}>{title}</p>
        <p style={{ color:'rgba(255,255,255,0.3)',fontSize:13,marginTop:6 }}>This section is coming soon.</p>
      </div>
    </div>
  );
}
