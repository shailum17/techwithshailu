import { NextRequest, NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/admin/cloudinary-sign/route';
import { checkAdminAuth } from '@/lib/adminAuth';

vi.mock('@/lib/adminAuth', () => ({ checkAdminAuth: vi.fn() }));

function signUpload() {
  return POST(new NextRequest('http://localhost/api/admin/cloudinary-sign', { method: 'POST' }));
}

describe('POST /api/admin/cloudinary-sign', () => {
  beforeEach(() => {
    vi.mocked(checkAdminAuth).mockResolvedValue(null);
    vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', 'test-cloud');
    vi.stubEnv('CLOUDINARY_API_KEY', 'test-key');
    vi.stubEnv('CLOUDINARY_API_SECRET', 'test-secret');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('signs the format restrictions, folder and timestamp with SHA-256', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1700000000123);
    const response = await signUpload();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      cloudName: 'test-cloud',
      apiKey: 'test-key',
      timestamp: 1700000000,
      folder: 'techwithshailu',
      allowedFormats: 'jpg,jpeg,png,webp,gif,avif',
      // Independently computed from the sorted upload parameters and test secret.
      signature: 'fbe891976d6d39885f0c963b776b3b5e383909443b5574b591f8cb28513d106d',
    });
  });

  it('returns the admin auth error without signing the upload', async () => {
    const denied = NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    vi.mocked(checkAdminAuth).mockResolvedValueOnce(denied);
    expect(await signUpload()).toBe(denied);
  });
});
