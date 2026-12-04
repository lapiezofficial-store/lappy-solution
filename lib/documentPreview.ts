import { optimizeImageForUpload, readFileAsDataUrl } from './imageOptimizer';

export function isPdfDocument(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (/^data:application\/pdf/i.test(trimmed)) return true;
  if (/\.pdf(\?|$|#)/i.test(trimmed)) return true;
  // Fallback check for PDF magic header in base64 data URIs (`%PDF` -> `JVBERi`)
  const commaIdx = trimmed.indexOf(',');
  if (trimmed.startsWith('data:') && commaIdx !== -1) {
    const payload = trimmed.slice(commaIdx + 1).trim();
    if (payload.startsWith('JVBERi')) return true;
  }
  return false;
}

export function dataUriToBlob(dataUri: string): Blob | null {
  try {
    const commaIdx = dataUri.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUri.slice(0, commaIdx);
    const base64 = dataUri.slice(commaIdx + 1);
    const mimeMatch = header.match(/^data:([^;]+);/i);
    let mime = mimeMatch ? mimeMatch[1].toLowerCase() : 'application/octet-stream';
    if (base64.startsWith('JVBERi')) {
      mime = 'application/pdf';
    }
    const binaryString = window.atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

export function getDocumentAccessUrl(
  url: string,
  claimId?: string,
  type: 'bill' | 'device' = 'bill',
  download: boolean = false
): { href: string; isBlobUrl: boolean; isPdf: boolean } {
  const isPdf = isPdfDocument(url);
  // If this is a persisted claim in DB, prefer our binary streaming endpoint for maximum browser compatibility
  if (claimId && url.startsWith('data:')) {
    const base = `/api/warranty/document/${encodeURIComponent(claimId)}?type=${type}`;
    return {
      href: download ? `${base}&download=1` : base,
      isBlobUrl: false,
      isPdf,
    };
  }

  if (url.startsWith('data:') && typeof window !== 'undefined') {
    const blob = dataUriToBlob(url);
    if (blob) {
      return {
        href: URL.createObjectURL(blob),
        isBlobUrl: true,
        isPdf,
      };
    }
  }

  return {
    href: url,
    isBlobUrl: false,
    isPdf,
  };
}

export function openDocumentInNewTab(
  url: string,
  claimId?: string,
  type: 'bill' | 'device' = 'bill'
): void {
  if (typeof window === 'undefined' || !url) return;
  const { href, isBlobUrl } = getDocumentAccessUrl(url, claimId, type, false);
  const win = window.open(href, '_blank', 'noopener,noreferrer');
  if (!win) {
    const a = document.createElement('a');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  if (isBlobUrl) {
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
  }
}

export function downloadDocument(
  url: string,
  filenameBase: string = 'warranty-bill',
  claimId?: string,
  type: 'bill' | 'device' = 'bill'
): void {
  if (typeof window === 'undefined' || !url) return;
  const { href, isBlobUrl, isPdf } = getDocumentAccessUrl(url, claimId, type, true);
  const a = document.createElement('a');
  a.href = href;
  if (!href.startsWith('/api/')) {
    a.download = `${filenameBase}.${isPdf ? 'pdf' : 'jpg'}`;
  }
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (isBlobUrl) {
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
  }
}

export async function prepareWarrantyFileForUpload(
  file: File
): Promise<{ dataUrl: string; fileName: string } | { error: string }> {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  const isImage =
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(file.name);

  if (!isPdf && !isImage) {
    return { error: 'Please select a valid bill photo (JPG/PNG) or PDF document.' };
  }

  if (isPdf) {
    if (file.size > 3 * 1024 * 1024) {
      return {
        error: 'PDF file must be under 3MB. For larger bills, please take a clear photo of the bill instead.',
      };
    }
    const rawDataUrl = await readFileAsDataUrl(file);
    if (!rawDataUrl) {
      return { error: 'Could not read PDF file. Please try again.' };
    }
    const commaIdx = rawDataUrl.indexOf(',');
    const normalized =
      commaIdx !== -1
        ? `data:application/pdf;base64,${rawDataUrl.slice(commaIdx + 1)}`
        : rawDataUrl;
    return { dataUrl: normalized, fileName: file.name };
  }

  if (file.size > 12 * 1024 * 1024) {
    return { error: 'Image size must be under 12MB' };
  }

  try {
    let optimized = await optimizeImageForUpload(file, 1600, 1600, 0.84);
    // Keep uploaded base64 payload safely under 2MB for fast submission & Vercel limits
    if (optimized.previewUrl.length > 2_000_000) {
      optimized = await optimizeImageForUpload(optimized.file, 1280, 1280, 0.72);
    }
    const finalUrl = optimized.previewUrl || (await readFileAsDataUrl(optimized.file));
    if (!finalUrl) {
      return { error: 'Could not process image file. Please try another photo.' };
    }
    return { dataUrl: finalUrl, fileName: optimized.file.name || file.name };
  } catch {
    if (file.size > 3 * 1024 * 1024) {
      return { error: 'Image is too large to upload directly. Please resize or compress it under 3MB.' };
    }
    const raw = await readFileAsDataUrl(file);
    return raw
      ? { dataUrl: raw, fileName: file.name }
      : { error: 'Failed to read image file.' };
  }
}
