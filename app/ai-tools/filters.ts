import type { ToolSort } from './sort';

export const CATEGORIES = [
  'Chatbots', 'Coding', 'Writing', 'Image', 'Video', 'Audio',
  'Presentations', 'Emails', 'Spreadsheet', 'Meetings',
  'Workflows', 'Scheduling', 'Graphic Design', 'Knowledge',
  'Research', 'Agent', 'Career & Resume',
] as const;

export interface ToolFilters {
  category: typeof CATEGORIES[number] | 'All';
  pricing: 'All' | 'Free' | 'Paid';
  sort: ToolSort;
  q: string;
}

export function readToolFilters(params: Pick<URLSearchParams, 'get'> | null): ToolFilters {
  const category = params?.get('category')?.toLowerCase();
  const pricing = params?.get('pricing')?.toLowerCase();
  const sort = params?.get('sort');
  return {
    category: CATEGORIES.find(name => name.toLowerCase() === category) ?? 'All',
    pricing: pricing === 'free' ? 'Free' : pricing === 'paid' ? 'Paid' : 'All',
    sort: sort === 'az' || sort === 'newest' ? sort : 'popular',
    q: params?.get('q') ?? '',
  };
}

export function toolFiltersUrl(href: string, changes: Partial<ToolFilters>) {
  const url = new URL(href);
  const params = url.searchParams;
  const next = { ...readToolFilters(params), ...changes };
  const values = {
    category: next.category === 'All' ? '' : next.category,
    pricing: next.pricing === 'All' ? '' : next.pricing.toLowerCase(),
    sort: next.sort === 'popular' ? '' : next.sort,
    q: next.q,
  };
  for (const [key, value] of Object.entries(values)) {
    if (value) params.set(key, value);
    else params.delete(key);
  }
  return url.href;
}
