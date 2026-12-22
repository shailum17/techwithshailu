import type { NextRequest } from 'next/server';
import { adminListing } from '@/lib/adminListing';

export async function GET(req: NextRequest) {
  return adminListing(req, 'pending_jobs');
}
