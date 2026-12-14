import { NextRequest } from 'next/server';
import { POST } from '@/app/api/csp-report/route';
import { describe, it, expect, vi } from 'vitest';
import nextConfig from '../next.config.mjs';

async function csp(): Promise<Record<string, string>> {
  const rules = await nextConfig.headers!();
  const value = rules[0].headers.find(h => h.key === 'Content-Security-Policy')!.value;
  return Object.fromEntries(value.split('; ').map(d => {
    const [name, ...rest] = d.split(' ');
    return [name, rest.join(' ')];
  }));
}

describe('Content-Security-Policy (#34)', () => {
  it('trials stricter scripts only when enabled and accepts browser reports', async () => {
    const report = () => new NextRequest('https://example.org/api/csp-report', {
      method: 'POST', headers: { 'content-type': 'application/reports+json' },
    });
    try {
      vi.stubEnv('CSP_REPORT_ONLY', 'false');
      expect(POST(report()).status).toBe(404);
      vi.stubEnv('CSP_REPORT_ONLY', 'true');
      const headers = (await nextConfig.headers!())[0].headers;
      const policy = headers.find(h => h.key === 'Content-Security-Policy-Report-Only')!.value;
      expect(policy).toContain('report-to scripts');
      expect(policy).not.toContain('unsafe-inline');
      expect((await csp())['script-src']).toContain('unsafe-inline');
      expect(POST(report()).status).toBe(204);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('allows https images from any host (tool favicons, blog images, logos)', async () => {
    expect((await csp())['img-src'].split(' ')).toContain('https:');
  });

  it('still blocks plugins, framing and foreign scripts', async () => {
    const p = await csp();
    expect(p['object-src']).toBe("'none'");
    expect(p['frame-ancestors']).toBe("'none'");
    expect(p['script-src']).not.toMatch(/(^|\s)https:(\s|$)/);
  });
});
