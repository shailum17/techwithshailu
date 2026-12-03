import { describe, it, expect } from 'vitest';
import { safeHttpUrl, clampLimit, pick, JOB_FIELDS } from '@/lib/validate';

describe('safeHttpUrl', () => {
  it('accepts absolute http(s) URLs and trims them', () => {
    expect(safeHttpUrl(' https://example.com/apply ')).toBe('https://example.com/apply');
    expect(safeHttpUrl('http://example.com')).toBe('http://example.com/');
  });

  it.each(['javascript:alert(1)', 'data:text/html,hi', '/relative/path', 'not a url', '', '   '])(
    'rejects %j', value => {
      expect(safeHttpUrl(value)).toBeNull();
    },
  );

  it('rejects non-strings', () => {
    expect(safeHttpUrl(undefined)).toBeNull();
    expect(safeHttpUrl(42)).toBeNull();
    expect(safeHttpUrl({ href: 'https://x.com' })).toBeNull();
  });
});

describe('clampLimit', () => {
  it('falls back when missing or invalid', () => {
    expect(clampLimit(null, 20)).toBe(20);
    expect(clampLimit('', 20)).toBe(20);
    expect(clampLimit('abc', 20)).toBe(20);
    expect(clampLimit('0', 20)).toBe(20);
    expect(clampLimit('-3', 20)).toBe(20);
  });

  it('caps at max and floors decimals', () => {
    expect(clampLimit('5000', 20, 100)).toBe(100);
    expect(clampLimit('7.9', 20)).toBe(7);
  });
});

describe('pick', () => {
  it('keeps only allow-listed keys', () => {
    const body = { title: 'Dev', id: 'x', fts: 'y', created_at: 'z', is_featured: false };
    expect(pick(body, JOB_FIELDS)).toEqual({ title: 'Dev', is_featured: false });
  });

  it('ignores undefined values and non-object input', () => {
    expect(pick({ title: undefined }, JOB_FIELDS)).toEqual({});
    expect(pick(null, JOB_FIELDS)).toEqual({});
    expect(pick('str', JOB_FIELDS)).toEqual({});
  });

  it('does not read inherited properties', () => {
    const proto = { title: 'inherited' };
    expect(pick(Object.create(proto), JOB_FIELDS)).toEqual({});
  });
});

import { toLogoDomain, validateTool } from '@/lib/validate';

describe('tool logo domain (#37)', () => {
  it('accepts a bare domain or an http(s) URL and stores the hostname', () => {
    expect(toLogoDomain('x.ai')).toBe('x.ai');
    expect(toLogoDomain('https://www.OpenAI.com/chat')).toBe('www.openai.com');
    expect(toLogoDomain('javascript:alert(1)')).toBeNull();
    expect(toLogoDomain('not a domain')).toBeNull();
  });

  it('validateTool normalises logo and lets it be cleared', () => {
    const ok = validateTool({ name: 'Grok', url: 'https://grok.x.ai', logo: 'x.ai' });
    expect(ok.ok && ok.value.logo).toBe('x.ai');
    const fromUrl = validateTool({ logo: 'https://x.ai/' }, true);
    expect(fromUrl.ok && fromUrl.value.logo).toBe('x.ai');
    const cleared = validateTool({ logo: '' }, true);
    expect(cleared.ok && cleared.value.logo).toBeNull();
    expect(validateTool({ logo: 'bad value' }, true).ok).toBe(false);
  });
});

import { compactCount } from '@/lib/utils';

describe('compactCount (#43)', () => {
  it('formats real counts compactly', () => {
    expect(compactCount(37)).toBe('37');
    expect(compactCount(1200)).toBe('1.2K');
    expect(compactCount(2000)).toBe('2K');
    expect(compactCount(12_345)).toBe('12.3K');
  });
});

describe('pgArrayLiteral (#65)', () => {
  it('quotes the value as a single array element', async () => {
    const { pgArrayLiteral } = await import('@/lib/validate');
    expect(pgArrayLiteral('react')).toBe('{"react"}');
    expect(pgArrayLiteral('C++, Java')).toBe('{"C++, Java"}');
    expect(pgArrayLiteral('say "hi" {x}')).toBe('{"say \\"hi\\" {x}"}');
    expect(pgArrayLiteral('a\\b')).toBe('{"a\\\\b"}');   // one backslash in, escaped out
  });
});
