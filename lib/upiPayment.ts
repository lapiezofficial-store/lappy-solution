import QRCode from 'qrcode';

export const OFFICIAL_UPI_ID = 'lappy.solution@ybl';
export const OFFICIAL_UPI_NAME = 'LAPIEZ GARHWA';

export function resolveUpiMerchant(
  rawUpiId?: string | null,
  rawUpiName?: string | null,
  amount?: number | null,
  note?: string | null
) {
  const upiId = (rawUpiId || OFFICIAL_UPI_ID).trim() || OFFICIAL_UPI_ID;
  const rawName = (rawUpiName || OFFICIAL_UPI_NAME).trim() || OFFICIAL_UPI_NAME;
  const safeName =
    rawName
      .replace(/[^a-zA-Z0-9 ._-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || OFFICIAL_UPI_NAME;

  const params: string[] = [
    `pa=${upiId}`,
    `pn=${encodeURIComponent(safeName)}`,
  ];

  if (typeof amount === 'number' && Number.isFinite(amount) && amount > 0) {
    const fixedAmt = amount.toFixed(2);
    params.push(`am=${fixedAmt}`);
    params.push(`mam=${fixedAmt}`);
  }

  params.push('cu=INR');

  if (note && note.trim()) {
    params.push(`tn=${encodeURIComponent(note.trim())}`);
  }

  const upiUri = `upi://pay?${params.join('&')}`;

  return {
    upiId,
    upiName: safeName,
    upiUri,
  };
}

export function buildUpiAppLinks(
  rawUpiId?: string | null,
  rawUpiName?: string | null,
  amount?: number | null,
  note?: string | null
) {
  const { upiUri } = resolveUpiMerchant(rawUpiId, rawUpiName, amount, note);
  const query = upiUri.replace(/^upi:\/\/pay\?/, '');
  return {
    upi: upiUri,
    phonepe: `phonepe://pay?${query}`,
    gpay: `tez://upi/pay?${query}`,
    paytm: `paytmmp://pay?${query}`,
  };
}

/**
 * Generates a crisp SVG QR data URI synchronously from any UPI URI.
 */
export function generateQrSvgDataUrl(text: string, size: number = 220): string {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const modules = qr.modules;
  const count = modules.size;
  const margin = 3;
  const total = count + margin * 2;
  const cells: string[] = [];

  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (modules.get(r, c)) {
        cells.push(`M${c + margin},${r + margin}h1v1h-1z`);
      }
    }
  }

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" shape-rendering="crispEdges">` +
    `<rect width="100%" height="100%" fill="#ffffff"/>` +
    `<path d="${cells.join('')}" fill="#0f172a"/>` +
    `</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Generates a PNG QR data URI asynchronously in the browser.
 */
export async function generateQrDataUrl(text: string, size: number = 260): Promise<string> {
  return QRCode.toDataURL(text, {
    width: size,
    margin: 3,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}
