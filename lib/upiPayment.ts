import QRCode from 'qrcode';

export const OFFICIAL_UPI_QR_IMAGE = '/images/official-upi-qr.jpg?v=20261206';
export const OFFICIAL_UPI_ID = 'lappy.solution@ibl';
export const OFFICIAL_UPI_NAME = 'LAPPY SOLUTIONS';
export const OFFICIAL_PHONEPE_UPI_URI =
  'upi://pay?pa=lappy.solution@ibl&pn=LAPPY%20SOLUTIONS&mc=0000&mode=02&purpose=00&x_meta=c1kpYZs4Zl2pGQEppPy7dw';

export function resolveUpiMerchant(rawUpiId?: string | null, rawUpiName?: string | null) {
  const trimmedId = (rawUpiId || '').trim();
  const isDefault =
    !trimmedId ||
    trimmedId.toLowerCase() === OFFICIAL_UPI_ID ||
    trimmedId.toLowerCase() === 'lappy.solution@ybl';

  const upiId = isDefault ? OFFICIAL_UPI_ID : trimmedId;
  const trimmedName = (rawUpiName || '').trim();
  const upiName =
    !trimmedName || trimmedName.toUpperCase() === 'LAPIEZ GARHWA'
      ? OFFICIAL_UPI_NAME
      : trimmedName;

  if (isDefault) {
    return {
      upiId,
      upiName,
      upiUri: OFFICIAL_PHONEPE_UPI_URI,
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
