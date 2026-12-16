import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import ImageUpload from '@/components/ImageUpload';

function preview(value: string) {
  return renderToStaticMarkup(createElement(ImageUpload, { value, onChange: vi.fn() }));
}

it.each(['data:,image', 'javascript:void(0)', 'file:///logo.png', '//example.org/logo.png', 'not a URL'])(
  'does not render a preview or preload for %s',
  value => {
    const html = preview(value);
    expect(html).not.toContain('<img');
    expect(html).not.toContain('rel="preload"');
    expect(html).toContain('Invalid URL');
    expect(html).toContain('Remove image');
  },
);

it.each(['http', 'https'])('previews normalized %s image URLs and preserves query parameters', scheme => {
  const html = preview(` ${scheme}://EXAMPLE.org/my logo.png?w=80&h=40 `);
  expect(html).toContain(`<img src="${scheme}://example.org/my%20logo.png?w=80&amp;h=40"`);
});

it('shows a neutral placeholder when the image field is empty', () => {
  const html = preview('');
  expect(html).not.toContain('<img');
  expect(html).not.toContain('Invalid URL');
  expect(html).not.toContain('Remove image');
});
