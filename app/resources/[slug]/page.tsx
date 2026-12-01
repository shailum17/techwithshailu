import { notFound, permanentRedirect } from 'next/navigation';
import { getRoadmapCategory } from '@/lib/roadmaps';

/**
 * Legacy URL: /resources/<roadmap-slug>
 *
 * Roadmaps now live at /resources/roadmaps/<slug> (data from Supabase via
 * lib/roadmaps.ts), so old links and search-engine entries are redirected
 * there. Only slugs that are real roadmaps redirect: anything else is a
 * 404 here, instead of a permanent (browser-cached) 308 to a page that
 * 404s anyway (#53). Static siblings such as /resources/cheat-sheets take
 * precedence over this dynamic segment and are unaffected.
 */
export default async function LegacyRoadmapRedirect(
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!(await getRoadmapCategory(slug))) notFound();
  permanentRedirect(`/resources/roadmaps/${encodeURIComponent(slug)}`);
}
