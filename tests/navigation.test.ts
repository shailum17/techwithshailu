import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import Navbar from '@/components/Navbar';
import { isInAppNavigation, type LinkClick } from '@/lib/navigation';

vi.mock('next/navigation', () => ({ usePathname: () => '/jobs' }));

it('links the collapsed navigation buttons to distinct, inactive panels before hydration (FE-08)', () => {
  const html = renderToStaticMarkup(createElement(Navbar));
  const buttons = html.match(/<button\b[^>]*>/g) ?? [];
  for (const id of ['desktop-resources', 'mobile-menu']) {
    const controls = buttons.filter(button => button.includes(`aria-controls="${id}"`));
    expect(controls).toHaveLength(1);
    expect(controls[0]).toContain('aria-expanded="false"');
    expect(html).toContain(`<div id="${id}" inert="">`);
  }
});

const here = 'https://techwithshailu.in/jobs?type=Internship';
const click = (over: Partial<LinkClick>): LinkClick => ({
  href: '/blog', target: '', download: false, button: 0,
  metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...over,
});

describe('isInAppNavigation (#48)', () => {
  it('starts for a plain click on an internal link', () => {
    expect(isInAppNavigation(click({}), here)).toBe(true);
    expect(isInAppNavigation(click({ href: '/jobs?type=Job' }), here)).toBe(true);
  });

  it('ignores clicks that open a new tab or window', () => {
    for (const k of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey'] as const) {
      expect(isInAppNavigation(click({ [k]: true }), here)).toBe(false);
    }
    expect(isInAppNavigation(click({ button: 1 }), here)).toBe(false);
    expect(isInAppNavigation(click({ target: '_blank' }), here)).toBe(false);
  });

  it('ignores downloads, other schemes, other origins and hash links', () => {
    expect(isInAppNavigation(click({ download: true }), here)).toBe(false);
    expect(isInAppNavigation(click({ href: 'mailto:hi@example.com' }), here)).toBe(false);
    expect(isInAppNavigation(click({ href: 'tel:+911234' }), here)).toBe(false);
    expect(isInAppNavigation(click({ href: 'https://t.me/x' }), here)).toBe(false);
    expect(isInAppNavigation(click({ href: '#top' }), here)).toBe(false);
    expect(isInAppNavigation(click({ href: null }), here)).toBe(false);
  });

  it('ignores links to the current page', () => {
    expect(isInAppNavigation(click({ href: '/jobs?type=Internship' }), here)).toBe(false);
    expect(isInAppNavigation(click({ href: '/jobs?type=Internship#list' }), here)).toBe(false);
  });
});
