import QRCode from 'qrcode';

export const OFFICIAL_UPI_QR_IMAGE = '/images/official-upi-qr.jpg?v=20261206';
export const OFFICIAL_UPI_ID = 'lappy.solution@ybl';
export const OFFICIAL_UPI_NAME = 'LAPPY SOLUTIONS';
export const OFFICIAL_PHONEPE_UPI_URI =
  'upi://pay?pa=lappy.solution@ybl&pn=LAPPY%20SOLUTIONS&cu=INR';

export function resolveUpiMerchant(rawUpiId?: string | null, rawUpiName?: string | null) {
  const trimmedId = (rawUpiId || '').trim();
  const isDefault =
    !trimmedId ||
    trimmedId.toLowerCase() === OFFICIAL_UPI_ID ||
    trimmedId.toLowerCase() === 'lappy.solution@ibl';

  const upiId = isDefault ? OFFICIAL_UPI_ID : trimmedId;
  const trimmedName = (rawUpiName || '').trim();
  const upiName = trimmedName || OFFICIAL_UPI_NAME;

  if (isDefault) {
    return {
      upiId,
      upiName,
      upiUri: `upi://pay?pa=${OFFICIAL_UPI_ID}&pn=${encodeURIComponent(upiName)}&cu=INR`,
      isOfficialPhonePeQr: true,
    };
  }

  const safeName =
    upiName
      .replace(/[^a-zA-Z0-9 ._-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || OFFICIAL_UPI_NAME;

  return {
    upiId,
    upiName: safeName,
    upiUri: `upi://pay?pa=${upiId}&pn=${encodeURIComponent(safeName)}&cu=INR`,
    isOfficialPhonePeQr: false,
  };
}

export function buildUpiAppLinks(rawUpiId?: string | null, rawUpiName?: string | null) {
  const { upiUri } = resolveUpiMerchant(rawUpiId, rawUpiName);
  const query = upiUri.replace(/^upi:\/\/pay\?/, '');
  return {
    upi: upiUri,
    phonepe: `phonepe://pay?${query}`,
    gpay: `tez://upi/pay?${query}`,
    paytm: `paytmmp://pay?${query}`,
  };
}

export async function generateQrDataUrl(text: string, size: number = 220): Promise<string> {
  return QRCode.toDataURL(text, {
    width: size,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

export function getOfficialPaymentQrUrl(): string {
  return OFFICIAL_UPI_QR_IMAGE;
}
