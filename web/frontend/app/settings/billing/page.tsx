'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import {
  PlanTier,
  BillingInterval,
  PLANS_CATALOG,
  SELLER_METADATA,
  GST_STATE_MAP,
  validateGstin,
  calculateGstBreakdown,
  SubscriptionInfo,
  GstProfile,
  InvoiceRecord,
  loadRazorpayCheckoutScript,
} from '@/lib/billing';
import { GstInvoiceViewer } from '@/components/billing/GstInvoiceViewer';
import { PlanComparisonTable } from '@/components/billing/PlanComparisonTable';
import { CustomFeaturePricingBuilder } from '@/components/billing/CustomFeaturePricingBuilder';
import { RazorpayCheckoutModal, CheckoutOrderData } from '@/components/billing/RazorpayCheckoutModal';
import { Footer } from '@/components/landing/Footer';
import { fetchCurrentSubscriptionTier, startFreeTrial } from '@/lib/useSubscriptionTier';
import {
  CreditCard,
  Building2,
  FileText,
  CheckCircle2,
  AlertCircle,
  Clock,
  ShieldCheck,
  Zap,
  ArrowRight,
  ExternalLink,
  ChevronRight,
  Sparkles,
  RefreshCw,
  Layers,
  ArrowLeft,
} from 'lucide-react';

export default function BillingSettingsPage() {
  const [activeTab, setActiveTab] = useState<'plans' | 'profile' | 'invoices'>('plans');
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');

  // Subscription state
  const [subscription, setSubscription] = useState<SubscriptionInfo | null>(null);
  const [gstProfile, setGstProfile] = useState<GstProfile>({
    business_name: '',
    gstin: '',
    pan: '',
    billing_address: '',
    city: '',
    state: 'Maharashtra',
    state_code: '27',
    pincode: '',
  });
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Active invoice for viewing
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceRecord | null>(null);

  // Active Razorpay checkout order
  const [checkoutOrder, setCheckoutOrder] = useState<CheckoutOrderData | null>(null);

  // Profile form state
  const [profileSaving, setProfileSaving] = useState(false);
  const [gstinValidation, setGstinValidation] = useState<{ valid: boolean; stateName?: string; error?: string } | null>(null);

  const fetchBillingData = useCallback(async () => {
    try {
      setLoading(true);
      const [subRes, profRes, invRes] = await Promise.all([
        fetch('/api/engine/api/v1/billing/subscription'),
        fetch('/api/engine/api/v1/billing/profile'),
        fetch('/api/engine/api/v1/billing/invoices'),
      ]);

      if (subRes.ok) {
        const subData = await subRes.json();
        setSubscription(subData);
      }
      if (profRes.ok) {
        const profData = await profRes.json();
        if (profData && profData.business_name) {
          setGstProfile(profData);
          if (profData.gstin) {
            setGstinValidation(validateGstin(profData.gstin));
          }
        }
      }
      if (invRes.ok) {
        const invData = await invRes.json();
        setInvoices(invData.invoices || []);
      }
    } catch (err: unknown) {
      console.error('Failed to load billing information:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      fetchBillingData();
    });
  }, [fetchBillingData]);

  // Handle GSTIN change
  const handleGstinChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.toUpperCase();
    const validation = val ? validateGstin(val) : null;
    setGstinValidation(validation);

    let updatedState = gstProfile.state;
    let updatedCode = gstProfile.state_code;
    let pan = gstProfile.pan;

    if (validation?.valid && validation.stateCode) {
      updatedCode = validation.stateCode;
      updatedState = validation.stateName || gstProfile.state;
      if (val.length >= 12) {
        pan = val.slice(2, 12);
      }
    }

    setGstProfile((prev) => ({
      ...prev,
      gstin: val,
      pan: pan || prev.pan,
      state: updatedState,
      state_code: updatedCode,
    }));
  };

  // Save GST Profile
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gstProfile.business_name.trim()) {
      setStatusMessage({ type: 'error', text: 'Legal entity or trading name is required.' });
      return;
    }
    if (gstProfile.gstin && !validateGstin(gstProfile.gstin).valid) {
      setStatusMessage({ type: 'error', text: 'Please enter a valid 15-character GSTIN or leave blank for B2C.' });
      return;
    }

    try {
      setProfileSaving(true);
      setStatusMessage(null);
      const res = await fetch('/api/engine/api/v1/billing/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(gstProfile),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to update GST profile');
      }

      setStatusMessage({ type: 'success', text: 'GST billing details saved successfully.' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error updating profile';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setProfileSaving(false);
    }
  };

  // Trigger Razorpay UPI Autopay / Card checkout
  const handleUpgrade = async (planTier: PlanTier) => {
    if (planTier === 'free') return;
    try {
      setActionLoading(true);
      setStatusMessage(null);

      // Create subscription order via backend
      const res = await fetch('/api/engine/api/v1/billing/subscription/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan_tier: planTier,
          billing_interval: billingInterval,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to initialize subscription checkout');
      }

      const checkoutData = await res.json();

      // Open unified checkout modal with tax breakdown & real payment options
      const orderData: CheckoutOrderData = {
        subscription_id: checkoutData.subscription_id,
        gateway_mode: checkoutData.gateway_mode || 'unconfigured',
        razorpay_key_id: checkoutData.razorpay_key_id || '',
        razorpay_order_id: checkoutData.razorpay_order_id || null,
        merchant_upi_id: checkoutData.merchant_upi_id || null,
        merchant_name: checkoutData.merchant_name || 'MathVest',
        upi_uri: checkoutData.upi_uri || null,
        plan_tier: checkoutData.plan_tier || planTier,
        plan_name: checkoutData.plan_name || `MathVest ${planTier.toUpperCase()}`,
        billing_interval: checkoutData.billing_interval || billingInterval,
        subtotal_paisa: checkoutData.subtotal_paisa || (planTier === 'plus' ? 49900 : planTier === 'pro' ? 119900 : 799900),
        estimated_gst_paisa: checkoutData.estimated_gst_paisa || 0,
        estimated_total_paisa: checkoutData.estimated_total_paisa || 0,
        currency: checkoutData.currency || 'INR',
        customer_name: checkoutData.customer_name || gstProfile.business_name || 'MathVest Trader',
        customer_email: checkoutData.customer_email || 'trader@MathVest.in',
        customer_phone: checkoutData.customer_phone || '+919876543210',
      };

      setCheckoutOrder(orderData);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error starting checkout';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setActionLoading(false);
    }
  };

  // Start 7-day free trial (Plus or Pro)
  const handleStartTrial = async (planTier: 'plus' | 'pro') => {
    try {
      setActionLoading(true);
      setStatusMessage(null);
      const res = await startFreeTrial(planTier);
      if (!res.ok) {
        throw new Error(res.error || 'Could not start 7-day free trial');
      }
      setStatusMessage({
        type: 'success',
        text: `Your 7-day ${planTier === 'pro' ? 'Pro Quant' : 'Plus Trader'} free trial is now active!`,
      });
      await fetchBillingData();
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not activate free trial',
      });
    } finally {
      setActionLoading(false);
    }
  };

  // Cancel subscription
  const handleCancelSubscription = async () => {
    if (!window.confirm('Are you sure you want to cancel recurring billing? Your plan will remain active until the end of the current billing period.')) {
      return;
    }

    try {
      setActionLoading(true);
      setStatusMessage(null);
      const res = await fetch('/api/engine/api/v1/billing/subscription/cancel', {
        method: 'POST',
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to cancel subscription');
      }

      setStatusMessage({ type: 'success', text: 'Subscription set to cancel at end of current period.' });
      fetchBillingData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error canceling subscription';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setActionLoading(false);
    }
  };

  const currentTier = subscription?.plan_tier || 'free';
  const isCanceled = subscription?.cancel_at_period_end || subscription?.status === 'canceled';
  const isTrial = Boolean((subscription as SubscriptionInfo & { is_trial?: boolean } | null)?.is_trial);
  const trialEligible = Boolean((subscription as SubscriptionInfo & { trial_eligible?: boolean } | null)?.trial_eligible);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Top Header */}
      <div className="border-b border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-white dark:bg-panel ">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <Link
                href="/studio"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#DDE5DF] dark:border-ink/10 text-ink/60 transition hover:bg-ink/[0.05] hover:text-ink"
                title="Back to Studio"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">Billing & Subscriptions</h1>
                <p className="text-xs text-ink/60 mt-0.5">
                  Manage plan tiers, Razorpay UPI Autopay mandates, and GST tax invoices (HSN/SAC {SELLER_METADATA.hsnSac})
                </p>
              </div>
            </div>

            {/* Current Tier Pill + Theme Toggle */}
            <div className="flex items-center gap-3">
              <ThemeToggle className="h-9 w-9" />
              <div className="shrink-0 whitespace-nowrap rounded-xl border border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel px-4 py-2 text-right">
                <p className="text-[11px] font-medium text-ink/50 uppercase tracking-wider">Active Plan</p>
                <div className="flex items-center gap-2">
                  {loading ? (
                    <span className="inline-block h-4 w-20 animate-pulse rounded bg-ink/10" />
                  ) : (
                    <>
                      <span className="font-semibold text-emerald-900 dark:text-emerald-400">
                        {PLANS_CATALOG.find((p) => p.tier === currentTier)?.name ?? currentTier}
                      </span>
                      <span className={`inline-block h-2 w-2 rounded-full ${subscription?.status === 'active' ? 'bg-emerald-500' : 'bg-emerald-600'}`} />
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="mt-6 flex gap-2 overflow-x-auto scroll-smooth snap-x border-b border-ink/[0.08] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,black_90%,transparent)] sm:[mask-image:none]">
            <button
              type="button"
              onClick={() => setActiveTab('plans')}
              className={`flex shrink-0 whitespace-nowrap items-center gap-2 border-b-2 px-3 sm:px-4 py-2.5 text-xs font-semibold transition ${
                activeTab === 'plans' ? 'border-emerald-900 text-emerald-900 dark:text-emerald-400' : 'border-transparent text-ink/60 hover:text-ink'
              }`}
            >
              <Zap className="h-4 w-4 shrink-0" /> Subscription Plans
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`flex shrink-0 whitespace-nowrap items-center gap-2 border-b-2 px-3 sm:px-4 py-2.5 text-xs font-semibold transition ${
                activeTab === 'profile' ? 'border-emerald-900 text-emerald-900 dark:text-emerald-400' : 'border-transparent text-ink/60 hover:text-ink'
              }`}
            >
              <Building2 className="h-4 w-4 shrink-0" /> GST Profile & Tax Details
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('invoices')}
              className={`flex shrink-0 whitespace-nowrap items-center gap-2 border-b-2 px-3 sm:px-4 py-2.5 text-xs font-semibold transition ${
                activeTab === 'invoices' ? 'border-emerald-900 text-emerald-900 dark:text-emerald-400' : 'border-transparent text-ink/60 hover:text-ink'
              }`}
            >
              <FileText className="h-4 w-4 shrink-0" /> Tax Invoices ({invoices.length})
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {/* Status Notification Banner */}
        {statusMessage && (
          <div
            className={`mb-6 flex items-center justify-between rounded-xl border p-4 text-xs font-medium ${
              statusMessage.type === 'success'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                : 'border-red-500/30 bg-red-500/10 text-rose-700'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusMessage.type === 'success' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
              <span>{statusMessage.text}</span>
            </div>
            <button type="button" onClick={() => setStatusMessage(null)} className="text-ink/40 hover:text-ink">
              &times;
            </button>
          </div>
        )}

        {/* Tab 1: Plans Catalog */}
        {activeTab === 'plans' && (
          <div className="space-y-8">
            {/* 7-Day Free Trial Banner (when eligible on Free tier) */}
            {trialEligible && currentTier === 'free' && (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] p-5 ">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
                      <Clock className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300">
                          No Card Required
                        </span>
                        <h2 className="text-sm font-bold text-ink">Start Your 7-Day Free Trial</h2>
                      </div>
                      <p className="mt-1 text-xs text-ink/70">
                        Unlock <strong>Plus Trader</strong> (15m bars, Company Research, Alpaca Paper) or <strong>Pro Quant</strong> (Alpha Workbench, Optimization Lab, Zerodha/Dhan, 1m bars) free for 7 days.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => handleStartTrial('plus')}
                      className="rounded-xl border border-emerald-500/35 bg-white dark:bg-panel px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/10 transition disabled:opacity-50"
                    >
                      Try Plus (7 Days Free)
                    </button>
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => handleStartTrial('pro')}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-md hover:bg-emerald-500 transition disabled:opacity-50"
                    >
                      Try Pro Quant (7 Days Free)
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Active Subscription Overview Card */}
            {subscription && currentTier !== 'free' && (
              <div className="rounded-2xl border border-emerald-900/20 dark:border-emerald-500/20 bg-white dark:bg-panel shadow-sm p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <span className="rounded bg-emerald-900/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900 dark:text-emerald-400 uppercase tracking-wider">
                      Current Subscription
                    </span>
                    <h2 className="text-lg font-bold text-ink mt-1">
                      MathVest {PLANS_CATALOG.find((p) => p.tier === subscription.plan_tier)?.name ?? subscription.plan_tier} Plan
                    </h2>
                    <p className="text-xs text-ink/60">
                      Billing Cycle: <span className="font-medium text-ink">{subscription.billing_interval === 'yearly' ? 'Annual' : 'Monthly'}</span> &bull; Renewal / Period End:{' '}
                      <span className="font-medium text-ink">
                        {new Date(subscription.current_period_end).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </p>
                    {isCanceled && (
                      <p className="mt-2 text-xs font-medium text-amber-500">
                        * Your plan will not renew automatically and will conclude at the end of the current period.
                      </p>
                    )}
                  </div>

                  {!isCanceled && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={handleCancelSubscription}
                      className="rounded-lg border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 transition disabled:opacity-50"
                    >
                      Cancel Recurring Billing
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Interval Toggle */}
            <div className="flex flex-col items-center justify-center gap-3">
              <div className="inline-flex rounded-xl border border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel p-1">
                <button
                  type="button"
                  onClick={() => setBillingInterval('monthly')}
                  className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                    billingInterval === 'monthly' ? 'bg-emerald-900 text-white shadow-sm' : 'text-ink/60 hover:text-ink'
                  }`}
                >
                  Monthly Billing
                </button>
                <button
                  type="button"
                  onClick={() => setBillingInterval('yearly')}
                  className={`flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                    billingInterval === 'yearly' ? 'bg-emerald-900 text-white shadow-sm' : 'text-ink/60 hover:text-ink'
                  }`}
                >
                  Annual Billing
                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-400">Save 17%</span>
                </button>
              </div>
              <p className="text-xs text-ink/50">All prices are exclusive of 18% statutory Indian GST (CGST+SGST or IGST).</p>
            </div>

            {/* Pricing Cards */}
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {PLANS_CATALOG.map((plan) => {
                const isCurrent = currentTier === plan.tier;
                const priceInr = billingInterval === 'monthly' ? plan.monthlyPriceInr : plan.yearlyPriceInr;
                const tax = calculateGstBreakdown(priceInr, gstProfile.state_code);

                return (
                  <div
                    key={plan.tier}
                    className={`relative flex flex-col justify-between rounded-2xl border p-6 transition-all ${
                      plan.recommended
                        ? 'border-emerald-900 bg-white dark:bg-panel shadow-lg shadow-accent/5'
                        : 'border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-white dark:bg-panel hover:border-ink/20'
                    }`}
                  >
                    {plan.recommended && (
                      <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-emerald-900 px-3 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase shadow-sm">
                        Most Popular for Traders
                      </span>
                    )}

                    <div>
                      <div className="flex items-center justify-between">
                        <h3 className="text-base font-bold text-ink">{plan.name}</h3>
                        {isCurrent && (
                          <span className="rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                            Current
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-ink/60 min-h-[48px]">{plan.tagline}</p>

                      <div className="my-6">
                        <div className="flex items-baseline gap-1">
                          <span className="text-3xl font-extrabold tabular-nums text-ink">
                            ₹{priceInr.toLocaleString('en-IN')}
                          </span>
                          <span className="text-xs text-ink/50">/{billingInterval === 'monthly' ? 'month' : 'year'}</span>
                        </div>
                        {priceInr > 0 && (
                          <p className="mt-1 text-[11px] text-ink/40">
                            + 18% GST (₹{tax.totalInr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} incl. tax)
                          </p>
                        )}
                      </div>

                      {/* Feature Checklist */}
                      <ul className="space-y-3 border-t border-ink/[0.08] pt-6 text-xs text-ink/80">
                        {plan.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2.5">
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-900 dark:text-emerald-400 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-8 pt-4 space-y-2">
                      {isCurrent ? (
                        <button
                          type="button"
                          disabled
                          className="w-full rounded-xl border border-[#DDE5DF] dark:border-ink/15 bg-ink/[0.06] py-2.5 text-xs font-semibold text-ink/70 cursor-default"
                        >
                          {isTrial ? 'Active 7-Day Trial' : 'Current Active Tier'}
                        </button>
                      ) : plan.tier === 'free' ? (
                        <button
                          type="button"
                          disabled
                          className="w-full rounded-xl border border-[#DDE5DF] dark:border-ink/15 bg-ink/[0.06] py-2.5 text-xs font-semibold text-ink/70 cursor-default"
                        >
                          Default Tier
                        </button>
                      ) : (
                        <>
                          {trialEligible && (plan.tier === 'plus' || plan.tier === 'pro') && (
                            <button
                              type="button"
                              disabled={actionLoading}
                              onClick={() => handleStartTrial(plan.tier as 'plus' | 'pro')}
                              className="w-full rounded-xl border border-emerald-500/40 bg-emerald-500/10 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition flex items-center justify-center gap-1.5 disabled:opacity-50"
                            >
                              <Clock className="h-3.5 w-3.5" />
                              Start 7-Day Free Trial
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={actionLoading}
                            onClick={() => handleUpgrade(plan.tier)}
                            className={`w-full rounded-xl py-2.5 text-xs font-semibold transition flex items-center justify-center gap-2 ${
                              plan.recommended
                                ? 'bg-emerald-900 text-white hover:bg-emerald-900/90 shadow-md shadow-accent/20'
                                : 'border border-ink/20 bg-ink/[0.05] text-ink hover:bg-ink/10'
                            }`}
                          >
                            {actionLoading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                            Pay via Razorpay / UPI QR
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Custom Feature-Based Modular Pricing Builder */}
            <CustomFeaturePricingBuilder
              currentTier={currentTier}
              billingInterval={billingInterval}
              actionLoading={actionLoading}
              onSelectPlan={handleUpgrade}
            />

            {/* Plan Features & Computation Limits Deep Comparison Table */}
            <div className="mt-12">
              <PlanComparisonTable
                currentTier={currentTier as PlanTier}
                actionLoading={actionLoading}
                onUpgrade={handleUpgrade}
                annual={billingInterval === 'yearly'}
              />
            </div>
          </div>
        )}

        {/* Tab 2: GST Billing Profile */}
        {activeTab === 'profile' && (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
            <div className="lg:col-span-2 rounded-2xl border border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel p-6">
              <div className="flex items-center gap-2 mb-6">
                <Building2 className="h-5 w-5 text-emerald-900 dark:text-emerald-400" />
                <h2 className="text-base font-bold text-ink">Statutory GST & Business Details</h2>
              </div>
              <p className="text-xs text-ink/60 -mt-4 mb-6">
                Required for generating B2B Input Tax Credit (ITC) tax invoices under the Indian GST regime.
              </p>

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-ink/70 mb-1">
                    Legal Business / Individual Name <span className="text-rose-700">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={gstProfile.business_name}
                    onChange={(e) => setGstProfile({ ...gstProfile, business_name: e.target.value })}
                    placeholder="e.g. Acme Capital Partners LLP or John Doe"
                    className="w-full rounded-lg border border-[#DDE5DF] dark:border-ink/15 bg-white dark:bg-panel px-3.5 py-2 text-xs text-ink focus:border-emerald-900 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-ink/70 mb-1">
                      15-Digit GSTIN (Optional for B2C)
                    </label>
                    <input
                      type="text"
                      maxLength={15}
                      value={gstProfile.gstin || ''}
                      onChange={handleGstinChange}
                      placeholder="e.g. 27AAPCS1234F1Z5"
                      className="w-full rounded-lg border border-[#DDE5DF] dark:border-ink/15 bg-white dark:bg-panel px-3.5 py-2 text-xs font-mono uppercase placeholder:normal-case text-ink focus:border-emerald-900 focus:outline-none"
                    />
                    {gstinValidation && (
                      <p className={`mt-1 text-[11px] ${gstinValidation.valid ? 'text-emerald-400' : 'text-rose-700'}`}>
                        {gstinValidation.valid ? `✓ Valid GSTIN &bull; ${gstinValidation.stateName}` : gstinValidation.error}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-ink/70 mb-1">Permanent Account Number (PAN)</label>
                    <input
                      type="text"
                      maxLength={10}
                      value={gstProfile.pan || ''}
                      onChange={(e) => setGstProfile({ ...gstProfile, pan: e.target.value.toUpperCase() })}
                      placeholder="e.g. AAPCS1234F"
                      className="w-full rounded-lg border border-[#DDE5DF] dark:border-ink/15 bg-white dark:bg-panel px-3.5 py-2 text-xs font-mono uppercase placeholder:normal-case text-ink focus:border-emerald-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink/70 mb-1">Registered Billing Address</label>
                  <textarea
                    rows={2}
                    value={gstProfile.billing_address}
                    onChange={(e) => setGstProfile({ ...gstProfile, billing_address: e.target.value })}
                    placeholder="Street address, building, floor or suite"
                    className="w-full rounded-lg border border-[#DDE5DF] dark:border-ink/15 bg-white dark:bg-panel px-3.5 py-2 text-xs text-ink focus:border-emerald-900 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-ink/70 mb-1">City</label>
                    <input
                      type="text"
                      value={gstProfile.city}
                      onChange={(e) => setGstProfile({ ...gstProfile, city: e.target.value })}
                      placeholder="e.g. Mumbai"
                      className="w-full rounded-lg border border-[#DDE5DF] dark:border-ink/15 bg-white dark:bg-panel px-3.5 py-2 text-xs text-ink focus:border-emerald-900 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-ink/70 mb-1">State & State Code</label>
                    <select
                      value={gstProfile.state_code}
                      onChange={(e) => {
                        const code = e.target.value;
                        setGstProfile({
                          ...gstProfile,
                          state_code: code,
                          state: GST_STATE_MAP[code] || 'Maharashtra',
                        });
                      }}
                      className="w-full rounded-lg border border-[#DDE5DF] dark:border-ink/15 bg-white dark:bg-panel px-3.5 py-2 text-xs text-ink focus:border-emerald-900 focus:outline-none"
                    >
                      {Object.entries(GST_STATE_MAP)
                        .sort(([a], [b]) => Number(a) - Number(b))
                        .map(([code, name]) => (
                        <option key={code} value={code}>
                          {code} - {name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-ink/70 mb-1">Pincode</label>
                    <input
                      type="text"
                      maxLength={6}
                      value={gstProfile.pincode}
                      onChange={(e) => setGstProfile({ ...gstProfile, pincode: e.target.value })}
                      placeholder="e.g. 400051"
                      className="w-full rounded-lg border border-[#DDE5DF] dark:border-ink/15 bg-white dark:bg-panel px-3.5 py-2 text-xs font-mono text-ink focus:border-emerald-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="pt-4">
                  <button
                    type="submit"
                    disabled={profileSaving}
                    className="rounded-xl bg-emerald-900 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-900/90 disabled:opacity-50"
                  >
                    {profileSaving ? 'Saving Profile...' : 'Save GST Billing Profile'}
                  </button>
                </div>
              </form>
            </div>

            {/* Statutory Tax Summary Panel */}
            <div className="space-y-6">
              <div className="rounded-2xl border border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-white dark:bg-panel p-6 text-xs">
                <h3 className="font-bold text-ink mb-3 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-900 dark:text-emerald-400" /> Tax Nexus & Classification
                </h3>
                <div className="space-y-2 text-ink/70">
                  <p>
                    <span className="text-ink/40">Supplier State:</span> {SELLER_METADATA.state} ({SELLER_METADATA.stateCode})
                  </p>
                  <p>
                    <span className="text-ink/40">Place of Supply:</span> {gstProfile.state} ({gstProfile.state_code})
                  </p>
                  <p>
                    <span className="text-ink/40">Applicable Tax:</span>{' '}
                    {gstProfile.state_code === SELLER_METADATA.stateCode ? (
                      <span className="whitespace-nowrap font-semibold text-emerald-900 dark:text-emerald-400">CGST (9%) + SGST (9%) [Intra-state]</span>
                    ) : (
                      <span className="font-semibold text-emerald-900 dark:text-emerald-400">IGST (18%) [Inter-state]</span>
                    )}
                  </p>
                  <p>
                    <span className="text-ink/40">HSN/SAC Code:</span> <span className="font-mono">{SELLER_METADATA.hsnSac}</span> (Cloud SaaS)
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel/40 p-6 text-xs text-ink/60 space-y-2">
                <p className="font-semibold text-ink/80">Input Tax Credit (ITC) Note:</p>
                <p>
                  If you provide a valid GSTIN registered to your entity, GST invoices will reflect your GSTIN and will be reported to the GSTN portal under GSTR-1, enabling monthly ITC reconciliation.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Tax Invoices History */}
        {activeTab === 'invoices' && (
          <div className="rounded-2xl border border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel overflow-hidden">
            <div className="p-6 border-b border-[#DDE5DF] dark:border-ink/10 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-ink">Tax Invoices History</h2>
                <p className="text-xs text-ink/60 mt-0.5">Official GST-compliant invoices with sequential numbering</p>
              </div>
              <button
                type="button"
                onClick={fetchBillingData}
                className="flex items-center gap-1.5 rounded-lg border border-[#DDE5DF] dark:border-ink/15 px-3 py-1.5 text-xs text-ink/70 transition hover:bg-ink/[0.05]"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </button>
            </div>

            {invoices.length === 0 ? (
              <div className="p-12 text-center text-xs text-ink/50">
                <FileText className="mx-auto h-8 w-8 text-ink/20 mb-3" />
                <p>No invoices generated yet.</p>
                <p className="mt-1 text-ink/40">Invoices will be automatically issued here upon paid subscription cycles.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-white dark:bg-panel text-ink/60 font-semibold">
                      <th className="py-3 px-4">Invoice No</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Plan</th>
                      <th className="py-3 px-4 text-right">Taxable (INR)</th>
                      <th className="py-3 px-4 text-right">GST (18%)</th>
                      <th className="py-3 px-4 text-right">Total (INR)</th>
                      <th className="py-3 px-4 text-center">Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink/[0.06]">
                    {invoices.map((inv) => {
                      const subtotal = inv.subtotal_paisa / 100;
                      const gstTotal = (inv.cgst_paisa + inv.sgst_paisa + inv.igst_paisa) / 100;
                      const total = inv.total_paisa / 100;

                      return (
                        <tr key={inv.id} className="hover:bg-ink/[0.02]">
                          <td className="py-3.5 px-4 font-mono font-medium text-ink">{inv.invoice_number}</td>
                          <td className="py-3.5 px-4 text-ink/70">
                            {new Date(inv.paid_at || inv.created_at).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </td>
                          <td className="py-3.5 px-4 capitalize text-ink/80">{inv.plan_tier}</td>
                          <td className="py-3.5 px-4 text-right font-mono text-ink">₹{subtotal.toLocaleString('en-IN')}</td>
                          <td className="py-3.5 px-4 text-right font-mono text-ink/60">₹{gstTotal.toLocaleString('en-IN')}</td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-emerald-900 dark:text-emerald-400">₹{total.toLocaleString('en-IN')}</td>
                          <td className="py-3.5 px-4 text-center">
                            <span className="rounded bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400 uppercase">
                              {inv.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedInvoice(inv)}
                              className="rounded-lg border border-[#DDE5DF] dark:border-ink/15 bg-ink/[0.03] px-2.5 py-1 text-[11px] font-medium text-ink transition hover:bg-ink/10"
                            >
                              View / PDF
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>

      <Footer className="mt-20" />

      {/* Razorpay Unified Checkout Modal */}
      {checkoutOrder && (
        <RazorpayCheckoutModal
          order={checkoutOrder}
          gstProfile={gstProfile}
          billingInterval={billingInterval}
          onClose={() => setCheckoutOrder(null)}
          onSuccess={() => {
            setCheckoutOrder(null);
            setStatusMessage({
              type: 'success',
              text: `Plan successfully upgraded to ${checkoutOrder.plan_tier.toUpperCase()}! Active entitlement unlocked.`,
            });
            fetchCurrentSubscriptionTier(true);
            fetchBillingData();
          }}
        />
      )}

      {/* Invoice Modal Viewer */}
      {selectedInvoice && <GstInvoiceViewer invoice={selectedInvoice} onClose={() => setSelectedInvoice(null)} />}
    </div>
  );
}
