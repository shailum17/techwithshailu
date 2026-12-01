import { describe, it, expect } from 'vitest';
import { isInAppNavigation, type LinkClick } from '@/lib/navigation';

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
