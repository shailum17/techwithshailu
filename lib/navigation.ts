/**
 * lib/navigation.ts
 *
 * Decides whether a link click is an in-app navigation of this tab, for
 * the top progress bar (components/NavigationProgress.tsx). Pure so it can
 * be unit-tested.
 */

export interface LinkClick {
  href: string | null;
  /** The link's target attribute ('' when absent). */
  target: string;
  /** True when the link has a download attribute. */
  download: boolean;
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/**
 * True only when the click will navigate *this tab* to a different page of
 * this site. New-tab clicks (Ctrl/Cmd/Shift/middle, target=_blank),
 * downloads, other schemes (mailto:, tel:), other origins, hash links and
 * links to the current URL return false — the bar would otherwise start
 * and never finish, because this page's route never changes.
 */
export function isInAppNavigation(click: LinkClick, currentUrl: string): boolean {
  const { href } = click;
  if (!href || href.startsWith('#')) return false;
  if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return false;
  if (click.target && click.target !== '_self') return false;
  if (click.download) return false;

  let next: URL;
  let current: URL;
  try {
    current = new URL(currentUrl);
    next = new URL(href, current);
  } catch {
    return false;
  }
  if (next.origin !== current.origin) return false;
  // Same page (possibly a different #hash): no route change will happen
  return next.pathname !== current.pathname || next.search !== current.search;
}
