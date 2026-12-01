/**
 * Smoke-checks that key pages respond. Run against a running server:
 *
 *   npm run build && npm start        # in one terminal
 *   node scripts/check-pages.mjs      # in another (BASE_URL defaults to http://localhost:3000)
 *
 * 2xx and 3xx (redirects are not followed) count as OK. Exits with code 1
 * if any page returns 4xx/5xx or can't be reached, so it can gate CI or a
 * deploy. (It used to print results and always exit 0.)
 */

const BASE_URL = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');

const pages = [
  '/',
  '/jobs',
  '/blog',
  '/ai-tools',
  '/resources',
  '/resources/roadmaps',
  '/resources/roadmaps/frontend',
  '/resources/frontend',          // legacy URL → 308 to /resources/roadmaps/frontend
  '/resources/cheat-sheets',
  '/resources/resume-hub',
  '/admin',
  '/sitemap.xml',
  '/robots.txt',
];

const results = await Promise.all(pages.map(async path => {
  try {
    const res = await fetch(`${BASE_URL}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
    return { path, ok: res.status < 400, label: String(res.status) };
  } catch (err) {
    return { path, ok: false, label: `ERR ${err instanceof Error ? err.message : err}` };
  }
}));

for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'}  ${r.label.padEnd(4)}  ${r.path}`);
const failed = results.filter(r => !r.ok).length;
console.log(failed ? `\n${failed} of ${results.length} pages failed` : `\nAll ${results.length} pages OK`);
process.exit(failed ? 1 : 0);
