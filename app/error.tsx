'use client';

import { useEffect } from 'react';
import Link from 'next/link';

/**
 * Error boundary for every page below the root layout: keeps the navbar
 * and footer and offers a retry instead of Next's bare default screen.
 */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('[page error]', error.digest ?? '', error.message);
  }, [error]);

  return (
    <div className="pt-20 min-h-[70vh] flex items-center justify-center px-4" style={{ background: '#080808' }}>
      <div className="text-center max-w-md">
        <h1 className="font-poppins font-semibold text-xl text-white mb-2">Something went wrong</h1>
        <p className="text-sm text-white/50 mb-6">
          This page couldn&apos;t load. It&apos;s usually temporary — try again in a moment.
        </p>
        <div className="flex gap-3 justify-center flex-wrap">
          <button onClick={reset} className="btn-lime text-sm py-2 px-5">Try again</button>
          <Link href="/" className="text-sm py-2 px-5 rounded-xl text-white/70 hover:text-white"
                style={{ border: '1px solid rgba(255,255,255,0.15)' }}>
            Go home
          </Link>
        </div>
        {error.digest && <p className="text-xs text-white/25 mt-6">Error ID: {error.digest}</p>}
      </div>
    </div>
  );
}
