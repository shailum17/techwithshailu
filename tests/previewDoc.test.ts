import { describe, it, expect } from 'vitest';
import { previewDocument } from '@/lib/previewDoc';

describe('admin blog preview document (#46)', () => {
  it('blocks scripts with a meta CSP that allows no script source', () => {
    const doc = previewDocument('<img src=x/onerror=alert(1)>');
    const csp = doc.match(/Content-Security-Policy" content="([^"]+)"/)![1];
    expect(csp).toContain("default-src 'none'");
    expect(csp).not.toMatch(/script-src/);
  });

  it('renders the content and a placeholder when empty', () => {
    expect(previewDocument('<h2>Hi</h2>')).toContain('<body><h2>Hi</h2></body>');
    expect(previewDocument('  ')).toContain('Nothing to preview yet');
  });
});
