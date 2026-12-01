'use client';

import { useEffect, useState } from 'react';
import { BOOKMARKS_KEY, readIdSet, setIdInSet } from '@/lib/localIdSet';
import { motion, AnimatePresence, type Variants } from 'framer-motion';
import Link from 'next/link';
import { safeHttpUrl } from '@/lib/validate';
import { compareByDeadline } from '@/lib/jobPipeline';
import { batchYearOptions, filterJobs, matchesBatch, matchesLocation } from '@/lib/jobFilters';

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
  createdAt?: string;
  created_at?: string;
  apply_link?: string;
  source?: string;
  logo_url?: string;
}

const LOCATIONS   = ['Remote', 'Bengaluru', 'Hyderabad', 'Pune', 'Mumbai', 'Noida', 'Delhi'];
const BATCH_YEARS = batchYearOptions();
const JOB_TYPES   = ['Job', 'Internship', 'Full-time'];

/* ─── #5 Card skeleton ─────────────────────────────────────── */
function JobCardSkeleton() {
  return (
    <div className="bg-[#0E0E0E] border border-white/10 rounded-2xl p-5 flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <div className="skeleton-dark w-10 h-10 rounded-xl flex-shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="skeleton-dark h-4 w-3/4 rounded" />
          <div className="skeleton-dark h-3 w-1/2 rounded" />
        </div>
      </div>
      <div className="flex gap-2">
        <div className="skeleton-dark h-5 w-16 rounded-full" />
        <div className="skeleton-dark h-5 w-20 rounded-full" />
      </div>
      <div className="skeleton-dark h-3 w-1/3 rounded" />
      <div className="border-t border-white/10 pt-3 flex gap-2">
        <div className="skeleton-dark h-5 w-12 rounded-md" />
        <div className="skeleton-dark h-5 w-14 rounded-md" />
        <div className="skeleton-dark h-5 w-10 rounded-md" />
      </div>
    </div>
  );
}

/* ─── #4 Custom lime checkbox ──────────────────────────────── */
function LimeCheckbox({
  checked,
  onChange,
  label,
  count,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  count?: number;
}) {
  return (
    <label className="flex items-center gap-2.5 py-1.5 cursor-pointer group select-none">
      {/* Custom checkbox */}
      <span
        onClick={onChange}
        className={`w-4 h-4 rounded flex-shrink-0 border-2 flex items-center justify-center
                    transition-all duration-150 ${
                      checked
                        ? 'bg-lime border-lime'
                        : 'border-white/20 bg-white/5 group-hover:border-lime/60'
                    }`}
      >
        {checked && (
          <svg className="w-2.5 h-2.5 text-black" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        )}
      </span>
      <span className="text-sm text-white/60 group-hover:text-white transition-colors flex-1">
        {label}
      </span>
      {count !== undefined && (
        <span className="text-xs text-white/30 tabular-nums">{count}</span>
      )}
    </label>
  );
}

/* ─── #4 Custom lime radio ─────────────────────────────────── */
function LimeRadio({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <label className="flex items-center gap-2.5 py-1.5 cursor-pointer group select-none">
      <span
        onClick={onChange}
        className={`w-4 h-4 rounded-full flex-shrink-0 border-2 flex items-center justify-center
                    transition-all duration-150 ${
                      checked
                        ? 'border-lime'
                        : 'border-white/20 bg-white/5 group-hover:border-lime/60'
                    }`}
      >
        {checked && <span className="w-2 h-2 rounded-full bg-lime" />}
      </span>
      <span className="text-sm text-white/60 group-hover:text-white transition-colors">
        {label}
      </span>
    </label>
  );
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
  const jobIsNew = job.createdAt
    ? Date.now() - new Date(job.createdAt).getTime() < 24 * 3600 * 1000
    : false;
  const isRemote    = job.location.toLowerCase().includes('remote');
  const postedDate  = formatPostedDate(job.created_at ?? job.createdAt);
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
        aria-label="Bookmark"
        aria-pressed={bookmarked}
      >
        <svg className={`w-3.5 h-3.5 transition-colors ${bookmarked ? 'text-lime' : 'text-white/30 group-hover:text-white/60'}`}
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
              <p className="text-xs font-medium truncate flex-1" style={{ color: 'rgba(255,255,255,0.4)' }}>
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
          <svg className="w-3.5 h-3.5 flex-shrink-0" style={{ color: job.salary ? '#B49EF0' : 'rgba(255,255,255,0.2)' }}
               fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {job.salary ? (
            <span className="text-sm font-semibold" style={{ color: '#B49EF0' }}>{job.salary}</span>
          ) : (
            <span className="text-xs" style={{ color: 'rgba(255,255,255,0.22)' }}>Not disclosed</span>
          )}
        </div>

        {/* ── Info grid: location · eligibility · posted · source ── */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs mb-4"
             style={{ color: 'rgba(255,255,255,0.38)' }}>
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
            <span className="truncate">{job.batch_year ? `Batch ${job.batch_year}` : 'All batches'}</span>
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
                    style={{ background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.35)', border: '1px solid rgba(255,255,255,0.07)' }}>
                {tag}
              </span>
            ))}
            {job.tags.length > 3 && (
              <span className="text-xs px-2 py-0.5 rounded-md" style={{ color: 'rgba(255,255,255,0.22)' }}>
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
              style={{ color: 'rgba(255,255,255,0.4)', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}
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

/* ─── Sidebar filters panel ────────────────────────────────── */
function FiltersPanel({
  q, setQ, locations, toggleLoc, setLocations,
  batchYears, toggleBatch, setBatchYears,
  jobType, setJobType,
  showMore, setShowMore,
  clearAll, base,
}: {
  q: string; setQ: (v: string) => void;
  locations: string[]; toggleLoc: (v: string) => void; setLocations: (v: string[]) => void;
  batchYears: string[]; toggleBatch: (v: string) => void; setBatchYears: (v: string[]) => void;
  jobType: string; setJobType: (v: string) => void;
  showMore: boolean; setShowMore: (v: boolean) => void;
  clearAll: () => void; base: Job[];
}) {
  const visibleLocs = showMore ? LOCATIONS : LOCATIONS.slice(0, 5);
  return (
    <div className="rounded-2xl p-5 space-y-6"
         style={{ background: '#0E0E0E', border: '1px solid rgba(255,255,255,0.08)', boxShadow: '0 1px 4px rgba(0,0,0,0.3)' }}>
      <div className="flex items-center justify-between">
        <p className="font-poppins font-semibold text-white">Filters</p>
        <button onClick={clearAll}
          className="text-xs text-lime hover:text-lime-bright transition-colors font-medium">
          Clear All
        </button>
      </div>

      {/* Search */}
      <div className="relative">
        <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/30"
          fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M21 21l-4.35-4.35M17 11A6 6 0 111 11a6 6 0 0116 0z" />
        </svg>
        <input type="text" value={q} onChange={e => setQ(e.target.value)}
          placeholder="Search jobs..."
          className="w-full rounded-lg pl-9 pr-3 py-2 text-white placeholder-white/30 text-sm
                     focus:outline-none transition-colors"
          style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }} />
      </div>

      {/* Location */}
      <div>
        <p className="text-xs font-semibold text-white/40 uppercase tracking-[0.1em] mb-2">Location</p>
        <LimeCheckbox
          checked={locations.length === 0}
          onChange={() => setLocations([])}
          label="All Locations"
          count={base.length}
        />
        {visibleLocs.map(l => (
          <LimeCheckbox
            key={l}
            checked={locations.includes(l)}
            onChange={() => toggleLoc(l)}
            label={l}
            count={base.filter(j => matchesLocation(j.location, l)).length}
          />
        ))}
        <button onClick={() => setShowMore(!showMore)}
          className="text-xs text-lime hover:text-lime-bright transition-colors mt-1 font-medium">
          {showMore ? 'Show less' : 'Show more'}
        </button>
      </div>

      {/* Batch year */}
      <div>
        <p className="text-xs font-semibold text-white/40 uppercase tracking-[0.1em] mb-2">Batch Year</p>
        <LimeCheckbox
          checked={batchYears.length === 0}
          onChange={() => setBatchYears([])}
          label="All Years"
          count={base.length}
        />
        {BATCH_YEARS.map(y => (
          <LimeCheckbox
            key={y}
            checked={batchYears.includes(y)}
            onChange={() => toggleBatch(y)}
            label={y}
            count={base.filter(j => matchesBatch(j.batch_year, y)).length}
          />
        ))}
      </div>

      {/* Job type */}
      <div>
        <p className="text-xs font-semibold text-white/40 uppercase tracking-[0.1em] mb-2">Job Type</p>
        <LimeRadio checked={jobType === ''} onChange={() => setJobType('')} label="All Types" />
        {JOB_TYPES.map(t => (
          <LimeRadio key={t} checked={jobType === t} onChange={() => setJobType(t)} label={t} />
        ))}
      </div>
    </div>
  );
}

/* ─── Main component ────────────────────────────────────────── */
export default function JobsClient({ initialJobs, initialParams }: {
  initialJobs: Job[];
  initialParams: { q?: string; type?: string; location?: string; batch_year?: string; sort?: string };
}) {
  const base = initialJobs;

  const [q,          setQ]          = useState(initialParams.q || '');
  const [locations,  setLocations]  = useState<string[]>(initialParams.location ? [initialParams.location] : []);
  const [batchYears, setBatchYears] = useState<string[]>(initialParams.batch_year ? [initialParams.batch_year] : []);
  const [jobType,    setJobType]    = useState(initialParams.type || '');
  const [sort,       setSort]       = useState(initialParams.sort || 'newest');
  const [showMore,   setShowMore]   = useState(false);
  const [loading,    setLoading]    = useState(false);

  /* ─── #8 Mobile filter drawer state ─── */
  const [drawerOpen, setDrawerOpen] = useState(false);

  const toggleLoc   = (l: string) => setLocations(p => p.includes(l) ? p.filter(x => x !== l) : [...p, l]);
  const toggleBatch = (y: string) => setBatchYears(p => p.includes(y) ? p.filter(x => x !== y) : [...p, y]);
  const clearAll    = () => { setQ(''); setLocations([]); setBatchYears([]); setJobType(''); };

  /* Simulate loading when filters change */
  const handleFilterChange = (fn: () => void) => {
    setLoading(true);
    fn();
    setTimeout(() => setLoading(false), 400);
  };

  // base holds every open job; URL params only seed the filter state, so
  // changing or clearing a filter always works on the full list (#35)
  const jobs = filterJobs(base, { q, locations, batchYears, jobType })
    .sort((a, b) => sort === 'deadline'
      ? compareByDeadline(a, b)   // undated jobs last
      : (b.createdAt || '').localeCompare(a.createdAt || ''));

  /* #7 Stagger variants */
  const containerVariants = {
    hidden:  {},
    visible: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } },
  };
  const cardVariants: Variants = {
    hidden:  { opacity: 0, y: 24, scale: 0.96 },
    visible: { opacity: 1, y: 0,  scale: 1, transition: { duration: 0.35, ease: 'easeOut' } },
  };

  const filterProps = {
    q, setQ: (v: string) => handleFilterChange(() => setQ(v)),
    locations,
    toggleLoc: (v: string) => handleFilterChange(() => toggleLoc(v)),
    setLocations: (v: string[]) => handleFilterChange(() => setLocations(v)),
    batchYears,
    toggleBatch: (v: string) => handleFilterChange(() => toggleBatch(v)),
    setBatchYears: (v: string[]) => handleFilterChange(() => setBatchYears(v)),
    jobType,
    setJobType: (v: string) => handleFilterChange(() => setJobType(v)),
    showMore, setShowMore, clearAll, base,
  };

  const activeFilterCount = (locations.length > 0 ? 1 : 0)
    + (batchYears.length > 0 ? 1 : 0)
    + (jobType ? 1 : 0)
    + (q ? 1 : 0);

  return (
    <div className="pt-20 min-h-screen" style={{ background: '#080808' }}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Breadcrumb */}
        <nav className="text-sm text-white/40 mb-6 flex items-center gap-2">
          <Link href="/" className="hover:text-lime transition-colors">Home</Link>
          <span>/</span>
          <span className="text-white/70">Jobs</span>
        </nav>

        <div className="flex flex-col lg:flex-row gap-7">

          {/* ── Desktop sidebar ── */}
          <aside className="hidden lg:block w-64 flex-shrink-0">
            <div className="sticky top-24">
              <FiltersPanel {...filterProps} />
            </div>
          </aside>

          {/* ── Main content ── */}
          <div className="flex-1 min-w-0">
            <div className="mb-6">
              <h1 className="font-poppins font-bold text-2xl text-white">Explore Jobs</h1>
              <p className="text-white/50 text-sm mt-1">
                Discover opportunities and launch your dream career.
              </p>
            </div>

            {/* Results bar + mobile filter button */}
            <div className="flex items-center justify-between mb-5 gap-3">
              <div className="flex items-center gap-3">
                <p className="text-white/40 text-sm">
                  <span className="text-lime font-semibold">{jobs.length}</span>
                  <span className="text-white/40"> jobs found</span>
                </p>

                {/* Mobile filter button */}
                <button
                  onClick={() => setDrawerOpen(true)}
                  className="lg:hidden flex items-center gap-1.5 text-sm font-medium
                             text-white/50 hover:text-white rounded-lg px-3 py-1.5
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
                value={sort}
                onChange={e => setSort(e.target.value)}
                className="rounded-lg px-3 py-1.5 text-white text-sm focus:outline-none cursor-pointer"
                style={{ background: '#0E0E0E', border: '1px solid rgba(255,255,255,0.1)' }}
              >
                <option value="newest">Most Recent</option>
                <option value="deadline">Deadline Soon</option>
              </select>
            </div>

            {/* Skeleton or real grid */}
            <AnimatePresence mode="wait">
              {loading ? (
                <motion.div
                  key="skeleton"
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5"
                >
                  {Array.from({ length: 6 }).map((_, i) => (
                    <JobCardSkeleton key={i} />
                  ))}
                </motion.div>
              ) : jobs.length > 0 ? (
                <motion.div
                  key={`${q}-${locations.join()}-${batchYears.join()}-${jobType}-${sort}`}
                  variants={containerVariants}
                  initial="hidden"
                  animate="visible"
                  className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5"
                >
                  {jobs.map(job => (
                    <motion.div key={job.id} variants={cardVariants}>
                      <JobCard job={job} />
                    </motion.div>
                  ))}
                </motion.div>
              ) : (
                <motion.div
                  key="empty"
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                  className="rounded-2xl p-12 text-center"
                  style={{ background: '#0E0E0E', border: '1px solid rgba(255,255,255,0.08)' }}
                >
                  <p className="font-poppins font-semibold text-white text-lg mb-2">
                    No jobs found
                  </p>
                  <p className="text-white/50 text-sm mb-4">
                    Try adjusting your filters.
                  </p>
                  <button onClick={clearAll} className="btn-lime text-sm py-2 px-6">
                    Clear Filters
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Mobile filter drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.div
              key="backdrop"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-black/60 z-40 lg:hidden"
              onClick={() => setDrawerOpen(false)}
            />
            <motion.div
              key="drawer"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="fixed bottom-0 left-0 right-0 z-50 lg:hidden rounded-t-3xl max-h-[85vh] overflow-y-auto"
              style={{ background: '#0E0E0E', boxShadow: '0 -4px 30px rgba(0,0,0,0.5)' }}
            >
              <div className="flex justify-center pt-3 pb-1">
                <div className="w-10 h-1 rounded-full" style={{ background: 'rgba(255,255,255,0.15)' }} />
              </div>
              <div className="flex items-center justify-between px-5 py-3"
                   style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                <p className="font-poppins font-semibold text-white">Filters</p>
                <button
                  onClick={() => setDrawerOpen(false)}
                  className="text-white/40 hover:text-white transition-colors"
                  aria-label="Close filters"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <div className="px-5 pb-6">
                <FiltersPanel {...filterProps} />
              </div>
              <div className="sticky bottom-0 px-5 py-4"
                   style={{ background: '#0E0E0E', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                <button
                  onClick={() => setDrawerOpen(false)}
                  className="btn-lime w-full py-3 text-sm"
                >
                  Show {jobs.length} Results
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
