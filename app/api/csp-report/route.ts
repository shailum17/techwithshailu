import { NextRequest } from 'next/server';
import { rateLimit } from '@/lib/rateLimit';

export function POST(req: NextRequest) {
  if (process.env.CSP_REPORT_ONLY !== 'true') return new Response(null, { status: 404 });
  const type = req.headers.get('content-type')?.split(';')[0];
  if (type !== 'application/csp-report' && type !== 'application/reports+json') {
    return new Response(null, { status: 415 });
  }
  const limited = rateLimit(req, { prefix: 'csp-report', limit: 20, windowMs: 60_000 });
  if (limited) return limited;
  // Reports can contain sensitive URLs. Count deliveries only. Inspect details
  // locally in staging browser developer tools.
  console.warn('csp_script_report');
  return new Response(null, { status: 204 });
}
