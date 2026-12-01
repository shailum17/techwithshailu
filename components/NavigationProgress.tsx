'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { isInAppNavigation } from '@/lib/navigation';

/**
 * Slim top-of-page progress bar (YouTube / GitHub style).
 * Shows immediately when the route starts changing, disappears once the new
 * page has rendered.
 */
export default function NavigationProgress() {
  const pathname      = usePathname();
  const searchParams  = useSearchParams();

  const [loading, setLoading]   = useState(false);
  const [progress, setProgress] = useState(0);

  // Track the current route so we can detect a change
  const currentRoute = useRef(`${pathname}?${searchParams}`);

  // Every pending timer, so finishing cancels all of them (cancelling only
  // the last one let earlier ticks move the bar backwards after 100%)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  // Only refs and state setters inside, so these never change identity
  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  const startProgress = useCallback(() => {
    clearTimers();
    setLoading(true);
    setProgress(10);

    // Stagger incremental bumps: fast at first, slow as it approaches 90%
    const steps = [20, 40, 60, 75, 85, 92];
    steps.forEach((target, i) => {
      timers.current.push(setTimeout(() => setProgress(target), (i + 1) * 220));
    });
  }, [clearTimers]);

  const finishProgress = useCallback(() => {
    clearTimers();
    setProgress(100);
    // Hide bar after the fill animation completes
    timers.current.push(setTimeout(() => {
      setLoading(false);
      setProgress(0);
    }, 400));
  }, [clearTimers]);

  useEffect(() => clearTimers, [clearTimers]);

  // Detect navigation start by intercepting link clicks
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      const link = (e.target as HTMLElement | null)?.closest?.('a');
      if (!link) return;
      // Only clicks that navigate this tab within the site; a Ctrl/Cmd-click
      // (new tab), target=_blank, download or mailto: never changes this
      // page's route, so the bar would stay stuck (#48)
      const inApp = isInAppNavigation({
        href:     link.getAttribute('href'),
        target:   link.getAttribute('target') ?? '',
        download: link.hasAttribute('download'),
        button:   e.button,
        metaKey:  e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey,
      }, window.location.href);
      if (inApp) startProgress();
    }

    document.addEventListener('click', handleClick);
    return () => document.removeEventListener('click', handleClick);
  }, [startProgress]);

  // Detect navigation completion (pathname changed → new page rendered)
  useEffect(() => {
    const newRoute = `${pathname}?${searchParams}`;
    if (newRoute !== currentRoute.current) {
      currentRoute.current = newRoute;
      finishProgress();
    }
  }, [pathname, searchParams, finishProgress]);

  return (
    <AnimatePresence>
      {loading && (
        <motion.div
          key="nav-progress"
          className="fixed top-0 left-0 right-0 z-[9999] pointer-events-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
        >
          {/* Track */}
          <div className="w-full h-[3px]" style={{ background: 'rgba(168,230,61,0.12)' }} />

          {/* Fill */}
          <motion.div
            className="absolute top-0 left-0 h-[3px] rounded-r-full"
            style={{
              width: `${progress}%`,
              background: 'linear-gradient(90deg, #A8E63D 0%, #c5f565 100%)',
              boxShadow: '0 0 10px rgba(168,230,61,0.7), 0 0 4px rgba(168,230,61,0.4)',
            }}
            animate={{ width: `${progress}%` }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
          />

          {/* Glowing tip */}
          <motion.div
            className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full"
            style={{
              left: `${progress}%`,
              transform: 'translateX(-50%) translateY(-50%)',
              background: '#A8E63D',
              boxShadow: '0 0 8px 2px rgba(168,230,61,0.8)',
            }}
            animate={{ left: `${progress}%` }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
