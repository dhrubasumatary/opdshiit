import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { QrCode } from "lucide-react";
import { formatPaise } from "../lib/format";
import { buildUpiUri } from "../lib/upiUri";
import { cn } from "../lib/utils";

/**
 * Local in-browser NPCI Dynamic UPI QR renderer (zero external API requests).
 * Patient/bill data never leaves the clinic workstation.
 */
export function UpiQrCard({
  vpa,
  payeeName,
  amountPaise,
  note,
  merchantMode = false,
  mcc,
  txnRef,
  compact = false,
  className,
}: {
  vpa?: string;
  payeeName: string;
  amountPaise: number;
  note?: string;
  merchantMode?: boolean;
  mcc?: string;
  txnRef?: string;
  compact?: boolean;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [qrFailed, setQrFailed] = useState(false);

  const uri = useMemo(() => {
    if (!vpa || !vpa.trim()) return null;
    return buildUpiUri({
      vpa,
      payeeName,
      amountPaise,
      note,
      merchantMode,
      mcc,
      txnRef,
    });
  }, [vpa, payeeName, amountPaise, note, merchantMode, mcc, txnRef]);

  useEffect(() => {
    if (!uri || !canvasRef.current) return;
    let active = true;
    setQrFailed(false);
    QRCode.toCanvas(
      canvasRef.current,
      uri,
      {
        width: compact ? 120 : 168,
        margin: 1,
        errorCorrectionLevel: "M",
      },
      (err) => {
        if (active && err) {
          setQrFailed(true);
        }
      }
    );
    return () => {
      active = false;
    };
  }, [uri, compact]);

  if (!vpa || !vpa.trim()) {
    return (
      <div
        className={cn(
          "flex items-start gap-2.5 rounded-xl bg-subtle/80 p-3 text-xs text-muted-foreground",
          className
        )}
      >
        <QrCode className="mt-0.5 size-4 shrink-0 text-primary" />
        <p className="leading-relaxed">
          Set your clinic UPI ID in <span className="font-medium text-foreground">Admin → Payments</span> to show a scannable QR here.
        </p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-col items-center gap-2 rounded-2xl bg-subtle/70 p-3 text-center",
        className
      )}
    >
      <div className="rounded-xl bg-card p-2 shadow-glass-xs">
        {qrFailed ? (
          <div className="flex size-32 items-center justify-center text-xs text-muted-foreground">
            QR unavailable
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            aria-label={`UPI QR for ${formatPaise(amountPaise)} to ${payeeName}`}
            className="block rounded-lg"
          />
        )}
      </div>

      <div className="space-y-0.5">
        <div className="text-xs font-semibold text-foreground tabular-nums">
          {formatPaise(amountPaise)} · {payeeName}
        </div>
        <div className="opd-mono text-xs text-muted-foreground">{vpa}</div>
      </div>

      <p className="max-w-xs text-xs leading-snug text-muted-foreground">
        Confirm receipt in your UPI app or Soundbox before saving.
        {!merchantMode && <> Gallery scans are capped at ₹2,000.</>}
      </p>
    </div>
  );
}
