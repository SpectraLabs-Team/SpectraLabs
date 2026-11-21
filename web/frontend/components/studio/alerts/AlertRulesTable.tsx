'use client';

import React, { useEffect, useState } from 'react';
import {
  Bell,
  Plus,
  Play,
  Trash2,
  CheckCircle,
  AlertTriangle,
  Loader2,
  RefreshCw,
  Code2,
  TrendingUp,
  TrendingDown,
  Percent,
} from 'lucide-react';
import { FormulaAlertModal } from './FormulaAlertModal';

export interface AlertRuleItem {
  id: string;
  name: string;
  condition_type: string;
  symbol: string | null;
  formula: string | null;
  target_price: number | null;
  baseline_price: number | null;
  pct_threshold: number | null;
  frequency: string;
  min_interval_seconds: number;
  active: boolean;
  last_triggered_at: string | null;
  trigger_count: number;
  created_at: string;
  updated_at: string;
}

export function AlertRulesTable() {
  const [rules, setRules] = useState<AlertRuleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AlertRuleItem | null>(null);

  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<string | null>(null);

  const [testingId, setTestingId] = useState<string | null>(null);
  const [testOutcome, setTestOutcome] = useState<{ id: string; message: string; satisfied: boolean } | null>(null);

  async function loadRules() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/alerts/rules');
      if (!res.ok) {
        throw new Error('Failed to load alert rules.');
      }
      const data = await res.json();
      setRules(data.rules || []);
    } catch (err: any) {
      setError(err.message || 'Error fetching alert rules.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      loadRules();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  async function toggleActive(rule: AlertRuleItem) {
    const updatedState = !rule.active;
    setRules((prev) =>
      prev.map((r) => (r.id === rule.id ? { ...r, active: updatedState } : r))
    );

    try {
      const res = await fetch(`/api/v1/alerts/rules/${rule.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: updatedState }),
      });
      if (!res.ok) {
        // Rollback on failure
        setRules((prev) =>
          prev.map((r) => (r.id === rule.id ? { ...r, active: rule.active } : r))
        );
      }
    } catch {
      setRules((prev) =>
        prev.map((r) => (r.id === rule.id ? { ...r, active: rule.active } : r))
      );
    }
  }

  async function deleteRule(id: string) {
    if (!confirm('Are you sure you want to delete this alert rule?')) return;
    try {
      const res = await fetch(`/api/v1/alerts/rules/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setRules((prev) => prev.filter((r) => r.id !== id));
      }
    } catch (err) {
      console.error('Failed to delete alert rule', err);
    }
  }

  async function runDryTest(rule: AlertRuleItem) {
    setTestingId(rule.id);
    setTestOutcome(null);
    try {
      const res = await fetch(`/api/v1/alerts/rules/${rule.id}/dry-run`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setTestOutcome({
          id: rule.id,
          message: data.message || 'Dry run completed.',
          satisfied: !!data.satisfied,
        });
      } else {
        setTestOutcome({
          id: rule.id,
          message: data.message || 'Dry run error.',
          satisfied: false,
        });
      }
    } catch (err: any) {
      setTestOutcome({
        id: rule.id,
        message: err.message || 'Failed to execute dry-run test.',
        satisfied: false,
      });
    } finally {
      setTestingId(null);
    }
  }

  async function handleScanNow() {
    setScanning(true);
    setScanResult(null);
    try {
      const res = await fetch('/api/v1/alerts/rules/scan-now', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setScanResult(
          `Scanner finished: evaluated ${data.scanned_rules_count} rules, triggered ${data.triggered_rules_count} alerts.`
        );
        loadRules();
      } else {
        setScanResult(data.message || 'Scanner execution failed.');
      }
    } catch (err: any) {
      setScanResult(err.message || 'Scanner network error.');
    } finally {
      setScanning(false);
    }
  }

  function renderConditionBadge(rule: AlertRuleItem) {
    switch (rule.condition_type) {
      case 'formula':
        return (
          <div className="flex items-center gap-1.5 font-mono text-xs text-primary bg-primary/10 px-2.5 py-1 rounded-md border border-primary/20 max-w-xs truncate">
            <Code2 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{rule.formula}</span>
          </div>
        );
      case 'price_above':
        return (
          <div className="flex items-center gap-1.5 text-xs text-emerald-600 bg-emerald-500/10 px-2.5 py-1 rounded-md border border-emerald-500/20 font-medium">
            <TrendingUp className="h-3.5 w-3.5 shrink-0" />
            <span>&gt;= ₹{rule.target_price?.toLocaleString('en-IN')}</span>
          </div>
        );
      case 'price_below':
        return (
          <div className="flex items-center gap-1.5 text-xs text-amber-600 bg-amber-500/10 px-2.5 py-1 rounded-md border border-amber-500/20 font-medium">
            <TrendingDown className="h-3.5 w-3.5 shrink-0" />
            <span>&lt;= ₹{rule.target_price?.toLocaleString('en-IN')}</span>
          </div>
        );
      case 'percent_move':
        return (
          <div className="flex items-center gap-1.5 text-xs text-indigo-600 bg-indigo-500/10 px-2.5 py-1 rounded-md border border-indigo-500/20 font-medium">
            <Percent className="h-3.5 w-3.5 shrink-0" />
            <span>&plusmn;{((rule.pct_threshold || 0) * 100).toFixed(1)}% from ₹{rule.baseline_price}</span>
          </div>
        );
      default:
        return (
          <span className="text-xs text-muted-foreground uppercase">{rule.condition_type}</span>
        );
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Bell className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-foreground">Market &amp; Formula Alerts (M41)</h3>
            <p className="text-xs text-muted-foreground">
              Scheduled EOD scanner daemon evaluating technical formulas, price thresholds, and screen alerts
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={scanning}
            onClick={handleScanNow}
            className="flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted transition-colors disabled:opacity-50"
          >
            {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Scan Market Now
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingRule(null);
              setModalOpen(true);
            }}
            className="flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors shadow-sm"
          >
            <Plus className="h-3.5 w-3.5" />
            New Alert Rule
          </button>
        </div>
      </div>

      {scanResult && (
        <div className="border-b border-border bg-muted/40 px-5 py-2.5 text-xs flex items-center justify-between text-muted-foreground">
          <span>{scanResult}</span>
          <button onClick={() => setScanResult(null)} className="text-foreground hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto">
        {loading ? (
          <div className="flex items-center justify-center p-12 text-muted-foreground text-sm gap-2">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span>Loading alert rules...</span>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-sm text-destructive">{error}</div>
        ) : rules.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Bell className="h-10 w-10 text-muted-foreground/40 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">No alert rules configured</p>
              <p className="text-xs text-muted-foreground">
                Create a formula rule to have the EOD scanner monitor your technical criteria automatically.
              </p>
            </div>
            <button
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" /> Create Alert Rule
            </button>
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/20 text-muted-foreground uppercase text-[11px] tracking-wider">
              <tr>
                <th className="py-3 px-4 w-12 text-center">Active</th>
                <th className="py-3 px-4">Rule Name</th>
                <th className="py-3 px-4">Target</th>
                <th className="py-3 px-4">Condition</th>
                <th className="py-3 px-4">Policy</th>
                <th className="py-3 px-4">Fired</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rules.map((rule) => (
                <tr key={rule.id} className="hover:bg-muted/30 transition-colors">
                  {/* Active Toggle Switch */}
                  <td className="py-3 px-4 text-center">
                    <button
                      type="button"
                      onClick={() => toggleActive(rule)}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        rule.active ? 'bg-primary' : 'bg-muted'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-background shadow ring-0 transition duration-200 ease-in-out ${
                          rule.active ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </td>

                  {/* Name */}
                  <td className="py-3 px-4 font-semibold text-foreground">
                    <div>{rule.name}</div>
                    {testOutcome?.id === rule.id && (
                      <div
                        className={`mt-1.5 rounded px-2 py-0.5 text-[10px] inline-flex items-center gap-1 ${
                          testOutcome.satisfied
                            ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
                            : 'bg-amber-500/10 text-amber-600 border border-amber-500/20'
                        }`}
                      >
                        {testOutcome.satisfied ? (
                          <CheckCircle className="h-3 w-3" />
                        ) : (
                          <AlertTriangle className="h-3 w-3" />
                        )}
                        <span>{testOutcome.message}</span>
                      </div>
                    )}
                  </td>

                  {/* Symbol */}
                  <td className="py-3 px-4">
                    <span className="font-mono font-bold text-foreground bg-muted px-2 py-0.5 rounded text-[11px]">
                      {rule.symbol || 'UNIVERSAL'}
                    </span>
                  </td>

                  {/* Condition Badge */}
                  <td className="py-3 px-4">{renderConditionBadge(rule)}</td>

                  {/* Policy */}
                  <td className="py-3 px-4 text-muted-foreground">
                    <div className="flex flex-col">
                      <span className="capitalize font-medium text-foreground">
                        {rule.frequency.replace('_', ' ')}
                      </span>
                      <span className="text-[10px]">
                        {rule.min_interval_seconds >= 86400 ? 'EOD 3:45 PM IST' : `${rule.min_interval_seconds}s`}
                      </span>
                    </div>
                  </td>

                  {/* Triggered Count */}
                  <td className="py-3 px-4 text-muted-foreground">
                    <div>{rule.trigger_count} times</div>
                    {rule.last_triggered_at && (
                      <div className="text-[10px] text-muted-foreground/70">
                        {new Date(rule.last_triggered_at).toLocaleDateString()}
                      </div>
                    )}
                  </td>

                  {/* Actions */}
                  <td className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        title="Dry Run Test"
                        disabled={testingId === rule.id}
                        onClick={() => runDryTest(rule)}
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-50"
                      >
                        {testingId === rule.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Play className="h-4 w-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        title="Delete Rule"
                        onClick={() => deleteRule(rule.id)}
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Modal */}
      <FormulaAlertModal
        open={modalOpen}
        initialRule={editingRule}
        onClose={() => {
          setModalOpen(false);
          setEditingRule(null);
        }}
        onRuleCreated={(newRule) => {
          setRules((prev) => [newRule, ...prev]);
        }}
      />
    </div>
  );
}
