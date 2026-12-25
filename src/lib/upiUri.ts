/**
 * Builds an NPCI-compatible `upi://pay` URI using percent-encoding (`%20`),
 * never `URLSearchParams` (some Indian UPI parsers mishandle `+` spaces).
 *
 * Omits `tr`, `mc`, and `mode` unless `merchantMode === true` because sending
 * P2M-only params to a personal VPA trips risk limits on GPay / PhonePe.
 */
export function buildUpiUri({
  vpa,
  payeeName,
  amountPaise,
  note,
  merchantMode = false,
  txnRef,
  mcc,
}: {
  vpa: string;
  payeeName: string;
  amountPaise?: number;
  note?: string;
  merchantMode?: boolean;
  txnRef?: string;
  mcc?: string;
}): string {
  const parts: string[] = [
    `pa=${encodeURIComponent(vpa.trim())}`,
    `pn=${encodeURIComponent(payeeName.trim().slice(0, 50) || "Clinic")}`,
    `cu=INR`,
  ];

  if (amountPaise !== undefined && amountPaise > 0) {
    parts.push(`am=${(amountPaise / 100).toFixed(2)}`);
  }

  const cleanNote = note?.trim().slice(0, 50);
  if (cleanNote) {
    parts.push(`tn=${encodeURIComponent(cleanNote)}`);
  }

  if (merchantMode) {
    const cleanRef = txnRef?.replace(/[^a-zA-Z0-9]/g, "").slice(0, 35);
    if (cleanRef) {
      parts.push(`tr=${encodeURIComponent(cleanRef)}`);
    }
    if (mcc && /^\d{4}$/.test(mcc.trim())) {
      parts.push(`mc=${encodeURIComponent(mcc.trim())}`);
    }
  }

  return `upi://pay?${parts.join("&")}`;
}
