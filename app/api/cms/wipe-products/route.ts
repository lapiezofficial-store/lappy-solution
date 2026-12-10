import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasAdminSession } from '@/lib/adminAuth';
import { invalidateInitCache } from '@/app/api/cms/init/route';
import { isSameOriginRequest, csrfForbiddenResponse } from '@/lib/security';
import { cleanupUnreferencedCloudinaryUrls } from '@/lib/cloudinary';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function performWipe() {
  const existing = await prisma.product.findMany({ select: { id: true, image: true } });
  const result = await prisma.product.deleteMany({});
  await cleanupUnreferencedCloudinaryUrls(
    existing.map((p) => p.image),
    { productIds: existing.map((p) => p.id) }
  ).catch(() => {});
  invalidateInitCache();
  return result.count;
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const count = await performWipe();
    return NextResponse.json({
      success: true,
      deletedCount: count,
      message: `Successfully wiped ${count} products from database!`,
    });
  } catch (err) {
    console.error('Error wiping products from database:', err);
    return NextResponse.json({ error: 'Failed to wipe products' }, { status: 500 });
  }
}
