'use client';

import React, { useRef } from 'react';
import { InvoiceRecord, SELLER_METADATA } from '@/lib/billing';
import { Printer, Download, X, Building2, CheckCircle2, ShieldCheck } from 'lucide-react';

interface GstInvoiceViewerProps {
  invoice: InvoiceRecord;
  onClose: () => void;
}

export function GstInvoiceViewer({ invoice, onClose }: GstInvoiceViewerProps) {
  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    if (typeof window === 'undefined') return;
    window.print();
  };

  const subtotalInr = invoice.subtotal_paisa / 100;
  const cgstInr = invoice.cgst_paisa / 100;
  const sgstInr = invoice.sgst_paisa / 100;
  const igstInr = invoice.igst_paisa / 100;
  const totalInr = invoice.total_paisa / 100;
  const isIntraState = invoice.customer_state_code === SELLER_METADATA.stateCode;

  const dateFormatted = new Date(invoice.paid_at || invoice.created_at).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl border border-[#DDE5DF] bg-white shadow-2xl overflow-hidden">
        {/* Modal Toolbar */}
        <div className="flex items-center justify-between border-b border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel px-6 py-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-900/10 text-emerald-900 dark:text-emerald-400">
              <Building2 className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-ink">Tax Invoice {invoice.invoice_number}</h3>
              <p className="text-xs text-ink/50">Issued in compliance with Section 31 of the CGST Act, 2017</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDE5DF] dark:border-ink/15 bg-ink/[0.03] px-3 py-1.5 text-xs font-medium text-ink/80 transition hover:bg-ink/[0.08]"
            >
              <Printer className="h-3.5 w-3.5" /> Print / PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-ink/50 transition hover:bg-ink/10 hover:text-ink"
              aria-label="Close invoice viewer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Printable Invoice Container */}
        <div ref={printRef} className="overflow-y-auto p-8 text-ink text-sm bg-canvas">
          {/* Header */}
          <div className="flex justify-between items-start border-b border-[#DDE5DF] dark:border-ink/10 pb-6">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xl font-bold tracking-tight text-emerald-900 dark:text-emerald-400">MathVest</span>
                <span className="rounded bg-emerald-900/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-900 dark:text-emerald-400 uppercase">
                  Tax Invoice
                </span>
              </div>
              <p className="text-xs font-medium text-ink/80">{SELLER_METADATA.legalName}</p>
              <p className="text-xs text-ink/60 max-w-sm mt-0.5">{SELLER_METADATA.address}</p>
              <div className="mt-2 text-xs text-ink/70 space-y-0.5">
                <p><span className="font-semibold text-ink/90">GSTIN:</span> {SELLER_METADATA.gstin}</p>
                <p><span className="font-semibold text-ink/90">PAN:</span> {SELLER_METADATA.pan} &bull; <span className="font-semibold text-ink/90">State:</span> {SELLER_METADATA.state} ({SELLER_METADATA.stateCode})</p>
              </div>
            </div>

            <div className="text-right">
              <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 text-xs font-semibold uppercase tracking-wider mb-2">
                <CheckCircle2 className="h-3.5 w-3.5" /> Paid & Settled
              </div>
              <p className="text-xs text-ink/50">Invoice Number</p>
              <p className="font-mono text-sm font-bold text-ink">{invoice.invoice_number}</p>
              <p className="text-xs text-ink/50 mt-1">Invoice Date</p>
              <p className="text-xs font-medium text-ink">{dateFormatted}</p>
              {invoice.razorpay_payment_id && (
                <div className="mt-2 text-[11px] text-ink/50">
                  <p>Razorpay Ref:</p>
                  <p className="font-mono text-ink/80">{invoice.razorpay_payment_id}</p>
                </div>
              )}
            </div>
          </div>

          {/* Customer / Billed To */}
          <div className="grid grid-cols-2 gap-6 my-6 border-b border-[#DDE5DF] dark:border-ink/10 pb-6">
            <div>
              <p className="text-xs font-semibold text-ink/40 uppercase tracking-wider mb-1">Billed To (Customer Details)</p>
              <p className="font-bold text-ink text-base">{invoice.customer_business_name}</p>
              <p className="text-xs text-ink/70 mt-1">
                State: <span className="font-medium text-ink">{invoice.customer_state}</span> (Code: {invoice.customer_state_code})
              </p>
              <div className="mt-2 text-xs">
                {invoice.customer_gstin ? (
                  <div className="inline-flex items-center gap-1.5 rounded bg-emerald-900/5 px-2 py-1 text-emerald-900 dark:text-emerald-400 font-mono text-[11px] border border-emerald-900/20">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    GSTIN: {invoice.customer_gstin} (B2B Tax Invoice)
                  </div>
                ) : (
                  <span className="text-ink/50 italic">Consumer / Unregistered Person (B2C)</span>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-white dark:bg-panel p-4 text-xs">
              <p className="font-semibold text-ink/80 mb-2">Statutory Service Classification</p>
              <div className="space-y-1 text-ink/70">
                <p><span className="text-ink/50">Service Category:</span> Software as a Service (SaaS)</p>
                <p><span className="text-ink/50">Harmonized SAC Code:</span> <span className="font-mono font-medium text-ink">{invoice.hsn_sac}</span></p>
                <p><span className="text-ink/50">Place of Supply:</span> {invoice.customer_state} ({invoice.customer_state_code})</p>
                <p><span className="text-ink/50">Reverse Charge Applicable:</span> No</p>
              </div>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="mb-6">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-white dark:bg-panel text-ink/60 font-semibold">
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3">SAC Code</th>
                  <th className="py-2.5 px-3">Billing Cycle</th>
                  <th className="py-2.5 px-3 text-right">Rate</th>
                  <th className="py-2.5 px-3 text-right">Taxable Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/[0.06]">
                <tr>
                  <td className="py-3 px-3">
                    <p className="font-semibold text-ink capitalize">MathVest {invoice.plan_tier} Plan</p>
                    <p className="text-[11px] text-ink/50">Quantitative strategy engine, pre-market intelligence & risk audit</p>
                  </td>
                  <td className="py-3 px-3 font-mono text-ink/70">{invoice.hsn_sac}</td>
                  <td className="py-3 px-3 capitalize text-ink/70">{invoice.billing_interval}</td>
                  <td className="py-3 px-3 text-right font-mono text-ink">₹{subtotalInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                  <td className="py-3 px-3 text-right font-mono font-semibold text-ink">₹{subtotalInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Tax Calculation Summary */}
          <div className="flex justify-end mb-8">
            <div className="w-72 space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-ink/[0.08] text-ink/70">
                <span>Taxable Amount (Subtotal)</span>
                <span className="font-mono text-ink font-medium">₹{subtotalInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>

              {isIntraState ? (
                <>
                  <div className="flex justify-between py-1 text-ink/70">
                    <span>Central GST (CGST @ 9%)</span>
                    <span className="font-mono text-ink">₹{cgstInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-ink/[0.08] text-ink/70">
                    <span>State GST (SGST @ 9%)</span>
                    <span className="font-mono text-ink">₹{sgstInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between py-1 border-b border-ink/[0.08] text-ink/70">
                  <span>Integrated GST (IGST @ 18%)</span>
                  <span className="font-mono text-ink">₹{igstInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
              )}

              <div className="flex justify-between py-2 border-b-2 border-ink text-sm font-bold text-ink">
                <span>Total Amount Paid (INR)</span>
                <span className="font-mono text-emerald-900 dark:text-emerald-400">₹{totalInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
            </div>
          </div>

          {/* Terms & Footer Note */}
          <div className="rounded-xl border border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel/30 p-4 text-[11px] text-ink/60 space-y-1">
            <p className="font-semibold text-ink/80">Notes & Declaration:</p>
            <p>1. We declare that this invoice shows the actual price of the services described and that all particulars are true and correct.</p>
            <p>2. Input Tax Credit (ITC) can be claimed against this invoice by registered B2B entities in accordance with GSTR-2B matching rules.</p>
            <p>3. This is an electronically generated tax invoice that does not require physical signature or stamp.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
