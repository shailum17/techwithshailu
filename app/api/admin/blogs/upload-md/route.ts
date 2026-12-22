/**
 * POST /api/admin/blogs/upload-md
 *
 * Accepts a multipart/form-data upload with a single field "file" containing
 * a .md file. Parses frontmatter + Markdown body, converts to HTML, and
 * upserts into the `blogs` Supabase table (keyed on `slug`).
 *
 * Auth: admin session or x-admin-key header.
 *
 * Returns:
 *   { slug, status: 'created' | 'updated', title, published }
 */

import { NextRequest, NextResponse } from 'next/server';
import matter from 'gray-matter';
import { marked } from 'marked';
import { supabaseAdmin } from '@/lib/supabase';
import { checkAdminAuth } from '@/lib/adminAuth';
import { BodyTooLarge, readBoundedBody } from '@/lib/boundedBody';
import { sanitizeBlogHtml } from '@/lib/sanitize';
import { resolvePublishedAt } from '@/lib/blogPublish';
import { isMissingColumnError, isSlug, safeHttpUrl } from '@/lib/validate';

/** Largest accepted .md file. Blog posts are text; 512 KB is generous. */
const MAX_MD_BYTES = 512 * 1024;

/**
 * gray-matter ships a JavaScript front-matter engine that runs `---js`
 * blocks through eval() — uploading a document must never execute it.
 * Only YAML front-matter is accepted, and the code-executing engines are
 * replaced with ones that throw, as a second layer.
 */
const ALLOWED_FRONTMATTER = new Set(['', 'yaml', 'yml']);
const refuse = () => { throw new Error('Only YAML front-matter is allowed'); };
const SAFE_MATTER_OPTIONS = {
  engines: { js: refuse, javascript: refuse, coffee: refuse, coffeescript: refuse, cson: refuse },
};

marked.setOptions({ gfm: true, breaks: false });

interface FrontMatter {
  title?: string;
  slug?: string;
  excerpt?: string;
  category?: string;
  tags?: string | string[];
  cover_url?: string;
  read_time?: string;
  published?: boolean;
  author?: string;
}

export async function POST(req: NextRequest) {
  const authError = await checkAdminAuth(req);
  if (authError) return authError;

  // ── 1. Parse multipart form ─────────────────────────────────
  let formData: FormData;
  try {
    // Allow bounded multipart framing in addition to the file itself.
    const bytes = await readBoundedBody(req, MAX_MD_BYTES + 16 * 1024);
    formData = await new Response(bytes, { headers: req.headers }).formData();
  } catch (err) {
    if (err instanceof BodyTooLarge) return NextResponse.json({ error: 'Upload too large' }, { status: 413 });
    return NextResponse.json({ error: 'Invalid form data' }, { status: 400 });
  }

  const file = formData.get('file');
  if (!file || typeof file === 'string') {
    return NextResponse.json({ error: 'No file uploaded. Send a .md file in the "file" field.' }, { status: 400 });
  }

  const fileName = (file as File).name ?? '';
  if (!/\.md$/i.test(fileName)) {
    return NextResponse.json({ error: 'Only .md files are accepted.' }, { status: 400 });
  }
  if ((file as File).size > MAX_MD_BYTES) {
    return NextResponse.json({ error: `File too large (max ${MAX_MD_BYTES / 1024} KB).` }, { status: 413 });
  }

  const raw = await (file as File).text();

  // ── 2. Parse frontmatter ────────────────────────────────────
  const lang = matter.language(raw).name.toLowerCase();
  if (!ALLOWED_FRONTMATTER.has(lang)) {
    return NextResponse.json({ error: 'Only YAML front-matter is allowed.' }, { status: 422 });
  }
  let data: FrontMatter;
  let mdBody: string;
  try {
    ({ data, content: mdBody } = matter(raw, SAFE_MATTER_OPTIONS) as unknown as { data: FrontMatter; content: string });
  } catch {
    return NextResponse.json({ error: 'Invalid front-matter (YAML only).' }, { status: 422 });
  }

  if (typeof data.title !== 'string' || !data.title.trim()) {
    return NextResponse.json({ error: 'Missing required frontmatter: title' }, { status: 422 });
  }
  if (!data.slug) {
    return NextResponse.json({ error: 'Missing required frontmatter: slug' }, { status: 422 });
  }
  if (!isSlug(data.slug)) {
    return NextResponse.json(
      { error: 'Invalid slug: use lowercase letters, digits and single hyphens (e.g. my-first-post)' },
      { status: 422 },
    );
  }
  let coverUrl = '';   // '' = not given in the front-matter
  if (data.cover_url !== undefined && data.cover_url !== null && data.cover_url !== '') {
    const safe = safeHttpUrl(data.cover_url);
    if (!safe) return NextResponse.json({ error: 'cover_url must be an http(s) URL' }, { status: 422 });
    coverUrl = safe;
  }

  // ── 3. Markdown → HTML (sanitized) ────────────────────────────
  let html: string;
  try {
    const rawHtml = await Promise.resolve(marked(mdBody));
    html = sanitizeBlogHtml(rawHtml);
  } catch (err) {
    console.error('[POST /api/admin/blogs/upload-md] markdown parse:', err);
    return NextResponse.json({ error: 'Markdown parse error' }, { status: 422 });
  }

  // ── 4. Optional text fields: strings (YAML numbers are converted) ──
  const text = (key: 'excerpt' | 'category' | 'read_time' | 'author', max: number): string | undefined | NextResponse => {
    const v = data[key] as unknown;
    if (v === undefined || v === null) return undefined;
    if (typeof v !== 'string' && typeof v !== 'number') {
      return NextResponse.json({ error: `${key} must be text` }, { status: 422 });
    }
    return String(v).trim().slice(0, max);
  };
  const excerpt  = text('excerpt', 2_000);
  const category = text('category', 100);
  const readTime = text('read_time', 50);
  const author   = text('author', 100);
  for (const v of [excerpt, category, readTime, author]) if (v instanceof NextResponse) return v;

  // ── 5. Normalise tags ───────────────────────────────────────
  let tags: string[] | undefined;
  if (Array.isArray(data.tags)) {
    tags = data.tags.map(t => String(t).trim()).filter(Boolean);
  } else if (typeof data.tags === 'string') {
    tags = data.tags.split(',').map(t => t.trim()).filter(Boolean);
  }

  if (data.published !== undefined && typeof data.published !== 'boolean') {
    return NextResponse.json({ error: 'published must be true or false' }, { status: 422 });
  }
  const now = new Date().toISOString();

  // ── 6. Check if slug already exists ────────────────────────
  const { data: existing, error: lookupError } = await supabaseAdmin
    .from('blogs')
    .select('id, published_at')
    .eq('slug', data.slug)
    .maybeSingle();
  if (lookupError) {
    console.error('[POST /api/admin/blogs/upload-md] slug lookup:', lookupError.message);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }

  const isUpdate = !!existing;
  const isPublished = data.published ?? (isUpdate ? undefined : false);

  // ── 7. Upsert — try with optional cols, fall back without them ──
  // On re-upload, fields the front-matter leaves out are not sent, so
  // values set in the admin panel (cover image, excerpt, author, tags) are
  // kept instead of being overwritten with blanks (#40). New posts get the
  // defaults.
  const optional = <T,>(value: T | undefined, fallback: T) =>
    value !== undefined ? value : isUpdate ? undefined : fallback;
  const basePayload: Record<string, unknown> = Object.fromEntries(Object.entries({
    title:        data.title.trim(),
    slug:         data.slug,
    excerpt:      optional(excerpt as string | undefined, ''),
    content:      html,
    cover_url:    optional(coverUrl || undefined, ''),
    author:       optional(author as string | undefined, 'Shailu'),
    tags:         optional(tags, [] as string[]),
    published:    isPublished,
    // Re-uploading an already-published post keeps its original date
    published_at: resolvePublishedAt(existing?.published_at, isPublished),
    updated_at:   now,
  }).filter(([, v]) => v !== undefined));

  // category / read_time are added by
  // supabase/migrations/20261124000000_schema_sync.sql; the fallback below
  // keeps uploads working on databases where it hasn't been applied yet.
  const extendedPayload = {
    ...basePayload,
    ...(category !== undefined ? { category } : {}),
    ...(readTime !== undefined ? { read_time: readTime } : {}),
  };

  let upserted: { id: string; slug: string; title: string; published: boolean } | null = null;

  // First attempt — with optional columns
  const { data: result1, error: error1 } = await supabaseAdmin
    .from('blogs')
    .upsert(extendedPayload, { onConflict: 'slug', ignoreDuplicates: false })
    .select('id, slug, title, published')
    .single();

  if (!error1) {
    upserted = result1;
  } else {
    // Only a genuinely missing column (migration not applied) triggers the
    // retry; other errors (constraint violations etc.) are reported as-is.
    if (isMissingColumnError(error1)) {
      const { data: result2, error: error2 } = await supabaseAdmin
        .from('blogs')
        .upsert(basePayload, { onConflict: 'slug', ignoreDuplicates: false })
        .select('id, slug, title, published')
        .single();

      if (error2) {
        console.error('[POST /api/admin/blogs/upload-md] fallback error:', error2.message);
        return NextResponse.json({ error: 'Database error' }, { status: 500 });
      }
      upserted = result2;
    } else {
      console.error('[POST /api/admin/blogs/upload-md]', error1.message);
      return NextResponse.json({ error: 'Database error' }, { status: 500 });
    }
  }

  if (!upserted) {
    return NextResponse.json({ error: 'Upsert returned no data' }, { status: 500 });
  }

  return NextResponse.json({
    status:    isUpdate ? 'updated' : 'created',
    slug:      upserted.slug,
    title:     upserted.title,
    published: upserted.published,
  }, { status: isUpdate ? 200 : 201 });
}
