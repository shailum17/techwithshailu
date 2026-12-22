/**
 * app/api/admin/jobs/approve/route.ts
 *
 * POST /api/admin/jobs/approve
 * Body: { jobId: string, overrides?: Partial<Job> }
 *
 * Admin edits fields in the drawer, then this moves the job
 * from pending_jobs → jobs (live) applying any overrides.
 *
 * Requires 20261222000000_reviewed_job_approval.sql. The RPC locks the pending
 * row and validates the effective URL and date before publishing.
 */

import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { checkAdminAuth } from '@/lib/adminAuth';
import { isUuid, pick, validateJob } from '@/lib/validate';
import { todayInIndia } from '@/lib/jobPipeline';

const OVERRIDE_FIELDS = [
  'title', 'company', 'location', 'type', 'salary', 'apply_link', 'description',
  'tags', 'deadline', 'batch_year', 'is_featured',
] as const;

type Overrides = Partial<Record<(typeof OVERRIDE_FIELDS)[number], unknown>>;

/**
 * Validates admin overrides with the same rules as job create/update
 * (type, dates, URLs, tags…). Normalises in place; returns an error or null.
 * A cleared salary is allowed. A cleared application URL blocks publication.
 */
function validateOverrides(o: Overrides): string | null {
  const checked = validateJob(o as Record<string, unknown>, true);
  if (!checked.ok) return checked.error;
  if (checked.value.apply_link === null) return 'apply_link must be an http(s) URL';
  Object.assign(o, checked.value);
  return null;
}

/**
 * The deadline the published job would have: the admin's override, else
 * the pending row's. Returns an error response when it has already passed
 * (India date) — such a job would be published and immediately hidden.
 */
async function rejectPastDeadline(jobId: string, overrides: Overrides): Promise<NextResponse | null> {
  let deadline: string | null = typeof overrides.deadline === 'string' ? overrides.deadline : null;
  if (deadline === null) {
    const { data, error } = await supabaseAdmin
      .from('pending_jobs').select('deadline').eq('id', jobId).maybeSingle();
    if (error) return NextResponse.json({ error: 'Could not check the deadline' }, { status: 503 });
    if (!data) return NextResponse.json({ error: 'Pending job not found' }, { status: 404 });
    deadline = typeof data.deadline === 'string' ? data.deadline.slice(0, 10) : null;
  }
  const today = todayInIndia();
  if (deadline && deadline < today) {
    return NextResponse.json(
      { error: `This job's deadline (${deadline}) has passed. Set a new deadline to publish it.`, deadline },
      { status: 409 },
    );
  }
  return null;
}

export async function POST(req: NextRequest) {
  const authError = await checkAdminAuth(req);
  if (authError) return authError;

  let body: { jobId?: unknown; overrides?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      (body.overrides !== undefined && (!body.overrides || typeof body.overrides !== 'object' || Array.isArray(body.overrides)))) {
    return NextResponse.json({ error: 'Expected an object with a jobId and optional overrides' }, { status: 400 });
  }
  const jobId = typeof body.jobId === 'string' ? body.jobId : '';
  if (!isUuid(jobId)) {
    return NextResponse.json({ error: 'jobId is required' }, { status: 400 });
  }

  const overrides: Overrides = pick(body.overrides, OVERRIDE_FIELDS);
  const invalid = validateOverrides(overrides);
  if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });

  try {
    const expired = await rejectPastDeadline(jobId, overrides);
    if (expired) return expired;

    const { data: newId, error } = await supabaseAdmin.rpc('approve_pending_job', {
      p_id:        jobId,
      p_overrides: overrides,
    });

    if (error) {
      // P0002 = raised by the function when the pending row doesn't exist
      if (error.code === 'P0002') {
        return NextResponse.json({ error: 'Pending job not found' }, { status: 404 });
      }
      if (error.code === 'P4001') {
        return NextResponse.json({ error: 'A valid application link is required' }, { status: 400 });
      }
      if (error.code === 'P4002') {
        return NextResponse.json({ error: 'Deadline has passed. Set a new deadline.' }, { status: 409 });
      }
      console.error('[approve] rpc error:', error.code, error.message);
      return NextResponse.json({ error: 'Failed to publish job' }, { status: 503 });
    }

    if (!newId) return NextResponse.json({ error: 'Approval was not confirmed' }, { status: 503 });
    return NextResponse.json({ success: true, id: newId });
  } catch (err) {
    console.error('[POST /api/admin/jobs/approve]', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
