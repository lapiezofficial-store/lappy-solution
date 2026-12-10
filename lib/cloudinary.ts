import { v2 as cloudinary } from 'cloudinary';

function configureCloudinary(): void {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Image uploads are not configured');
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
}

export interface CloudinaryUploadResult {
  url: string;
  publicId: string;
  format: string;
  width: number;
  height: number;
  bytes: number;
}

/**
 * Uploads a base64 data URI, image buffer, or remote URL to Cloudinary
 */
export async function uploadToCloudinary(
  fileData: string,
  folder: string = 'lapiez-products'
): Promise<CloudinaryUploadResult> {
  configureCloudinary();

  try {
    const result = await cloudinary.uploader.upload(fileData, {
      folder: `lapiez/${folder}`,
      resource_type: 'image',
      transformation: [
        { quality: 'auto:good' },
        { fetch_format: 'auto' }
      ]
    });

    return {
      url: result.secure_url,
      publicId: result.public_id,
      format: result.format,
      width: result.width,
      height: result.height,
      bytes: result.bytes,
    };
  } catch {
    console.error('Cloudinary upload failure');
    throw new Error('Failed to upload image to Cloudinary');
  }
}

/**
 * Uploads a raw Buffer directly to Cloudinary via upload_stream for lowest latency and zero base64 bloat
 */
export async function uploadBufferToCloudinary(
  buffer: Buffer,
  folder: string = 'lapiez-products'
): Promise<CloudinaryUploadResult> {
  configureCloudinary();

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `lapiez/${folder}`,
        resource_type: 'image',
        transformation: [
          { quality: 'auto:good' },
          { fetch_format: 'auto' }
        ]
      },
      (error, result) => {
        if (error || !result) {
          console.error('Cloudinary upload stream failed');
          reject(new Error('Failed to upload image buffer to Cloudinary'));
        } else {
          resolve({
            url: result.secure_url,
            publicId: result.public_id,
            format: result.format,
            width: result.width,
            height: result.height,
            bytes: result.bytes,
          });
        }
      }
    );
    stream.end(buffer);
  });
}

export function extractCloudinaryUrls(
  raw: string | Array<string | null | undefined> | null | undefined
): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : [raw];
  const collected: string[] = [];

  for (const item of items) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;

    if (trimmed.includes('|||')) {
      for (const part of trimmed.split('|||')) {
        const clean = part.trim();
        if (clean) collected.push(clean);
      }
    } else if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          for (const part of parsed) {
            if (typeof part === 'string' && part.trim()) collected.push(part.trim());
          }
          continue;
        }
      } catch {
        // Ignore malformed JSON array strings
      }
      collected.push(trimmed);
    } else {
      collected.push(trimmed);
    }
  }

  return Array.from(
    new Set(
      collected.filter((u) => /^https?:\/\/res\.cloudinary\.com\//i.test(u) && u.includes('/upload/'))
    )
  );
}

export function extractCloudinaryPublicId(urlOrId: string): string | null {
  if (!urlOrId || typeof urlOrId !== 'string') return null;
  const trimmed = urlOrId.trim();
  if (!trimmed) return null;

  if (!/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/^\/+/, '').replace(/\.[a-z0-9]{2,6}$/i, '') || null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.toLowerCase() !== 'res.cloudinary.com') return null;

    const configuredCloud = (process.env.CLOUDINARY_CLOUD_NAME || process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || '').trim();
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length < 4) return null;
    if (configuredCloud && parts[0] !== configuredCloud) return null;

    const uploadIdx = parts.indexOf('upload');
    if (uploadIdx === -1 || uploadIdx + 1 >= parts.length) return null;

    let remainder = parts.slice(uploadIdx + 1);
    const versionIdx = remainder.findIndex((seg) => /^v\d+$/.test(seg));
    if (versionIdx !== -1 && versionIdx + 1 < remainder.length) {
      remainder = remainder.slice(versionIdx + 1);
    } else {
      // Skip leading transformation segments (e.g. w_800,q_auto or f_auto) if no version prefix
      while (
        remainder.length > 1 &&
        remainder[0] !== 'lapiez' &&
        (/,/.test(remainder[0]) || /^(?:c|w|h|q|f|e|g|ar|b|bo|co|d|dl|dn|dpr|du|eo|fl|if|l|o|pg|r|so|t|u|x|y|z)_[^/]+$/.test(remainder[0]))
      ) {
        remainder = remainder.slice(1);
      }
    }

    if (remainder.length === 0) return null;
    const joined = decodeURIComponent(remainder.join('/'));
    const withoutExt = joined.replace(/\.[a-z0-9]{2,6}$/i, '');
    return withoutExt || null;
  } catch {
    return null;
  }
}

export async function deleteFromCloudinary(urlOrPublicId: string): Promise<boolean> {
  const publicId = extractCloudinaryPublicId(urlOrPublicId);
  if (!publicId) return false;

  try {
    configureCloudinary();
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true,
    });
    return result?.result === 'ok' || result?.result === 'not found';
  } catch {
    console.warn('[Cloudinary] Cleanup failed for asset');
    return false;
  }
}

export async function cleanupUnreferencedCloudinaryUrls(
  candidateUrls: Array<string | null | undefined>,
  exclude?: {
    productIds?: string[];
    bannerIds?: string[];
    categoryIds?: string[];
    blogIds?: string[];
  }
): Promise<{ deleted: string[]; skipped: string[] }> {
  const urls = extractCloudinaryUrls(candidateUrls);
  if (urls.length === 0) return { deleted: [], skipped: [] };

  const targetEntries = urls
    .map((url) => ({ url, publicId: extractCloudinaryPublicId(url) }))
    .filter((entry): entry is { url: string; publicId: string } => Boolean(entry.publicId));

  if (targetEntries.length === 0) return { deleted: [], skipped: [] };

  const referencedIds = new Set<string>();
  try {
    const { prisma } = await import('@/lib/prisma');
    const [products, banners, categories, blogs, siteSettings, claims] = await Promise.all([
      prisma.product
        .findMany({
          where: exclude?.productIds?.length ? { id: { notIn: exclude.productIds } } : undefined,
          select: { image: true },
        })
        .catch(() => []),
      prisma.banner
        .findMany({
          where: exclude?.bannerIds?.length ? { id: { notIn: exclude.bannerIds } } : undefined,
          select: { desktopImage: true, mobileImage: true },
        })
        .catch(() => []),
      prisma.category
        .findMany({
          where: exclude?.categoryIds?.length ? { id: { notIn: exclude.categoryIds } } : undefined,
          select: { image: true },
        })
        .catch(() => []),
      prisma.blogPost
        .findMany({
          where: exclude?.blogIds?.length ? { id: { notIn: exclude.blogIds } } : undefined,
          select: { coverImage: true },
        })
        .catch(() => []),
      prisma.siteSettings
        .findMany({
          select: { logo: true, favicon: true },
        })
        .catch(() => []),
      prisma.warrantyClaim
        .findMany({
          select: { billDocumentUrl: true, devicePhotoUrl: true },
        })
        .catch(() => []),
    ]);

    const allRemainingUrls = extractCloudinaryUrls([
      ...products.map((p) => p.image),
      ...banners.flatMap((b) => [b.desktopImage, b.mobileImage]),
      ...categories.map((c) => c.image),
      ...blogs.map((b) => b.coverImage),
      ...siteSettings.flatMap((s) => [s.logo, s.favicon]),
      ...claims.flatMap((c) => [c.billDocumentUrl, c.devicePhotoUrl]),
    ]);

    for (const u of allRemainingUrls) {
      const pid = extractCloudinaryPublicId(u);
      if (pid) referencedIds.add(pid);
    }
  } catch (err) {
    console.warn('[Cloudinary] Reference check failed; skipping cleanup to stay safe:', err);
    return { deleted: [], skipped: urls };
  }

  const deleted: string[] = [];
  const skipped: string[] = [];
  const seenPublicIds = new Set<string>();

  await Promise.all(
    targetEntries.map(async ({ url, publicId }) => {
      if (seenPublicIds.has(publicId)) return;
      seenPublicIds.add(publicId);

      if (referencedIds.has(publicId)) {
        skipped.push(url);
        return;
      }

      const ok = await deleteFromCloudinary(publicId);
      if (ok) deleted.push(url);
      else skipped.push(url);
    })
  );

  return { deleted, skipped };
}

export default cloudinary;

