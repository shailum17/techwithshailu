'use client';

/**
 * Last-resort boundary for errors in the root layout itself. It replaces
 * the whole document, so it brings its own <html>/<body> and inline styles.
 */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
                     background: '#080808', color: '#F0F0F0', fontFamily: 'system-ui, sans-serif' }}>
        <div style={{ textAlign: 'center', padding: 16 }}>
          <h1 style={{ fontSize: 20, marginBottom: 8 }}>Something went wrong</h1>
          <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.5)', marginBottom: 20 }}>Please try again in a moment.</p>
          <button onClick={reset} style={{ background: '#A8E63D', color: '#000', border: 0, borderRadius: 10,
                                           padding: '8px 20px', fontWeight: 600, cursor: 'pointer' }}>
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
