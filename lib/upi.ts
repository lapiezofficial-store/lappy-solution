/**
 * Generates an NPCI-compliant standard static UPI URI without unsigned dynamic amount (`am=`)
 * or changing transaction notes (`tn=`), preventing "High risk QR code not supported" blocks
 * in Google Pay, PhonePe, Paytm, and BHIM when scanned from web screens or gallery.
 */
export function buildSafeUpiUri(upiId?: string | null, upiName?: string | null): string {
  const cleanId = (upiId || 'lappy.solution@ybl').trim();
  const cleanName = (upiName || 'LAPIEZ GARHWA')
    .trim()
    .replace(/[^a-zA-Z0-9 ._-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'LAPIEZ GARHWA';

  return `upi://pay?pa=${cleanId}&pn=${encodeURIComponent(cleanName)}&cu=INR`;
}

/**
 * Generates a crisp, high-contrast QR image URL for static PDF / print invoices.
 */
export function buildSafeUpiQrImageUrl(
  upiId?: string | null,
  upiName?: string | null,
  size: number = 220
): string {
  const uri = buildSafeUpiUri(upiId, upiName);
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&ecc=M&margin=8&data=${encodeURIComponent(uri)}`;
}
