import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Page not found' };

/** Site-wide 404, rendered inside the normal navbar/footer shell. */
export default function NotFound() {
  return (
    <div className="pt-20 min-h-[70vh] flex items-center justify-center px-4" style={{ background: '#080808' }}>
      <div className="text-center max-w-md">
        <p className="font-poppins font-bold text-6xl text-lime mb-3">404</p>
        <h1 className="font-poppins font-semibold text-xl text-white mb-2">This page doesn&apos;t exist</h1>
        <p className="text-sm text-white/50 mb-6">
          The link may be old or mistyped. Try the jobs board or the resources hub instead.
        </p>
        <div className="flex gap-3 justify-center flex-wrap">
          <Link href="/" className="btn-lime text-sm py-2 px-5">Go home</Link>
          <Link href="/jobs" className="text-sm py-2 px-5 rounded-xl text-white/70 hover:text-white"
                style={{ border: '1px solid rgba(255,255,255,0.15)' }}>
            Browse jobs
          </Link>
        </div>
      </div>
    </div>
  );
}
