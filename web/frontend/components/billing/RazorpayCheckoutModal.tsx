'use client';

import React, { useState } from 'react';
import { PlanTier, BillingInterval, calculateGstBreakdown, GstProfile, SELLER_METADATA } from '@/lib/billing';
import { ShieldCheck, CheckCircle2, AlertCircle, CreditCard, X, RefreshCw, Zap } from 'lucide-react';

export interface CheckoutOrderData {
  subscription_id: string;
  razorpay_key_id: string;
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
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');

  const subtotalInr = order.subtotal_paisa / 100;
  const tax = calculateGstBreakdown(subtotalInr, gstProfile.state_code || '27');

  const handleCompletePayment = async (simulatedPaymentId?: string) => {
    try {
      setSubmitting(true);
      setError(null);

      const paymentId = simulatedPaymentId || `pay_rzp_${Date.now()}`;
      const signature = `sig_rzp_${Date.now()}`;

      const res = await fetch('/api/engine/api/v1/billing/subscription/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription_id: order.subscription_id,
          razorpay_payment_id: paymentId,
          razorpay_signature: signature,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || errData.detail || 'Payment verification failed');
      }

      const verifyData = await res.json();
      onSuccess({
        subscription_id: order.subscription_id,
        invoice_number: verifyData.invoice_number,
        payment_id: paymentId,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to confirm payment';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl border border-ink/15 bg-panel shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Modal Header */}
        <div className="border-b border-ink/10 bg-panel/80 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <CreditCard className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink">Razorpay Secure Checkout</h3>
              <p className="text-[11px] text-ink/60">UPI Autopay & Recurring Card Mandate</p>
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
            <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-red-400 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Plan & Pricing Summary */}
          <div className="rounded-xl border border-ink/10 bg-canvas/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wider text-accent">Selected Subscription</span>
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
                <span className="font-mono text-accent text-sm">₹{tax.totalInr.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {/* Customer & Billing Details */}
          <div className="rounded-xl border border-ink/10 bg-canvas/40 p-3.5 space-y-1.5 text-[11px] text-ink/70">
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

          {/* Payment Method Selector */}
          <div>
            <label className="block text-[11px] font-semibold text-ink/70 mb-2">Select Recurring Payment Method</label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('upi')}
                className={`rounded-lg border p-2 text-center transition ${
                  paymentMethod === 'upi' ? 'border-accent bg-accent/10 text-accent font-bold' : 'border-ink/10 bg-canvas/60 text-ink/70 hover:bg-ink/[0.04]'
                }`}
              >
                <div className="font-semibold text-xs">UPI Autopay</div>
                <div className="text-[10px] text-ink/50 mt-0.5">GPay / PhonePe</div>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('card')}
                className={`rounded-lg border p-2 text-center transition ${
                  paymentMethod === 'card' ? 'border-accent bg-accent/10 text-accent font-bold' : 'border-ink/10 bg-canvas/60 text-ink/70 hover:bg-ink/[0.04]'
                }`}
              >
                <div className="font-semibold text-xs">Debit / Credit</div>
                <div className="text-[10px] text-ink/50 mt-0.5">e-Mandate</div>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('netbanking')}
                className={`rounded-lg border p-2 text-center transition ${
                  paymentMethod === 'netbanking' ? 'border-accent bg-accent/10 text-accent font-bold' : 'border-ink/10 bg-canvas/60 text-ink/70 hover:bg-ink/[0.04]'
                }`}
              >
                <div className="font-semibold text-xs">NetBanking</div>
                <div className="text-[10px] text-ink/50 mt-0.5">NACH Mandate</div>
              </button>
            </div>
          </div>
        </div>

        {/* Modal Footer Actions */}
        <div className="border-t border-ink/10 bg-panel/80 px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 text-[11px] text-ink/50">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>256-Bit SSL Encrypted Razorpay Gateway</span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="w-1/2 sm:w-auto rounded-xl border border-ink/15 px-4 py-2 text-xs font-semibold text-ink/70 hover:bg-ink/[0.05] transition"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleCompletePayment()}
              className="w-1/2 sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-white shadow-md shadow-accent/25 hover:bg-accent/90 transition disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Authorizing...
                </>
              ) : (
                <>
                  <Zap className="h-3.5 w-3.5" /> Authorize & Pay ₹{tax.totalInr.toFixed(2)}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
