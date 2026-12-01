import { describe, it, expect } from 'vitest';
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
