import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authorizeClaimOwner } from '@/lib/customerAuth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const ALLOWED_DOCUMENT_HOST = 'res.cloudinary.com';

function detectMagicMime(buf: Buffer): 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' | null {
  if (buf.length < 5) return null;
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  const gifHdr = buf.subarray(0, 6).toString('ascii');
  if (gifHdr === 'GIF87a' || gifHdr === 'GIF89a') return 'image/gif';
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ claimId: string }> }
) {
  try {
    const { claimId } = await context.params;
    const cleanKey = decodeURIComponent(claimId || '').trim();
    if (!cleanKey) {
      return NextResponse.json({ error: 'Missing claimId' }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') === 'device' ? 'device' : 'bill';
    const download = searchParams.get('download') === '1';

    const selectFields = {
      claimId: true,
      orderId: true,
      customerPhone: true,
      customerEmail: true,
      billDocumentUrl: true,
      devicePhotoUrl: true,
    };

    let claim = await prisma.warrantyClaim.findUnique({
      where: { claimId: cleanKey },
      select: selectFields,
    });

    if (!claim) {
      claim = await prisma.warrantyClaim.findUnique({
        where: { id: cleanKey },
        select: selectFields,
      });
    }

    if (!claim) {
      return NextResponse.json({ error: 'Warranty claim not found' }, { status: 404 });
    }

    const ownership = authorizeClaimOwner(request, claim);
    if (!ownership.authorized) {
      return NextResponse.json(
        { error: 'Unauthorized to access this warranty document.' },
        { status: ownership.hasAnyCredentials ? 403 : 401 }
      );
    }

    const docUrl = type === 'device' ? claim.devicePhotoUrl : claim.billDocumentUrl;
    if (!docUrl) {
      return NextResponse.json({ error: 'Document not attached to this claim' }, { status: 404 });
    }

    if (docUrl.startsWith('https://')) {
      try {
        const parsed = new URL(docUrl);
        if (parsed.hostname === ALLOWED_DOCUMENT_HOST) {
          return NextResponse.redirect(docUrl);
        }
      } catch {
        // reject invalid URL below
      }
      return NextResponse.json({ error: 'Untrusted external document host' }, { status: 403 });
    }

    if (docUrl.startsWith('data:')) {
      const commaIdx = docUrl.indexOf(',');
      if (commaIdx === -1) {
        return NextResponse.json({ error: 'Invalid stored document format' }, { status: 422 });
      }
      const base64Data = docUrl.slice(commaIdx + 1);
      const buffer = Buffer.from(base64Data, 'base64');
      const detectedMime = detectMagicMime(buffer);
      const canPreview = Boolean(detectedMime);
      const mime = detectedMime || 'application/octet-stream';
      const ext = mime === 'application/pdf'
        ? 'pdf'
        : mime === 'image/png'
        ? 'png'
        : mime === 'image/jpeg'
        ? 'jpg'
        : mime === 'image/webp'
        ? 'webp'
        : mime === 'image/gif'
        ? 'gif'
        : 'bin';
      const safeFilename = `${claim.claimId}-${type}.${ext}`;
      const disposition = download || !canPreview ? 'attachment' : 'inline';

      return new NextResponse(buffer, {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Content-Length': String(buffer.length),
          'Content-Disposition': `${disposition}; filename="${safeFilename}"`,
          'Cache-Control': 'private, no-store',
          'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    return NextResponse.json({ error: 'Unsupported document URL' }, { status: 422 });
  } catch (error) {
    console.error('Error serving warranty document:', error);
    return NextResponse.json({ error: 'Failed to load warranty document' }, { status: 500 });
  }
}
