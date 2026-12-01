'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/**
 * VisitorPing — mounts once per session and increments the visitor count.
 * Uses sessionStorage so refreshing the same tab does NOT re-count,
 * but opening a new tab / new browser session DOES count.
 * The admin panel is not counted (#58). Renders nothing visible.
 */
export default function VisitorPing() {
  const pathname = usePathname();
  const isAdmin = pathname?.startsWith('/admin') ?? false;

  useEffect(() => {
    if (isAdmin) return;
    const SESSION_KEY = 'tws_visited';
    try {
      if (sessionStorage.getItem(SESSION_KEY)) return; // already counted this session
      sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      return; // storage blocked: skip rather than count on every page view
    }

    fetch('/api/visitors', { method: 'POST' }).catch(() => {
      // silent — never break the page if the counter fails
    });
  }, [isAdmin]);

  return null;
}
