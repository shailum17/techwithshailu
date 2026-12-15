'use client';

import { useEffect, useOptimistic, useRef, useState, useTransition, type KeyboardEvent } from 'react';
import { BOOKMARKS_KEY, readIdSet, setIdInSet } from '@/lib/localIdSet';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import { safeHttpUrl } from '@/lib/validate';
import { useRouter } from 'next/navigation';
import { JOB_TYPES } from '@/lib/jobPipeline';
import { batchYearOptions, jobsHref, JOBS_PER_PAGE, SEARCH_LENGTH, type JobFilters } from '@/lib/jobFilters';
import styles from './JobGrid.module.css';

export interface Job {
  id: string;
  title: string;
  company: string;
  location: string;
  type: 'Job' | 'Internship' | 'Full-time';
  salary?: string;
  batch_year?: number;
  deadline?: string;
  tags?: string[];
  is_featured?: boolean;
  created_at?: string;
  apply_link?: string;
  source?: string;
  logo_url?: string;
}

const LOCATIONS   = ['Remote', 'Bengaluru', 'Hyderabad', 'Pune', 'Mumbai', 'Noida', 'Delhi'];
const DESKTOP_QUERY = '(min-width: 1024px)';
function toggle(values: string[], item: string) {
  return values.includes(item) ? values.filter(v => v !== item) : [...values, item];
}

/* ─── helpers ──────────────────────────────────────────────── */

const AVATAR_COLORS = [
  { bg: '#1a2e1a', border: 'rgba(168,230,61,0.35)',  text: '#A8E63D' },
  { bg: '#1a1a2e', border: 'rgba(155,127,232,0.35)', text: '#B49EF0' },
  { bg: '#2e1a1a', border: 'rgba(248,113,113,0.35)', text: '#f87171' },
  { bg: '#1a2a2e', border: 'rgba(96,165,250,0.35)',  text: '#60a5fa' },
  { bg: '#2e2a1a', border: 'rgba(251,191,36,0.35)',  text: '#fbbf24' },
  { bg: '#1a2e2a', border: 'rgba(52,211,153,0.35)',  text: '#34d399' },
  { bg: '#2e1a2a', border: 'rgba(244,114,182,0.35)', text: '#f472b6' },
  { bg: '#252525', border: 'rgba(251,146,60,0.35)',  text: '#fb923c' },
];

function avatarColor(company: string) {
  let hash = 0;
  for (let i = 0; i < company.length; i++) hash = company.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function formatPostedDate(ts?: string): string {
  if (!ts) return '';
  const date = new Date(ts);
  const diffDays = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7)  return `${diffDays}d ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

const DOMAIN_LABELS: Record<string, string> = {
  'linkedin.com': 'LinkedIn', 'naukri.com': 'Naukri',
  'internshala.com': 'Internshala', 'unstop.com': 'Unstop',
  'indeed.com': 'Indeed', 'glassdoor.com': 'Glassdoor',
  'wellfound.com': 'Wellfound', 'angel.co': 'AngelList',
  'cutshort.io': 'Cutshort', 'instahyre.com': 'Instahyre',
  'hirist.com': 'Hirist', 'shine.com': 'Shine',
  'freshersworld.com': 'Freshersworld', 'monster.com': 'Monster',
  'greenhouse.io': 'Greenhouse', 'lever.co': 'Lever',
  'jobs.lever.co': 'Lever', 'workday.com': 'Workday',
};

function getSourceLabel(applyLink?: string, source?: string): string {
  if (source) {
    const m: Record<string, string> = { unstop: 'Unstop', adzuna: 'Adzuna', rapidapi: 'Job Search' };
    return m[source.toLowerCase()] ?? source;
  }
  if (!applyLink || !applyLink.startsWith('http')) return '';
  try {
    const host = new URL(applyLink).hostname.replace(/^www\./, '');
    if (DOMAIN_LABELS[host]) return DOMAIN_LABELS[host];
    for (const [d, l] of Object.entries(DOMAIN_LABELS)) if (host.includes(d)) return l;
    return '';
  } catch { return ''; }
}

/* ─── Company logo avatar ──────────────────────────────────── */
function CompanyAvatar({ logoUrl, company }: { logoUrl?: string; company: string }) {
  const [failed, setFailed] = useState(false);
  const color    = avatarColor(company);
  const initials = company.replace(/[^a-zA-Z0-9 ]/g, '').trim().split(/\s+/)
    .map(w => w[0]).join('').toUpperCase().slice(0, 2) || company.slice(0, 2).toUpperCase();

  const token = process.env.NEXT_PUBLIC_LOGO_DEV_TOKEN;
  const logoDevSrc = (token && token !== 'pk_your_token_here')
    ? `https://img.logo.dev/name/${encodeURIComponent(company.trim())}?token=${token}&size=64&format=png`
    : null;
  const src = logoUrl || logoDevSrc;

  if (src && !failed) {
    return (
      <div className="w-12 h-12 rounded-xl flex-shrink-0 overflow-hidden flex items-center justify-center"
           style={{ background: '#fff', border: `1px solid ${color.border}`, padding: 5 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={`${company} logo`} className="w-full h-full object-contain"
             onError={() => setFailed(true)} />
      </div>
    );
  }

  return (
    <div className="w-12 h-12 rounded-xl flex-shrink-0 flex items-center justify-center
                    font-poppins font-bold text-sm select-none"
         style={{ background: color.bg, border: `1px solid ${color.border}`, color: color.text }}>
      {initials}
    </div>
  );
}

/* ─── Job card ─────────────────────────────────────────────── */
function JobCard({ job }: { job: Job }) {
  // Saved in this browser (localStorage), read after mount (#51)
  const [bookmarked, setBookmarked] = useState(false);
  useEffect(() => { setBookmarked(readIdSet(BOOKMARKS_KEY).has(job.id)); }, [job.id]);
  const toggleBookmark = () => {
    const next = !bookmarked;
    setBookmarked(next);
    setIdInSet(BOOKMARKS_KEY, job.id, next);
  };
  const jobIsNew = job.created_at
    ? Date.now() - new Date(job.created_at).getTime() < 24 * 3600 * 1000
    : false;
  const isRemote    = job.location.toLowerCase().includes('remote');
  const postedDate  = formatPostedDate(job.created_at);
  const sourceLabel = getSourceLabel(job.apply_link, job.source);
  const applyHref   = safeHttpUrl(job.apply_link);

  return (
    <div
      className="group relative rounded-2xl flex flex-col h-full cursor-pointer
                 transition-all duration-300 hover:-translate-y-1 overflow-hidden"
      style={{
        background: 'linear-gradient(145deg,#111 0%,#0E0E0E 100%)',
        border: '1px solid rgba(255,255,255,0.07)',
        boxShadow: '0 2px 12px rgba(0,0,0,0.4)',
      }}
      onMouseEnter={e => {
        (e.currentTarget as HTMLElement).style.borderColor = 'rgba(168,230,61,0.3)';
        (e.currentTarget as HTMLElement).style.boxShadow = '0 12px 40px rgba(0,0,0,0.5),0 0 0 1px rgba(168,230,61,0.08)';
      }}
      onMouseLeave={e => {
        (e.currentTarget as HTMLElement).style.borderColor = 'rgba(255,255,255,0.07)';
        (e.currentTarget as HTMLElement).style.boxShadow = '0 2px 12px rgba(0,0,0,0.4)';
      }}
    >
      {/* Top shimmer */}
      <div className="absolute inset-x-0 top-0 h-px opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none"
           style={{ background: 'linear-gradient(90deg,transparent,rgba(168,230,61,0.55),transparent)' }} />

      {/* Bookmark */}
      <button
        onClick={e => { e.preventDefault(); e.stopPropagation(); toggleBookmark(); }}
        className="absolute top-3.5 right-3.5 z-10 w-7 h-7 rounded-lg flex items-center justify-center transition-all duration-150"
        style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}
        onMouseEnter={e => (e.currentTarget.style.borderColor = 'rgba(168,230,61,0.35)')}
        onMouseLeave={e => (e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)')}
        aria-label={`Bookmark ${job.title} at ${job.company}`}
        aria-pressed={bookmarked}
      >
        <svg className={`w-3.5 h-3.5 transition-colors ${bookmarked ? 'text-lime' : 'text-white/60 group-hover:text-white/60'}`}
             fill={bookmarked ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
        </svg>
      </button>

      {/* Card body */}
      <Link href={`/jobs/${job.id}`} className="flex flex-col flex-1 p-5">

        {/* ── Header: logo + company + title + badge ── */}
        <div className="flex items-start gap-3 mb-3 pr-7">
          <CompanyAvatar logoUrl={job.logo_url} company={job.company} />
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="flex items-center gap-2">
              <p className="text-xs font-medium truncate flex-1" style={{ color: 'rgba(255,255,255,0.7)' }}>
                {job.company}
              </p>
              {jobIsNew && (
                <span className="flex-shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-widest"
                      style={{ background: '#A8E63D', color: '#000' }}>New</span>
              )}
              {!jobIsNew && job.is_featured && (
                <span className="flex-shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-widest"
                      style={{ background: 'rgba(168,230,61,0.1)', color: '#A8E63D', border: '1px solid rgba(168,230,61,0.22)' }}>Top</span>
              )}
            </div>
            <h3 className="font-poppins font-semibold text-white text-sm leading-snug mt-0.5
                           group-hover:text-lime transition-colors line-clamp-2">
              {job.title}
            </h3>
          </div>
        </div>

        {/* ── Salary ── */}
        <div className="flex items-center gap-1.5 mb-3">
          <svg className="w-3.5 h-3.5 flex-shrink-0" style={{ color: job.salary ? '#B49EF0' : 'rgba(255,255,255,0.65)' }}
               fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {job.salary ? (
            <span className="text-sm font-semibold" style={{ color: '#B49EF0' }}>{job.salary}</span>
          ) : (
            <span className="text-xs" style={{ color: 'rgba(255,255,255,0.65)' }}>Not disclosed</span>
          )}
        </div>

        {/* ── Info grid: location · eligibility · posted · source ── */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs mb-4"
             style={{ color: 'rgba(255,255,255,0.7)' }}>
          <span className="flex items-center gap-1 truncate">
            <svg className="w-3 h-3 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M17.657 16.657L13.414 20.9a2 2 0 01-2.828 0l-4.243-4.243a8 8 0 1111.314 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            <span className="truncate">{job.location}</span>
          </span>
          <span className="flex items-center gap-1 truncate">
            <svg className="w-3 h-3 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M12 14l9-5-9-5-9 5 9 5zm0 0v6m-4-4.5l4 2.5 4-2.5" />
            </svg>
            <span className="truncate">{job.batch_year ? `Batch ${job.batch_year}` : 'Batch not specified'}</span>
          </span>
          {postedDate && (
            <span className="flex items-center gap-1 truncate">
              <svg className="w-3 h-3 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <span className="truncate">{postedDate}</span>
            </span>
          )}
          {sourceLabel && (
            <span className="flex items-center gap-1 truncate">
              <svg className="w-3 h-3 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
              </svg>
              <span className="truncate">via {sourceLabel}</span>
            </span>
          )}
        </div>

        {/* ── Chips: type · remote ── */}
        <div className="flex flex-wrap gap-1.5 mt-auto">
          <span className="text-xs font-medium px-2.5 py-1 rounded-full"
                style={{ background: 'rgba(168,230,61,0.08)', color: '#A8E63D', border: '1px solid rgba(168,230,61,0.18)' }}>
            {job.type}
          </span>
          {isRemote && (
            <span className="text-xs font-medium px-2.5 py-1 rounded-full"
                  style={{ background: 'rgba(96,165,250,0.08)', color: '#60a5fa', border: '1px solid rgba(96,165,250,0.18)' }}>
              Remote
            </span>
          )}
        </div>

        {/* ── Tags ── */}
        {job.tags && job.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3 pt-3"
               style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
            {job.tags.slice(0, 3).map(tag => (
              <span key={tag} className="text-xs px-2 py-0.5 rounded-md"
                    style={{ background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.65)', border: '1px solid rgba(255,255,255,0.07)' }}>
                {tag}
              </span>
            ))}
            {job.tags.length > 3 && (
              <span className="text-xs px-2 py-0.5 rounded-md" style={{ color: 'rgba(255,255,255,0.65)' }}>
                +{job.tags.length - 3}
              </span>
            )}
          </div>
        )}
      </Link>

      {/* ── Bottom action strip ── */}
      <div className="flex items-center gap-2 px-5 py-3"
           style={{ borderTop: '1px solid rgba(255,255,255,0.06)', background: 'rgba(255,255,255,0.015)' }}>
        {applyHref ? (
          <a href={applyHref} target="_blank" rel="noopener noreferrer"
             onClick={e => e.stopPropagation()}
             className="flex-1 flex items-center justify-center gap-1.5 text-xs font-bold py-2 rounded-lg
                        transition-all duration-200 hover:brightness-110 active:scale-95"
             style={{ background: '#A8E63D', color: '#000' }}>
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5}
                d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
            Apply Now
          </a>
        ) : (
          <div className="flex-1" />
        )}
        <Link href={`/jobs/${job.id}`} onClick={e => e.stopPropagation()}
              className="flex items-center gap-1 text-xs font-semibold px-3 py-2 rounded-lg
                         transition-all duration-200 hover:text-lime"
              style={{ color: 'rgba(255,255,255,0.7)', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}
              onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = 'rgba(168,230,61,0.3)'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = 'rgba(255,255,255,0.08)'; }}>
          Details
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
          </svg>
        </Link>
      </div>
    </div>
  );
}

type FiltersProps = {
  filters: JobFilters;
  search: (term: string) => void;
  update: (changes: Partial<JobFilters>) => void;
  clear: () => void;
  mobile?: boolean;
};

function FiltersPanel({ filters, search, update, clear, mobile }: FiltersProps) {
  const { q, locations, batchYears, jobType, featured } = filters;
  const [showMore, setShowMore] = useState(false);
  const allLocations = [...new Set([...LOCATIONS, ...locations])];
  const visible = showMore ? allLocations : allLocations.filter((l, i) => i < 5 || locations.includes(l));
  const years = [...new Set([...batchYearOptions(), ...batchYears])];

  return (
    <div className="rounded-2xl p-5 space-y-5 bg-[#0E0E0E] border border-white/10 text-white/80">
      <div className="flex items-center justify-between">
        <h2 className="font-poppins font-semibold text-white">Filters</h2>
        <button onClick={clear} className="text-sm text-lime py-1">Clear All</button>
      </div>
      <input type="search" value={q} maxLength={SEARCH_LENGTH} onChange={e => search(e.target.value)}
        aria-label="Search jobs" placeholder="Search jobs..."
        className="w-full rounded-lg px-3 py-2 text-white placeholder-white/60 text-base lg:text-sm bg-white/5 border border-white/25 focus-visible:outline-lime" />
      {featured && (
        <button onClick={() => update({ featured: false })} className="text-lime text-sm">Featured only ×</button>
      )}
      {[
        { title: 'Location', options: visible, selected: locations, key: 'locations', all: 'All Locations' },
        { title: 'Batch Year', options: years, selected: batchYears, key: 'batchYears', all: 'All Years' },
      ].map(({ title, options, selected, key, all }) => (
        <fieldset key={key} className="min-w-0">
          <legend className="text-xs font-semibold uppercase tracking-wider mb-2">{title}</legend>
          {['', ...options].map(value => (
            <label key={value} className="flex items-center gap-2.5 min-h-10 lg:min-h-8 cursor-pointer text-sm hover:text-white">
              <input type="checkbox" className="w-4 h-4 accent-lime focus-visible:outline-lime"
                checked={value ? selected.includes(value) : !selected.length}
                onChange={() => update({ [key]: value ? toggle(selected, value) : [] })} />
              <span className="break-all">{value || all}</span>
            </label>
          ))}
          {key === 'locations' && (
            <button aria-expanded={showMore} onClick={() => setShowMore(!showMore)} className="text-sm text-lime py-1">
              {showMore ? 'Show less' : 'Show more'}
            </button>
          )}
        </fieldset>
      ))}
      <fieldset>
        <legend className="text-xs font-semibold uppercase tracking-wider mb-2">Job Type</legend>
        {['', ...JOB_TYPES].map(value => (
          <label key={value} className="flex items-center gap-2.5 min-h-10 lg:min-h-8 cursor-pointer text-sm hover:text-white">
            <input type="radio" name={mobile ? 'mobile-type' : 'job-type'} checked={jobType === value}
              className="w-4 h-4 accent-lime focus-visible:outline-lime" onChange={() => update({ jobType: value })} />
            {value || 'All Types'}
          </label>
        ))}
      </fieldset>
    </div>
  );
}

export default function JobsClient({ jobs, total, filters: initial }: {
  jobs: Job[];
  total: number | null;
  filters: JobFilters;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [filters, setFilters] = useOptimistic(initial);
  const [draft, setDraft] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const drawer = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const resultsButton = useRef<HTMLButtonElement>(null);
  const sortControl = useRef<HTMLSelectElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const cancel = () => { clearTimeout(timer.current); setDraft(null); };
    window.addEventListener('popstate', cancel);
    return () => { clearTimeout(timer.current); window.removeEventListener('popstate', cancel); };
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const dialog = drawer.current!;
    dialog.showModal();
    closeButton.current?.focus({ preventScroll: true });
    const desktop = window.matchMedia(DESKTOP_QUERY);
    const closeOnResize = () => { if (desktop.matches) dialog.close(); };
    desktop.addEventListener('change', closeOnResize);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      desktop.removeEventListener('change', closeOnResize);
      document.body.style.overflow = overflow;
    };
  }, [drawerOpen]);

  function handleDrawerKey(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.defaultPrevented || event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      // Close even from a populated search field, without clearing its value.
      event.preventDefault();
      event.currentTarget.close();
      return;
    }
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;

    // The sticky header and footer stay mounted as the filter list changes.
    const first = closeButton.current;
    const last = resultsButton.current;
    if (event.target === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }

  function handleDrawerClose() {
    setDrawerOpen(false);
    // The mobile trigger is hidden after a switch to the desktop layout.
    const target = window.matchMedia(DESKTOP_QUERY).matches ? sortControl.current : opener.current;
    target?.focus();
  }

  const q = draft ?? filters.q;
  const { locations, batchYears, jobType, sort, page } = filters;
  const busy = pending || draft !== null;
  const pages = Math.ceil((total ?? 0) / JOBS_PER_PAGE);

  function update(changes: Partial<JobFilters>) {
    clearTimeout(timer.current);
    setDraft(null);
    const next = { ...filters, q, ...changes, page: 1 };
    startTransition(() => {
      setFilters(next);
      router.push(jobsHref(next), { scroll: false });
    });
  }
  function search(value: string) {
    clearTimeout(timer.current);
    setDraft(value);
    timer.current = setTimeout(() => update({ q: value }), 180);
  }
  function clear() {
    update({ q: '', locations: [], batchYears: [], jobType: '', featured: false });
  }
  const filterProps = { filters: { ...filters, q }, search, update, clear };

  const activeFilterCount = (locations.length > 0 ? 1 : 0)
    + (batchYears.length > 0 ? 1 : 0)
    + (jobType ? 1 : 0)
    + (q ? 1 : 0) + (filters.featured ? 1 : 0);

  return (
    <div className="pt-20 min-h-screen" style={{ background: '#080808' }}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Breadcrumb */}
        <nav className="text-sm text-white/70 mb-6 flex items-center gap-2">
          <Link href="/" className="hover:text-lime transition-colors">Home</Link>
          <span>/</span>
          <span className="text-white/70">Jobs</span>
        </nav>

        <div className="flex flex-col lg:flex-row gap-7">

          {/* ── Desktop sidebar ── */}
          <aside className="hidden lg:block w-64 flex-shrink-0">
            <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto">
              <FiltersPanel {...filterProps} />
            </div>
          </aside>

          {/* ── Main content ── */}
          <div className="flex-1 min-w-0">
            <div className="mb-6">
              <h1 className="font-poppins font-bold text-2xl text-white">Explore Jobs</h1>
              <p className="text-white/70 text-sm mt-1">
                Discover opportunities and launch your dream career.
              </p>
            </div>

            {/* Results bar + mobile filter button */}
            <div className="flex flex-wrap items-center justify-between mb-5 gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <p role="status" className="text-white/75 text-sm">
                  {busy ? 'Updating jobs…' : total === null ? 'Jobs unavailable' : (
                    <><span className="text-lime font-semibold">{total}</span> {total === 1 ? 'job' : 'jobs'} found</>
                  )}
                </p>

                {/* Mobile filter button */}
                <button
                  ref={opener} aria-haspopup="dialog" aria-expanded={drawerOpen}
                  aria-controls={drawerOpen ? 'job-filters-dialog' : undefined}
                  onClick={() => setDrawerOpen(true)}
                  className="lg:hidden flex items-center gap-1.5 text-sm font-medium
                             text-white/70 hover:text-white rounded-lg px-3 py-1.5
                             transition-colors"
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M3 4h18M7 8h10M11 12h4" />
                  </svg>
                  Filters
                  {activeFilterCount > 0 && (
                    <span className="text-xs font-bold w-4 h-4 rounded-full flex items-center justify-center leading-none"
                          style={{ background: '#A8E63D', color: '#000' }}>
                      {activeFilterCount}
                    </span>
                  )}
                </button>
              </div>

              <select
                ref={sortControl}
                value={sort}
                aria-label="Sort jobs"
                onChange={e => update({ sort: e.target.value === 'deadline' ? 'deadline' : 'newest' })}
                className="rounded-lg px-3 py-1.5 text-white text-sm focus-visible:outline-lime cursor-pointer"
                style={{ background: '#0E0E0E', border: '1px solid rgba(255,255,255,0.1)' }}
              >
                <option value="newest">Most Recent</option>
                <option value="deadline">Deadline Soon</option>
              </select>
            </div>

            <div aria-busy={busy}>
              <AnimatePresence mode="wait">
                {total === null ? (
                  <div key="error" role="alert" className="rounded-2xl p-10 text-center bg-[#0E0E0E]">
                    <p className="font-semibold text-white">We couldn’t load jobs right now.</p>
                    <p className="text-white/75 text-sm my-4">Your filters are saved. Please try again.</p>
                    {/* A full request also works before hydration or after a failed transition. */}
                    <a href={jobsHref({ ...filters, q }, page)}
                      className="btn-lime inline-block text-sm py-2 px-6">Try again</a>
                  </div>
                ) : jobs.length > 0 ? (
                  <div key="results" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                    {jobs.map((job, index) => {
                      const animate = index < 6;
                      return (
                        <div
                          key={job.id}
                          className={animate ? styles.enter : undefined}
                          style={animate ? { animationDelay: `${index * 40}ms` } : undefined}
                        >
                          <JobCard job={job} />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <motion.div
                    key="empty"
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                    className="rounded-2xl p-12 text-center"
                    style={{ background: '#0E0E0E', border: '1px solid rgba(255,255,255,0.08)' }}
                  >
                    <p className="font-poppins font-semibold text-white text-lg mb-2">
                      {page > 1 ? 'This page is no longer available' : 'No jobs found'}
                    </p>
                    {page > 1 ? (
                      <Link href={jobsHref(filters)} className="text-lime underline">Go to the first page</Link>
                    ) : batchYears.length > 0 ? (
                      <>
                        <p className="text-white/75 text-sm mb-4">
                          Jobs without a listed batch year are excluded when you select a year.
                        </p>
                        <button onClick={() => update({ batchYears: [] })} className="btn-lime text-sm py-2 px-6">
                          Show all batch years
                        </button>
                      </>
                    ) : (
                      <>
                        <p className="text-white/75 text-sm mb-4">Try adjusting your filters.</p>
                        <button onClick={clear} className="btn-lime text-sm py-2 px-6">Clear Filters</button>
                      </>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            {!busy && total !== null && pages > 1 && (
              <nav aria-label="Job pages" className="flex justify-center items-center gap-4 mt-8 text-sm text-white/80">
                {page > 1 && <Link className="p-2 text-lime" href={jobsHref(filters, page - 1)}>Previous</Link>}
                <span>Page {page} of {pages}</span>
                {page < pages && <Link className="p-2 text-lime" href={jobsHref(filters, page + 1)}>Next</Link>}
              </nav>
            )}
          </div>
        </div>
      </div>

      {drawerOpen && (
        <dialog ref={drawer} id="job-filters-dialog" aria-label="Job filters"
          className="fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-none rounded-t-3xl max-h-[85dvh] scroll-pt-14 scroll-pb-24 overflow-y-auto overscroll-contain bg-[#0E0E0E] text-white backdrop:bg-black/70"
          onKeyDown={handleDrawerKey}
          onClose={handleDrawerClose}
          onClick={e => { if (e.target === e.currentTarget) drawer.current?.close(); }}>
          <div className="sticky top-0 flex justify-end bg-[#0E0E0E] px-5">
            <button ref={closeButton} className="py-3 text-white/80 focus-visible:outline-lime" onClick={() => drawer.current?.close()}>Close filters</button>
          </div>
          <FiltersPanel {...filterProps} mobile />
          <div className="sticky bottom-0 p-4 bg-[#0E0E0E] border-t border-white/10">
            <button ref={resultsButton} className="btn-lime w-full py-3 text-sm focus-visible:outline-lime" onClick={() => drawer.current?.close()}>
              {busy ? 'Updating jobs…' : total === null ? 'Back to jobs' : `Show ${total} ${total === 1 ? 'result' : 'results'}`}
            </button>
          </div>
        </dialog>
      )}
    </div>
  );
}
