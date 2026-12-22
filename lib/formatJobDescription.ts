/**
 * lib/formatJobDescription.ts
 *
 * Converts raw HTML job descriptions (from RapidAPI / JSearch) into
 * clean, well-structured HTML that looks great with Tailwind prose.
 *
 * Pipeline:
 *  1. Strip inline styles, script/style tags, excessive attributes
 *  2. Normalize whitespace and <br> abuse
 *  3. Detect section headings (ALL CAPS lines, bold lines, known keywords)
 *     and promote them to <h2>
 *  4. Convert plain-text bullet patterns (•, -, *, digits.) to <ul>/<li>
 *  5. Wrap orphan text blocks in <p>
 *  6. Re-order into standard sections: About / Role / Responsibilities /
 *     Requirements / Nice-to-have / Interview Process / Benefits
 *  7. Final pass: sanitize with sanitizeJobHtml to strip any residual
 *     XSS vectors (event handlers, javascript: URLs, iframes, etc.)
 */

import sanitizeHtml from 'sanitize-html';
import { sanitizeJobHtml } from '@/lib/sanitize';

// Known section heading keywords → canonical label
const SECTION_MAP: [RegExp, string][] = [
  [/about (the )?(company|us)/i,                           'About the Company'],
  [/about (the )?(role|job|position|opportunity)/i,         'Role Overview'],
  [/company (overview|description|background)/i,               'About the Company'],
  [/job (description|summary|overview|details)/i,              'Role Overview'],
  [/role (overview|summary|description)/i,                     'Role Overview'],
  [/position (overview|summary)/i,                             'Role Overview'],
  [/what you('ll| will) do/i,                                  'Responsibilities'],
  [/key responsibilities/i,                                     'Responsibilities'],
  [/responsibilities/i,                                         'Responsibilities'],
  [/duties/i,                                                   'Responsibilities'],
  [/what we('re| are) looking for/i,                           'Requirements'],
  [/preferred (qualifications?|skills?)/i,                      'Nice to Have'],
  [/requirements?/i,                                            'Requirements'],
  [/qualifications?/i,                                          'Requirements'],
  [/must.have/i,                                                'Requirements'],
  [/basic qualifications?/i,                                    'Requirements'],
  [/nice.to.have/i,                                             'Nice to Have'],
  [/good.to.have/i,                                             'Nice to Have'],
  [/bonus (points?|skills?)/i,                                  'Nice to Have'],
  [/interview (process|rounds?|stages?)/i,                      'Interview Process'],
  [/selection process/i,                                        'Interview Process'],
  [/hiring process/i,                                           'Interview Process'],
  [/benefits?/i,                                                'Benefits'],
  [/perks?/i,                                                   'Benefits'],
  [/what we offer/i,                                            'Benefits'],
  [/compensation/i,                                             'Benefits'],
];

const DESIRED_ORDER = [
  'About the Company',
  'Role Overview',
  'Responsibilities',
  'Requirements',
  'Nice to Have',
  'Interview Process',
  'Benefits',
];

interface Section {
  heading: string;
  items:   string[];   // list items
  paras:   string[];   // paragraph texts
}

/** Longest line treated as a possible section heading. */
const MAX_HEADING_CHARS = 60;
const MAX_HEADING_WORDS = 8;

/**
 * Section label for a heading-like line, or '' for ordinary text.
 * Only short lines that don't read as a sentence qualify, so a sentence
 * that merely mentions "benefits" or "requirements" stays as content
 * instead of being replaced by a heading (#33).
 */
function normalizeHeading(text: string): string {
  const clean = text.trim().replace(/[:*]+$/, '').trim();
  if (!clean || clean.length > MAX_HEADING_CHARS) return '';
  if (/[.!?,;]$/.test(clean)) return '';
  if (clean.split(/\s+/).length > MAX_HEADING_WORDS) return '';
  for (const [pattern, label] of SECTION_MAP) {
    if (pattern.exec(clean)?.[0] === clean) return label;
  }
  // ALL CAPS line that's short → treat as heading
  if (!clean.includes(':') && clean === clean.toUpperCase() && clean.length > 3 && clean.length < 80) {
    return clean.charAt(0) + clean.slice(1).toLowerCase();
  }
  return '';
}

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: '’', lsquo: '‘',
  rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', bull: '•', hellip: '…', rupee: '₹',
};

/** Decodes HTML entities in one pass (so "&amp;lt;" becomes "&lt;", not "<"). */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? m;
  });
}

/** Escapes text for safe insertion into HTML. */
function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function isBulletLine(text: string): boolean {
  return /^(\s*[•·▪▸\-–—*]|\s*\d+[.)]\s)/.test(text);
}

function cleanBullet(text: string): string {
  return text.replace(/^[\s•·▪▸\-–—*]+/, '').replace(/^\d+[.)]\s*/, '').trim();
}

/**
 * Longest raw description processed (characters). Real listings are a few
 * thousand characters; the cap bounds storage and HTML parsing work.
 */
export const MAX_RAW_DESCRIPTION_CHARS = 20_000;

function jobDescriptionLines(raw: string): string[] {
  if (raw.length > MAX_RAW_DESCRIPTION_CHARS) raw = raw.slice(0, MAX_RAW_DESCRIPTION_CHARS);

  // Parse untrusted HTML before extracting lines. Keep only layout markers,
  // with no attributes. &rupee; is a legacy feed entity.
  const html = sanitizeHtml(raw.replace(/&rupee;/gi, '₹'), {
    allowedTags: [
      'br', 'li', 'p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'section', 'article', 'header', 'footer', 'blockquote',
      'span', 'b', 'strong', 'i', 'em', 'td', 'th',
    ],
    allowedAttributes: {},
    // This option replaces the defaults, so retain them and add noscript.
    nonTextTags: ['script', 'style', 'textarea', 'option', 'xmp', 'noscript'],
  });

  return html
    // Keep adjacent labels and table cells separated within a line.
    .replace(/<\/?(?:span|b|strong|i|em|td|th)>/g, ' ')
    .replace(/<li>/g, '\n• ')
    .split(/\n|<[^>]+>/)
    // Decode only after splitting so encoded markup stays plain text.
    .map(l => decodeEntities(l).replace(/\s+/g, ' ').trim())
    .filter(l => l.length > 0 && l !== '•');
}

/** Plain text for a React text node, never HTML. */
export function jobDescriptionPreview(raw: string | null): string {
  if (!raw) return '';
  return jobDescriptionLines(raw).join(' ').slice(0, 220);
}

export function formatJobDescription(raw: string): string {
  if (!raw || !raw.trim()) return '<p>No description available.</p>';
  const lines = jobDescriptionLines(raw).filter(l => l.length > 1);

  // ── 6. Parse into sections ────────────────────────────────
  const sections: Section[] = [];
  let current: Section = { heading: '', items: [], paras: [] };

  for (const line of lines) {
    // Bullets are list items, never headings (an item like "• SQL" is all caps)
    if (isBulletLine(line)) {
      const item = cleanBullet(line);
      if (item) current.items.push(item);
      continue;
    }

    const colon = line.indexOf(':');
    const heading = normalizeHeading(colon > 0 ? line.slice(0, colon) : line);

    if (heading) {
      // Save current section if it has content
      if (current.items.length || current.paras.length || current.heading) {
        sections.push(current);
      }
      current = { heading, items: [], paras: [] };
      const details = colon > 0 ? line.slice(colon + 1).trim() : '';
      if (details) current.paras.push(details);
    } else if (line.length > 10) {
      // Could be a run-on "bullet" line separated by commas or semicolons
      // but only if it's inside a known list section
      const isListSection = /responsibilities|requirements|qualifications|process|duties/i.test(current.heading);
      // Split on ";" or ", " only — "₹1,50,000" must stay one item
      if (isListSection && /;|,\s/.test(line) && !line.endsWith('.') && line.length < 200) {
        const parts = line.split(/;\s*|,\s+/).map(p => p.trim()).filter(Boolean);
        if (parts.length >= 2) {
          current.items.push(...parts);
          continue;
        }
      }
      current.paras.push(line);
    } else {
      // Short lines ("Pune", "B.Tech") are content too — keep them
      current.paras.push(line);
    }
  }
  // Push last section
  if (current.items.length || current.paras.length || current.heading) {
    sections.push(current);
  }

  // ── 7. If no sections detected, just wrap everything ──────
  if (sections.length === 0) {
    return `<p>${lines.map(escapeHtml).join('</p><p>')}</p>`;
  }

  // ── 8. Reorder into desired section order ─────────────────
  const ordered: Section[] = [];
  const usedIdxs = new Set<number>();

  // Text before the first heading is the intro: keep it at the top
  if (!sections[0].heading) { ordered.push(sections[0]); usedIdxs.add(0); }

  for (const desiredHeading of DESIRED_ORDER) {
    const idx = sections.findIndex((s, i) => !usedIdxs.has(i) && s.heading === desiredHeading);
    if (idx !== -1) { ordered.push(sections[idx]); usedIdxs.add(idx); }
  }
  // Append any remaining sections not in the desired order
  sections.forEach((s, i) => { if (!usedIdxs.has(i)) ordered.push(s); });

  // ── 9. Render to HTML ──────────────────────────────────────
  const parts: string[] = [];

  for (const section of ordered) {
    if (section.heading) {
      parts.push(`<h2>${escapeHtml(section.heading)}</h2>`);
    }
    for (const para of section.paras) {
      parts.push(`<p>${escapeHtml(para)}</p>`);
    }
    if (section.items.length) {
      const lis = section.items.map(item => `<li>${escapeHtml(item)}</li>`).join('');
      parts.push(`<ul>${lis}</ul>`);
    }
  }

  return sanitizeJobHtml(parts.join('\n') || `<p>${lines.map(escapeHtml).join('</p><p>')}</p>`);
}
