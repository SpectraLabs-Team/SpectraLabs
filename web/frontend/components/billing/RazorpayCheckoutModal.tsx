'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  BillingInterval,
  calculateGstBreakdown,
  GstProfile,
  loadRazorpayCheckoutScript,
  SELLER_METADATA,
} from '@/lib/billing';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react';
import { startFreeTrial, useSubscriptionTier } from '@/lib/useSubscriptionTier';

export interface CheckoutOrderData {
  subscription_id: string;
  gateway_mode: 'razorpay' | 'upi_direct' | 'unconfigured';
  razorpay_key_id: string;
  razorpay_order_id?: string | null;
  merchant_upi_id?: string | null;
  merchant_name?: string | null;
  upi_uri?: string | null;
  plan_tier: string;
  plan_name: string;
  billing_interval: string;
  subtotal_paisa: number;
  estimated_gst_paisa: number;
  estimated_total_paisa: number;
  currency: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
}

interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

interface RazorpayCheckoutModalProps {
  order: CheckoutOrderData;
  gstProfile: GstProfile;
  billingInterval: BillingInterval;
  onSuccess: (result: { subscription_id: string; invoice_number?: string; payment_id: string }) => void;
  onClose: () => void;
}

export function RazorpayCheckoutModal({
  order,
  gstProfile,
  billingInterval,
  onSuccess,
  onClose,
}: RazorpayCheckoutModalProps) {
  const { trialEligible } = useSubscriptionTier();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [utrNumber, setUtrNumber] = useState('');

  const subtotalInr = order.subtotal_paisa / 100;
  const tax = calculateGstBreakdown(subtotalInr, gstProfile.state_code || '27');

  useEffect(() => {
    if (order.gateway_mode === 'upi_direct' && order.upi_uri) {
      QRCode.toDataURL(order.upi_uri, {
        width: 220,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' },
      })
        .then(setQrDataUrl)
        .catch(() => setQrDataUrl(null));
    }
  }, [order.gateway_mode, order.upi_uri]);

  const verifyWithBackend = async (payload: {
    razorpay_order_id?: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
    utr_number?: string;
  }) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/engine/api/v1/billing/subscription/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription_id: order.subscription_id,
          ...payload,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || errData.detail || errData.error || 'Payment verification failed');
      }
      const verifyData = await res.json();
      onSuccess({
        subscription_id: order.subscription_id,
        invoice_number: verifyData.invoice_number,
        payment_id: verifyData.payment_id || payload.razorpay_payment_id || `UPI_${payload.utr_number || ''}`,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to verify payment');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenRazorpay = async () => {
    setSubmitting(true);
    setError(null);
    const loaded = await loadRazorpayCheckoutScript();
    if (!loaded || !window.Razorpay) {
      setSubmitting(false);
      setError('Could not load Razorpay Checkout SDK. Check your internet connection or CSP settings.');
      return;
    }

    const rzp = new window.Razorpay({
      key: order.razorpay_key_id,
      amount: order.estimated_total_paisa,
      currency: order.currency || 'INR',
      name: order.merchant_name || 'MathVest',
      description: `${order.plan_name} (${billingInterval})`,
      order_id: order.razorpay_order_id,
      prefill: {
        name: gstProfile.business_name || order.customer_name,
        email: order.customer_email,
        contact: order.customer_phone,
      },
      theme: { color: '#6366f1' },
      modal: {
        ondismiss: () => setSubmitting(false),
      },
      handler: async (response: RazorpaySuccessResponse) => {
        await verifyWithBackend({
          razorpay_order_id: response.razorpay_order_id,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_signature: response.razorpay_signature,
        });
      },
    });
    rzp.open();
  };

  const handleVerifyUpiUtr = async () => {
    const cleaned = utrNumber.trim();
    if (cleaned.length < 12 || !/^[a-zA-Z0-9]+$/.test(cleaned)) {
      setError('Please scan the QR code with GPay / PhonePe / Paytm and enter the 12-digit UPI UTR reference number.');
      return;
    }
    await verifyWithBackend({ utr_number: cleaned });
  };

  const handleActivateTrial = async () => {
    setSubmitting(true);
    setError(null);
    const tier = order.plan_tier === 'plus' ? 'plus' : 'pro';
    const res = await startFreeTrial(tier);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Could not start free trial');
      return;
    }
    onSuccess({
      subscription_id: `trial_${order.subscription_id}`,
      payment_id: '7_DAY_FREE_TRIAL',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl border border-[#DDE5DF] dark:border-ink/15 bg-white dark:bg-panel shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 max-h-[92vh] overflow-y-auto">
        {/* Modal Header */}
        <div className="border-b border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel/80 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              {order.gateway_mode === 'upi_direct' ? <QrCode className="h-4 w-4" /> : <CreditCard className="h-4 w-4" />}
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink">
                {order.gateway_mode === 'upi_direct'
                  ? 'UPI QR Direct Bank Transfer'
                  : 'Razorpay Secure Checkout'}
              </h3>
              <p className="text-[11px] text-ink/60">
                {order.gateway_mode === 'upi_direct'
                  ? `Pay directly to ${order.merchant_upi_id}`
                  : 'UPI QR, GPay, PhonePe, Cards & NetBanking'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink/40 hover:bg-ink/[0.05] hover:text-ink transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-5 text-xs">
          {error && (
            <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-red-400 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Plan & Pricing Summary */}
          <div className="rounded-xl border border-[#DDE5DF] bg-white/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wider text-sky-600 dark:text-sky-400">Selected Subscription</span>
                <h4 className="text-sm font-bold text-ink">{order.plan_name}</h4>
                <p className="text-[11px] text-ink/60 capitalize">Billed {billingInterval}</p>
              </div>
              <div className="text-right">
                <span className="text-lg font-extrabold text-ink">₹{subtotalInr.toLocaleString('en-IN')}</span>
                <span className="text-[10px] text-ink/50 block">/{billingInterval === 'monthly' ? 'mo' : 'yr'}</span>
              </div>
            </div>

            {/* GST Breakdown */}
            <div className="border-t border-ink/[0.08] pt-2.5 space-y-1.5 text-[11px]">
              <div className="flex justify-between text-ink/70">
                <span>Taxable Amount</span>
                <span className="font-mono">₹{tax.subtotalInr.toFixed(2)}</span>
              </div>
              {tax.isIntraState ? (
                <>
                  <div className="flex justify-between text-ink/60">
                    <span>CGST (9.0%)</span>
                    <span className="font-mono">₹{tax.cgstInr.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-ink/60">
                    <span>SGST (9.0%)</span>
                    <span className="font-mono">₹{tax.sgstInr.toFixed(2)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between text-ink/60">
                  <span>IGST (18.0%)</span>
                  <span className="font-mono">₹{tax.igstInr.toFixed(2)}</span>
                </div>
              )}
              <div className="border-t border-ink/[0.08] pt-2 flex justify-between font-bold text-xs text-ink">
                <span>Total Amount Payable</span>
                <span className="font-mono text-sky-600 dark:text-sky-400 text-sm">₹{tax.totalInr.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {/* Direct UPI QR Section */}
          {order.gateway_mode === 'upi_direct' && (
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.04] p-4 space-y-4">
              <div className="flex flex-col items-center text-center gap-3">
                <p className="text-xs font-semibold text-ink">
                  Scan QR with Google Pay, PhonePe, Paytm, or BHIM
                </p>
                {qrDataUrl ? (
                  <div className="rounded-xl bg-white p-2.5 shadow-md">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={qrDataUrl} alt="UPI Payment QR Code" className="h-44 w-44" />
                  </div>
                ) : (
                  <div className="flex h-44 w-44 items-center justify-center rounded-xl border border-[#DDE5DF] bg-white">
                    <RefreshCw className="h-5 w-5 animate-spin text-ink/40" />
                  </div>
                )}
                <div className="space-y-1">
                  <p className="font-mono text-xs font-semibold text-emerald-400">
                    UPI ID: {order.merchant_upi_id}
                  </p>
                  <p className="text-[11px] text-ink/60">
                    Amount: <strong className="text-ink">₹{tax.totalInr.toFixed(2)}</strong> · Funds settle directly to {order.merchant_name || 'MathVest'}&apos;s bank account
                  </p>
                </div>
                {order.upi_uri && (
                  <a
                    href={order.upi_uri}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20 transition"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open in Mobile UPI App
                  </a>
                )}
              </div>

              <div className="border-t border-[#DDE5DF] dark:border-ink/10 pt-3 space-y-2">
                <label className="block text-[11px] font-semibold text-ink/80">
                  Enter 12-Digit UPI Transaction Reference / UTR Number
                </label>
                <input
                  type="text"
                  value={utrNumber}
                  onChange={(e) => setUtrNumber(e.target.value)}
                  placeholder="e.g. 432198765432"
                  maxLength={24}
                  className="w-full rounded-lg border border-[#DDE5DF] bg-white px-3 py-2 font-mono text-xs text-ink focus:border-emerald-900 focus:outline-none"
                />
                <p className="text-[10px] text-ink/50">
                  Your plan activates after entering the UTR from your UPI payment receipt.
                </p>
              </div>
            </div>
          )}

          {/* Razorpay Mode Info */}
          {order.gateway_mode === 'razorpay' && (
            <div className="rounded-xl border border-emerald-900/25 bg-emerald-900/[0.04] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <span>Live Razorpay Order Ready ({order.razorpay_order_id})</span>
              </div>
              <p className="text-[11px] text-ink/65">
                Clicking <strong>Pay via Razorpay</strong> opens the official Razorpay Checkout window with live UPI QR code, GPay, PhonePe, Cards, and NetBanking. Funds settle directly to your Razorpay merchant account.
              </p>
            </div>
          )}

          {/* Unconfigured Gateway Warning */}
          {order.gateway_mode === 'unconfigured' && (
            <div className="rounded-xl border border-amber-500/30 bg-emerald-600/[0.06] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>Merchant Payment Gateway Not Configured</span>
              </div>
              <p className="text-[11px] leading-relaxed text-ink/75">
                To collect real money into your bank account, configure either:
              </p>
              <ul className="list-disc pl-4 space-y-1 text-[11px] font-mono text-ink/70">
                <li><code>RAZORPAY_KEY_ID</code> &amp; <code>RAZORPAY_KEY_SECRET</code> (Razorpay Checkout + UPI QR + Cards)</li>
                <li>or <code>MERCHANT_UPI_ID</code> (Direct NPCI UPI QR to your bank VPA)</li>
              </ul>
              {trialEligible && (order.plan_tier === 'plus' || order.plan_tier === 'pro') && (
                <div className="pt-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleActivateTrial}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 transition"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    Start 7-Day Free Trial Instead (No Payment Needed)
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Customer & Billing Details */}
          <div className="rounded-xl border border-[#DDE5DF] bg-white/40 p-3.5 space-y-1.5 text-[11px] text-ink/70">
            <div className="flex justify-between">
              <span className="text-ink/40">Customer / Entity:</span>
              <span className="font-medium text-ink">{gstProfile.business_name || order.customer_name}</span>
            </div>
            {gstProfile.gstin && (
              <div className="flex justify-between">
                <span className="text-ink/40">Customer GSTIN:</span>
                <span className="font-mono font-medium text-ink">{gstProfile.gstin}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-ink/40">Place of Supply:</span>
              <span>{gstProfile.state} ({gstProfile.state_code})</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink/40">HSN/SAC Code:</span>
              <span className="font-mono">{SELLER_METADATA.hsnSac}</span>
            </div>
          </div>
        </div>

        {/* Modal Footer Actions */}
        <div className="border-t border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel/80 px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 text-[11px] text-ink/50">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>256-Bit SSL Encrypted Checkout</span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="w-1/2 sm:w-auto rounded-xl border border-[#DDE5DF] dark:border-ink/15 px-4 py-2 text-xs font-semibold text-ink/70 hover:bg-ink/[0.05] transition"
            >
              Cancel
            </button>
            {order.gateway_mode === 'razorpay' && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleOpenRazorpay}
                className="w-1/2 sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-emerald-900 px-5 py-2 text-xs font-semibold text-white shadow-md shadow-accent/25 hover:bg-emerald-900/90 transition disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Opening Razorpay...
                  </>
                ) : (
                  <>
                    <Zap className="h-3.5 w-3.5" /> Pay ₹{tax.totalInr.toFixed(2)} via Razorpay
                  </>
                )}
              </button>
            )}
            {order.gateway_mode === 'upi_direct' && (
              <button
                type="button"
                disabled={submitting || utrNumber.trim().length < 12}
                onClick={handleVerifyUpiUtr}
                className="w-1/2 sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white shadow-md hover:bg-emerald-500 transition disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Verifying UTR...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Verify UPI Payment
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
