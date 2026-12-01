/**
 * lib/previewDoc.ts
 *
 * Full HTML document for the admin blog preview. It is rendered in an
 * <iframe sandbox=""> (no allow-scripts, no allow-same-origin), so pasted
 * markup can't run script or reach the admin session. The meta CSP is a
 * second layer. Final sanitization still happens on the server on save.
 */

const PREVIEW_CSP = "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'";

const PREVIEW_STYLES = `
  body { margin: 0; padding: 12px 14px; background: #121212; color: rgba(255,255,255,0.8);
         font: 13px/1.65 system-ui, -apple-system, 'Segoe UI', sans-serif; }
  h1, h2, h3, h4 { color: #fff; line-height: 1.3; margin: 1.2em 0 0.5em; }
  a { color: #A8E63D; }
  img { max-width: 100%; height: auto; border-radius: 8px; }
  pre { background: #0a0a0a; padding: 10px; border-radius: 8px; overflow-x: auto; }
  code { font-family: ui-monospace, monospace; font-size: 12px; }
  blockquote { border-left: 3px solid #A8E63D; margin: 0; padding-left: 12px; color: rgba(255,255,255,0.6); }
  table { border-collapse: collapse; } th, td { border: 1px solid rgba(255,255,255,0.15); padding: 4px 8px; }
  .empty { color: rgba(255,255,255,0.25); }
`;

export function previewDocument(contentHtml: string): string {
  const body = contentHtml.trim() ? contentHtml : '<p class="empty">Nothing to preview yet…</p>';
  return `<!doctype html><html><head><meta charset="utf-8">` +
    `<meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}">` +
    `<style>${PREVIEW_STYLES}</style></head><body>${body}</body></html>`;
}
