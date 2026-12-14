import { notFound } from 'next/navigation';
import { getPublishedPost } from '@/lib/data/blog';

/**
 * Checks the post exists *before* the page's loading.tsx boundary starts
 * streaming, so a missing post gets a real HTTP 404 instead of the
 * not-found page with status 200. getPublishedPost is wrapped in React
 * `cache`, so the page reuses this query.
 */
export default async function BlogPostLayout(
  { children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!(await getPublishedPost(slug))) notFound();
  return children;
}
