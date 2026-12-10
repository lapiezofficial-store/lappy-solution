import { NextResponse } from 'next/server';
import { uploadToCloudinary, uploadBufferToCloudinary, cleanupUnreferencedCloudinaryUrls } from '@/lib/cloudinary';
import { hasAdminSession } from '@/lib/adminAuth';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: 'Unauthorized. Please login as admin.' }, { status: 401 });
  }

  try {
    const contentType = request.headers.get('content-type') || '';

    // Case 1: FormData (File upload from input)
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file') as File | null;
      const folder = (formData.get('folder') as string) || 'products';

      if (!file) {
        return NextResponse.json({ error: 'No file provided in form data' }, { status: 400 });
      }

      const bytes = await file.arrayBuffer();
      const buffer = Buffer.from(bytes);

      const uploadResult = await uploadBufferToCloudinary(buffer, folder);

      return NextResponse.json({
        success: true,
        url: uploadResult.url,
        publicId: uploadResult.publicId,
        format: uploadResult.format,
        bytes: uploadResult.bytes,
      });
    }

    // Case 2: JSON Payload (base64 string or remote URL)
    const body = await request.json();
    const { image, file, folder = 'products' } = body;
    const targetImage = image || file;

    if (!targetImage || typeof targetImage !== 'string') {
      return NextResponse.json({ error: 'Valid image base64 or URL is required' }, { status: 400 });
    }

    const uploadResult = await uploadToCloudinary(targetImage, folder);

    return NextResponse.json({
      success: true,
      url: uploadResult.url,
      publicId: uploadResult.publicId,
      format: uploadResult.format,
      bytes: uploadResult.bytes,
    });
  } catch {
    console.error('Image upload failed');
    return NextResponse.json(
      { error: 'Failed to upload image to Cloudinary' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: 'Unauthorized. Please login as admin.' }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const candidateUrls: string[] = [];
    if (typeof body?.url === 'string' && body.url.trim()) {
      candidateUrls.push(body.url.trim());
    }
    if (Array.isArray(body?.urls)) {
      for (const u of body.urls) {
        if (typeof u === 'string' && u.trim()) candidateUrls.push(u.trim());
      }
    }

    if (candidateUrls.length === 0) {
      return NextResponse.json({ error: 'At least one Cloudinary URL is required' }, { status: 400 });
    }

    const result = await cleanupUnreferencedCloudinaryUrls(candidateUrls);
    return NextResponse.json({
      success: true,
      deletedCount: result.deleted.length,
      deleted: result.deleted,
      skipped: result.skipped,
    });
  } catch {
    return NextResponse.json({ error: 'Failed to delete image from Cloudinary' }, { status: 500 });
  }
}
