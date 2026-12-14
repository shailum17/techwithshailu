export type ToolSort = 'popular' | 'newest' | 'az';

interface SortableTool {
  id: string;
  created_at: string;
  name: string;
  votes: number;
}

function createdAt(tool: SortableTool) {
  const time = Date.parse(tool.created_at);
  return Number.isFinite(time) ? time : -Infinity;
}

export function compareTools(a: SortableTool, b: SortableTool, sort: ToolSort): number {
  if (sort === 'az') return a.name.localeCompare(b.name);
  if (sort === 'newest') return createdAt(b) - createdAt(a) || a.id.localeCompare(b.id);
  return (b.votes ?? 0) - (a.votes ?? 0);
}
