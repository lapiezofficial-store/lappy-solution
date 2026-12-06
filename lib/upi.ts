export const OFFICIAL_UPI_QR_IMAGE = '/images/official-upi-qr.jpg?v=20261206';
export const OFFICIAL_UPI_ID = 'lappy.solution@ibl';
export const OFFICIAL_UPI_NAME = 'LAPPY SOLUTIONS';
export const OFFICIAL_PHONEPE_UPI_URI =
  'upi://pay?pa=lappy.solution@ibl&pn=LAPPY%20SOLUTIONS&mc=0000&mode=02&purpose=00&x_meta=c1kpYZs4Zl2pGQEppPy7dw';

/**
 * Returns the authentic PhonePe UPI payload for LAPPY SOLUTIONS (`lappy.solution@ibl`),
 * preserving `mc=0000&mode=02&purpose=00&x_meta=...` so PhonePe/GPay/Paytm never flag it.
 * Falls back to a clean NPCI static URI only if Admin sets a different custom UPI ID.
 */
export function buildSafeUpiUri(upiId?: string | null, upiName?: string | null): string {
  const cleanId = (upiId || OFFICIAL_UPI_ID).trim();
  if (
    !cleanId ||
    cleanId.toLowerCase() === OFFICIAL_UPI_ID ||
    cleanId.toLowerCase() === 'lappy.solution@ybl'
  ) {
    return OFFICIAL_PHONEPE_UPI_URI;
  }

  const cleanName =
    (upiName || OFFICIAL_UPI_NAME)
      .trim()
      .replace(/[^a-zA-Z0-9 ._-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || OFFICIAL_UPI_NAME;

  return `upi://pay?pa=${cleanId}&pn=${encodeURIComponent(cleanName)}&cu=INR`;
}

export function buildUpiAppLinks(upiId?: string | null, upiName?: string | null) {
  const upiUri = buildSafeUpiUri(upiId, upiName);
  const query = upiUri.replace(/^upi:\/\/pay\?/, '');
  return {
    upi: upiUri,
    phonepe: `phonepe://pay?${query}`,
    gpay: `tez://upi/pay?${query}`,
    paytm: `paytmmp://pay?${query}`,
  };
}

/**
 * Returns the official PhonePe QR code image asset hosted locally with the store.
 */
export function buildSafeUpiQrImageUrl(): string {
  return OFFICIAL_UPI_QR_IMAGE;
}
