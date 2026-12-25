import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { CreditCard, Loader2, QrCode, ShieldCheck } from "lucide-react";
import { api } from "../../convex/_generated/api";
import { extractErrorMessage } from "../App";
import { useSession } from "../lib/session";
import { UpiQrCard } from "../components/UpiQrCard";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Skeleton } from "../components/ui/skeleton";
import { Switch } from "../components/ui/switch";

const GATEWAY_PROVIDERS: ReadonlyArray<{
  name: string;
  products: string;
  sync: string;
  kyc: string;
  envKeys: string;
  webhookPath: string;
}> = [
  {
    name: "Razorpay",
    products: "Dynamic UPI QR API + Android Card POS",
    sync: "S2S webhooks (qr_code.credited) + status API",
    kyc: "PAN, bank account, GSTIN (if applicable), entity proof",
    envKeys: "RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET",
    webhookPath: "POST /webhooks/razorpay",
  },
  {
    name: "PhonePe Business",
    products: "Dynamic QR + Integrated EDC terminal",
    sync: "S2S webhooks (HMAC / X-VERIFY) + status check",
    kyc: "PAN, bank proof, registration / Udyam / deed",
    envKeys: "PHONEPE_MERCHANT_ID, PHONEPE_SALT_KEY, PHONEPE_SALT_INDEX",
    webhookPath: "POST /webhooks/phonepe",
  },
  {
    name: "Pine Labs Plutus",
    products: "Plutus Smart POS Cloud EDC + UPI",
    sync: "Status polling via PTRID (in-store terminals)",
    kyc: "Acquiring bank onboarding + StoreID / ClientID provisioning",
    envKeys: "PINELABS_MERCHANT_ID, PINELABS_SECURITY_TOKEN, PINELABS_STORE_ID",
    webhookPath: "Server action poll (GetCloudBasedTxnStatus)",
  },
  {
    name: "Cashfree Payments",
    products: "Dynamic UPI QR + Payment Gateway",
    sync: "Timestamped HMAC-SHA256 webhooks",
    kyc: "Entity proof, bank account, promoter PAN + Aadhaar",
    envKeys: "CASHFREE_APP_ID, CASHFREE_SECRET_KEY, CASHFREE_WEBHOOK_SECRET",
    webhookPath: "POST /webhooks/cashfree",
  },
];

export function AdminPaymentsTab({
  isOffline,
  onNotice,
}: {
  isOffline: boolean;
  onNotice: (kind: "success" | "error", text: string) => void;
}) {
  const { canQuery } = useSession();
  const facility = useQuery(api.facility.get, canQuery ? {} : "skip");
  const updatePayments = useMutation(api.facility.updatePayments);

  const [upiVpa, setUpiVpa] = useState("");
  const [upiPayeeName, setUpiPayeeName] = useState("");
  const [upiMerchantMode, setUpiMerchantMode] = useState(false);
  const [upiMc, setUpiMc] = useState("");
  const [initialized, setInitialized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!facility || initialized) return;
    setUpiVpa(facility.upiVpa ?? "");
    setUpiPayeeName(facility.upiPayeeName ?? facility.hospitalName);
    setUpiMerchantMode(Boolean(facility.upiMerchantMode));
    setUpiMc(facility.upiMc ?? "");
    setInitialized(true);
  }, [facility, initialized]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (isOffline) {
      setError("Offline — cannot save payment settings.");
      return;
    }
    setSaving(true);
    try {
      await updatePayments({
        upiVpa: upiVpa.trim() || undefined,
        upiPayeeName: upiPayeeName.trim() || undefined,
        upiMerchantMode,
        upiMc: upiMerchantMode ? upiMc.trim() || undefined : undefined,
      });
      onNotice("success", "UPI QR settings saved.");
    } catch (err) {
      setError(extractErrorMessage(err, "Could not save payment settings."));
    } finally {
      setSaving(false);
    }
  }

  if (facility === undefined) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-44 w-full rounded-2xl" />
        <Skeleton className="h-44 w-full rounded-2xl" />
      </div>
    );
  }

  const previewPayee = upiPayeeName.trim() || facility.hospitalName;

  return (
    <div className="space-y-6">
      {/* Direct UPI QR — live today, zero secrets */}
      <form onSubmit={handleSubmit} noValidate className="opd-inset-card rounded-2xl p-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <QrCode className="size-4 text-primary" />
                  <h2 className="text-base font-semibold text-foreground">
                    Direct UPI QR
                  </h2>
                  <Badge variant="outline" className="border-success-border bg-success-bg text-success">
                    Ready
                  </Badge>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Generates exact-amount QR codes offline at reception. Staff verify
                  receipt in the clinic UPI app or Soundbox before saving.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="pay-upi-vpa">UPI ID (VPA)</Label>
                <Input
                  id="pay-upi-vpa"
                  value={upiVpa}
                  onChange={(e) => setUpiVpa(e.target.value)}
                  placeholder="clinicname@upi"
                  disabled={saving || isOffline}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pay-upi-name">Display payee name</Label>
                <Input
                  id="pay-upi-name"
                  value={upiPayeeName}
                  onChange={(e) => setUpiPayeeName(e.target.value)}
                  placeholder={facility.hospitalName}
                  disabled={saving || isOffline}
                />
              </div>
            </div>

            <div className="space-y-3 rounded-xl bg-subtle/60 p-3.5">
              <div className="flex items-start gap-3">
                <Switch
                  id="pay-merchant-mode"
                  checked={upiMerchantMode}
                  onCheckedChange={setUpiMerchantMode}
                  disabled={saving || isOffline}
                />
                <div className="space-y-0.5">
                  <Label
                    htmlFor="pay-merchant-mode"
                    className="cursor-pointer font-medium"
                  >
                    Verified Business / Merchant UPI ID
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Leave off for personal VPAs. Merchant parameters (`tr` / `mc`)
                    trigger risk blocks on personal GPay and PhonePe accounts.
                  </p>
                </div>
              </div>

              {upiMerchantMode && (
                <div className="max-w-xs space-y-1.5 pl-11">
                  <Label htmlFor="pay-upi-mc">Merchant category code (MCC)</Label>
                  <Input
                    id="pay-upi-mc"
                    value={upiMc}
                    onChange={(e) => setUpiMc(e.target.value)}
                    placeholder="4 digits (optional)"
                    maxLength={4}
                    className="tabular-nums"
                    disabled={saving || isOffline}
                  />
                </div>
              )}
            </div>

            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="flex justify-end">
              <Button type="submit" disabled={saving || isOffline}>
                {saving && <Loader2 className="size-4 animate-spin" />}
                {saving ? "Saving..." : "Save UPI settings"}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-muted-foreground">
              Sample preview (₹100.00)
            </div>
            <UpiQrCard
              vpa={upiVpa.trim()}
              payeeName={previewPayee}
              amountPaise={10000}
              note="Sample OPD Bill"
              merchantMode={upiMerchantMode}
              mcc={upiMc}
              txnRef="SAMPLE001"
              compact
            />
          </div>
        </div>
      </form>

      {/* Automated payment gateways & Card POS */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="space-y-0.5">
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <CreditCard className="size-4 text-primary" />
              Automated UPI &amp; Card POS gateways
            </h2>
            <p className="text-xs text-muted-foreground">
              Connect a payment provider later for automatic payment confirmation
              and card machine push.
            </p>
          </div>
        </div>

        <div className="opd-inset-card divide-y divide-glass-divider overflow-hidden rounded-2xl">
          {GATEWAY_PROVIDERS.map((provider) => (
            <div
              key={provider.name}
              className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-start lg:justify-between"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-foreground">
                    {provider.name}
                  </span>
                  <Badge variant="outline">Not connected</Badge>
                </div>
                <div className="text-xs text-secondary-foreground">
                  {provider.products}
                </div>
                <div className="text-xs text-muted-foreground">
                  Confirmation: {provider.sync} · KYC: {provider.kyc}
                </div>
              </div>

              <div className="shrink-0 space-y-1 text-left lg:max-w-sm lg:text-right">
                <div className="opd-mono text-xs text-muted-foreground">
                  {provider.webhookPath}
                </div>
                <div className="opd-mono text-xs text-muted-foreground">
                  {provider.envKeys}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-start gap-2.5 rounded-2xl bg-card/70 px-4 py-3 text-xs text-muted-foreground shadow-glass-xs">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
          <span>
            API keys and webhook secrets belong strictly in Convex backend
            environment variables — never inside this form or client code.
          </span>
        </div>
      </section>
    </div>
  );
}
