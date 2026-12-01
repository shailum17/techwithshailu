export function cn(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(' ');
}

/** Compact count for badges: 950 → "950", 1200 → "1.2K", 2000 → "2K". */
export function compactCount(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0';
  if (n < 1000) return String(Math.floor(n));
  return `${(Math.floor(n / 100) / 10).toFixed(1).replace(/\.0$/, '')}K`;
}
