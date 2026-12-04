import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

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

    let claim = await prisma.warrantyClaim.findUnique({
      where: { claimId: cleanKey },
      select: {
        claimId: true,
        billDocumentUrl: true,
        devicePhotoUrl: true,
      },
    });

    if (!claim) {
      const auth = hasManagerOrAdminSession(request);
      if (auth.authorized) {
        claim = await prisma.warrantyClaim.findUnique({
          where: { id: cleanKey },
          select: {
            claimId: true,
            billDocumentUrl: true,
            devicePhotoUrl: true,
          },
        });
      }
    }

    if (!claim) {
      return NextResponse.json({ error: 'Warranty claim not found' }, { status: 404 });
    }

    const docUrl = type === 'device' ? claim.devicePhotoUrl : claim.billDocumentUrl;
    if (!docUrl) {
      return NextResponse.json({ error: 'Document not attached to this claim' }, { status: 404 });
    }

    if (docUrl.startsWith('http://') || docUrl.startsWith('https://')) {
      return NextResponse.redirect(docUrl);
    }

    if (docUrl.startsWith('data:')) {
      const commaIdx = docUrl.indexOf(',');
      if (commaIdx === -1) {
        return NextResponse.json({ error: 'Invalid stored document format' }, { status: 422 });
      }
      const header = docUrl.slice(0, commaIdx);
      const base64Data = docUrl.slice(commaIdx + 1);
      const mimeMatch = header.match(/^data:([^;]+);/i);
      let mime = mimeMatch ? mimeMatch[1].toLowerCase() : 'application/octet-stream';
      if (base64Data.startsWith('JVBERi')) {
        mime = 'application/pdf';
      }

      const buffer = Buffer.from(base64Data, 'base64');
      const ext = mime.includes('pdf')
        ? 'pdf'
        : mime.includes('png')
        ? 'png'
        : mime.includes('webp')
        ? 'webp'
        : 'jpg';
      const safeFilename = `${claim.claimId}-${type}.${ext}`;
      const disposition = download ? 'attachment' : 'inline';

      return new NextResponse(buffer, {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Content-Length': String(buffer.length),
          'Content-Disposition': `${disposition}; filename="${safeFilename}"`,
          'Cache-Control': 'private, max-age=300',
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
