import { describe, it, expect } from 'vitest';
import { sanitizeBlogHtml, sanitizeJobHtml } from '@/lib/sanitize';
import { formatJobDescription } from '@/lib/formatJobDescription';

describe('sanitizeBlogHtml', () => {
  it('strips scripts, event handlers and javascript: links', () => {
    const out = sanitizeBlogHtml(
      '<p onclick="x()">Hi</p><script>alert(1)</script><a href="javascript:alert(1)">bad</a>',
    );
    expect(out).not.toMatch(/script|onclick|javascript:/i);
    expect(out).toContain('<p>Hi</p>');
  });

  it('opens external links safely', () => {
    const out = sanitizeBlogHtml('<a href="https://example.com">x</a>');
    expect(out).toContain('target="_blank"');
    expect(out).toContain('rel="noopener noreferrer"');
  });

  it('preserves image-only wrappers through repeated sanitization', () => {
    const once = sanitizeBlogHtml('<div><p><img src="https://example.org/photo.png" alt="a"></p></div>');
    expect(once).toContain('src="https://example.org/photo.png"');
    expect(sanitizeBlogHtml(once)).toBe(once);
  });

  it('keeps images with https src', () => {
    expect(sanitizeBlogHtml('<img src="https://x.com/a.png" alt="a">')).toContain('<img');
  });
});

describe('sanitizeJobHtml', () => {
  it('drops links, images and iframes from third-party descriptions', () => {
    const out = sanitizeJobHtml(
      '<p>Role</p><a href="https://x.com">link</a><img src="https://x.com/i.png"><iframe src="https://x.com"></iframe>',
    );
    expect(out).not.toMatch(/<a |<img|<iframe/i);
    expect(out).toContain('<p>Role</p>');
  });
});

describe('formatJobDescription', () => {
  it('returns a placeholder for empty input', () => {
    expect(formatJobDescription('')).toContain('No description available');
  });

  it('never outputs script tags or inline handlers', () => {
    const out = formatJobDescription(
      'RESPONSIBILITIES\n• Build things\n<script>alert(1)</script><b onmouseover="x()">Bold</b>',
    );
    expect(out).not.toMatch(/<script|onmouseover/i);
  });

  it.each(['script', 'style', 'noscript'])('discards %s content with whitespace in the closing tag', tag => {
    const out = formatJobDescription(
      `<p>Remote role.</p><${tag}>Hidden content</${tag}  ><ul><li>React</li></ul>`,
    );
    expect(out).toBe('<p>Remote role.</p>\n<ul><li>React</li></ul>');
  });

  it('discards an unfinished script at the end of a description', () => {
    expect(formatJobDescription('<p>Remote role.</p><script>Hidden content')).toBe('<p>Remote role.</p>');
  });

  it('preserves adjacent labels and the legacy rupee entity when stripping attributes', () => {
    const out = formatJobDescription('<p><strong>Pay</strong><span title="a > b">&rupee;15,000</span></p>');
    expect(out).toBe('<p>Pay ₹15,000</p>');
  });
});

describe('known sanitize-html bypass classes (upgraded to 2.18.2)', () => {
  const payloads = [
    '<textarea/></textarea/><img src=x onerror=alert(1)>',
    '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>',
    '<svg><animate attributeName="href" values="javascript:alert(1)"/></svg>',
    '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">',
    '<form action="javascript:alert(1)"><button formaction="javascript:alert(1)">x</button></form>',
    '<a href="jav&#x09;ascript:alert(1)">x</a>',
  ];

  it.each(payloads)('blog preset neutralises %s', payload => {
    const out = sanitizeBlogHtml(payload).toLowerCase();
    expect(out).not.toMatch(/<script|onerror|javascript:|<meta|<svg|<form|formaction/);
  });

  it.each(payloads)('job preset neutralises %s', payload => {
    const out = sanitizeJobHtml(payload).toLowerCase();
    expect(out).not.toMatch(/<script|onerror|javascript:|<meta|<svg|<form|formaction|<a /);
  });
});

describe('formatJobDescription input cap (#22)', () => {
  it('bounds work and output on oversized / hostile third-party text', async () => {
    const { MAX_RAW_DESCRIPTION_CHARS } = await import('@/lib/formatJobDescription');
    const hostile = '<script '.repeat(200_000);            // 1.6 MB, quadratic for the old code
    const t0 = performance.now();
    formatJobDescription(hostile);
    expect(performance.now() - t0).toBeLessThan(2_000);

    const huge = `<p>${'word '.repeat(100_000)}</p>`;
    expect(formatJobDescription(huge).length).toBeLessThan(MAX_RAW_DESCRIPTION_CHARS * 2);
  });

  it('leaves normal-sized descriptions untouched by the cap', () => {
    const normal = 'Build features.\n• React\n• Node';
    expect(formatJobDescription(normal)).toBe(formatJobDescription(normal.slice(0)));
    expect(formatJobDescription(normal)).toContain('<li>Node</li>');
  });
});

describe('formatJobDescription keeps content (#24)', () => {
  it('keeps short HTML list items as a list', () => {
    const out = formatJobDescription('<p>Build features.</p><ul><li>React</li><li>Node</li></ul>');
    expect(out).toContain('<li>React</li>');
    expect(out).toContain('<li>Node</li>');
  });

  it('keeps long HTML list items as list items, not paragraphs', () => {
    const out = formatJobDescription('<ul><li>Strong knowledge of React and TypeScript</li><li>Experience with Node.js</li></ul>');
    expect(out).toMatch(/<ul><li>Strong knowledge of React and TypeScript<\/li><li>Experience with Node\.js<\/li><\/ul>/);
  });

  it('does not mistake an all-caps bullet for a heading', () => {
    const out = formatJobDescription('<h3>Requirements</h3><ul><li>SQL</li><li>AWS</li></ul>');
    expect(out).toContain('<h2>Requirements</h2>');
    expect(out).toContain('<li>SQL</li>');
    expect(out).not.toContain('<h2>Sql</h2>');
  });

  it('keeps short paragraphs', () => {
    expect(formatJobDescription('<p>Location</p><p>Pune</p>')).toContain('Pune');
  });

  it('decodes numeric entities instead of deleting them (₹)', () => {
    const out = formatJobDescription('<p>Stipend: &#8377;15,000/month &#x20B9;</p>');
    expect(out).toContain('₹15,000/month ₹');
  });

  it('keeps "<" in text as text, and decodes entities only once', () => {
    const out = formatJobDescription('<p>Experience &lt;3 years with C++ &amp; Rust</p><p>Show &amp;lt;b&amp;gt; literally</p>');
    expect(out).toContain('Experience &lt;3 years with C++ &amp; Rust');
    expect(out).toContain('Show &amp;lt;b&amp;gt; literally');
    expect(out).not.toContain('<b>');
  });

  it('encoded markup in text never becomes a tag', () => {
    const out = formatJobDescription('<p>&lt;img src=x onerror=alert(1)&gt; hello</p>').toLowerCase();
    expect(out).not.toMatch(/<img|onerror=alert\(1\)>/);
    expect(out).toContain('&lt;img');
  });

  it('is stable when re-run on its own output (job pages format stored HTML again)', () => {
    const once  = formatJobDescription('<p>Intro text here.</p><h3>Requirements</h3><ul><li>React</li><li>C++ &amp; Go &lt;3 yrs</li></ul>');
    expect(formatJobDescription(once)).toBe(once);
  });
});

describe('formatJobDescription never drops sentences (#33)', () => {
  const input =
    '<p>We build payments software for India.</p>' +
    '<p>You will get health benefits and free lunch.</p>' +
    '<p>Candidates must meet all eligibility requirements set by the university.</p>' +
    '<p>Stipend is ₹1,50,000 total.</p>';

  it('keeps sentences that mention section keywords as text', () => {
    const out = formatJobDescription(input);
    expect(out).toContain('You will get health benefits and free lunch.');
    expect(out).toContain('Candidates must meet all eligibility requirements set by the university.');
    expect(out).not.toContain('<h2>Benefits</h2>');
    expect(out).not.toContain('<h2>Requirements</h2>');
  });

  it('keeps the original order of plain paragraphs', () => {
    const out = formatJobDescription(input);
    expect(out.indexOf('payments')).toBeLessThan(out.indexOf('Stipend'));
  });

  it('preserves inline details and optional qualifications on import and display', () => {
    const html = formatJobDescription('Requirements: 3 years of experience\nPreferred qualifications: React');
    expect(html).toContain('<h2>Requirements</h2>\n<p>3 years of experience</p>');
    expect(html).toContain('<h2>Nice to Have</h2>\n<p>React</p>');
    expect(formatJobDescription(html)).toBe(html);
    expect(formatJobDescription('Basic requirements include SQL')).toContain('Basic requirements include SQL');
  });

  it('still promotes real headings', () => {
    const out = formatJobDescription('<p>Intro text here.</p><p>Key Responsibilities:</p><ul><li>Ship code</li></ul><p>Perks</p><ul><li>Laptop</li></ul>');
    expect(out).toContain('<h2>Responsibilities</h2>');
    expect(out).toContain('<h2>Benefits</h2>');
    expect(out).toContain('<li>Ship code</li>');
  });

  it('does not split Indian-format numbers in list sections', () => {
    const out = formatJobDescription('<p>Requirements</p><p>Stipend ₹1,50,000 per year for interns</p>');
    expect(out).toContain('₹1,50,000');
    expect(out).not.toContain('<li>50</li>');
  });
});
