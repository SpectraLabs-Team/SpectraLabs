'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Database, Layers, Zap } from 'lucide-react';
import { listDatasetSummaries, type DatasetSummary, type IngestResult } from '@/lib/datasets';
import { loadAllSampleDatasets, SAMPLE_DATASETS } from '@/lib/sampleData';
import { useToast } from '@/components/ui/StudioToast';
import { Badge } from '@/components/ui/primitives';
import { TierGate } from '@/components/ui/TierGate';
import { useSubscriptionTier } from '@/lib/useSubscriptionTier';
import { DatasetDetail } from './data/DatasetDetail';
import { DatasetList } from './data/DatasetList';
import { ProvidersManager } from './data/ProvidersManager';
import { UploadWizard } from './data/UploadWizard';
import { InstrumentsManager } from './instruments/InstrumentsManager';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Studio → Data (M1 Data Studio): upload a CSV and ingest it, browse the workspace's datasets,
 * read their quality reports and charts, and start a backtest on one. The open dataset is kept in
 * the URL (`?tab=data&dataset=<id>`). Viewers browse; editors upload, rename and delete.
 */
export function DataLab() {
  const params = useSearchParams();
  const router = useRouter();
  const [items, setItems] = useState<DatasetSummary[] | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loadingSamples, setLoadingSamples] = useState(false);
  const { success, error: toastError } = useToast();
  const { limits } = useSubscriptionTier();
  const [selected, setSelected] = useState<string | null>(() => {
    const d = params.get('dataset');
    return d && UUID.test(d) ? d : null;
  });
  const [subTab, setSubTab] = useState<'datasets' | 'instruments' | 'providers'>(() => {
    const v = params.get('view');
    return v === 'instruments' ? 'instruments' : v === 'providers' ? 'providers' : 'datasets';
  });
  const detailRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await listDatasetSummaries());
      setError('');
    } catch {
      try {
        setItems(await listDatasetSummaries());
        setError('');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not list datasets.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const existingNames = useMemo(() => new Set((items ?? []).map((d) => d.name)), [items]);
  const missingSamples = useMemo(() => SAMPLE_DATASETS.filter((s) => !existingNames.has(s.name)), [existingNames]);

  const handleLoadSamples = useCallback(async () => {
    if (!canEdit || loadingSamples) return;
    const targets = missingSamples.length > 0 ? missingSamples.map((s) => s.kind) : SAMPLE_DATASETS.map((s) => s.kind);
    setLoadingSamples(true);
    try {
      const res = await loadAllSampleDatasets(undefined, undefined, targets);
      if (res.succeeded.length > 0) {
        success('Sample datasets loaded', `Loaded ${res.succeeded.length} sample dataset${res.succeeded.length > 1 ? 's' : ''} (Uptrend, Crash & recovery, Sideways range).`);
        await load();
      } else {
        toastError('Failed to load sample datasets', 'The ingest did not finish.');
      }
    } catch (e) {
      toastError('Could not load sample datasets', e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setLoadingSamples(false);
    }
  }, [canEdit, loadingSamples, missingSamples, success, toastError, load]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
    fetch('/api/auth/session', { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((s: { workspace?: { role?: string } | null }) => setCanEdit(s.workspace?.role === 'owner' || s.workspace?.role === 'editor'))
      .catch(() => setCanEdit(false));
  }, [load]);

  const select = useCallback((id: string | null) => {
    setSelected(id);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', 'data');
      if (id) url.searchParams.set('dataset', id);
      else url.searchParams.delete('dataset');
      window.history.replaceState(null, '', url.toString());
    } catch {
      /* the URL is a convenience */
    }
    if (id) requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, []);

  /** "Backtest this dataset": the Backtests tab with this version picked in its form. */
  const backtest = useCallback((versionId: string) => router.push(`/studio?tab=backtests&dataset=${versionId}`), [router]);

  const ingested = useCallback(
    async (r: IngestResult) => {
      const list = await listDatasetSummaries().catch(() => null);
      if (!list) return;
      setItems(list);
      const d = list.find((x) => x.name === r.dataset_name);
      if (d) setSelected(d.id);
    },
    [],
  );

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-sm dark:border-ink/15 dark:bg-zinc-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-400">
              <Database className="h-3.5 w-3.5" />
              Data &amp; Market Infrastructure
            </div>
            <h2 className="mt-1 text-xl font-semibold text-ink">Data &amp; Instruments</h2>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-ink/65">
              Upload and audit historical datasets, manage multi-asset contracts, and connect live market data feeds across your workspace.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">{items ? `${items.length} Datasets` : 'Loading…'}</Badge>
            <Badge tone={canEdit ? 'profit' : 'neutral'}>{canEdit ? 'Editor Access' : 'Read Only'}</Badge>
          </div>
        </div>
      </div>

      {/* Subtab toggle: Datasets vs Multi-Asset Instruments */}
      <div data-tour="data-tabs" className="flex items-center gap-2 border-b border-ink/10 pb-3">
        <button
          type="button"
          onClick={() => setSubTab('datasets')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
            subTab === 'datasets'
              ? 'bg-emerald-900 text-white shadow-xs dark:bg-emerald-700'
              : 'bg-white text-ink/70 hover:bg-zinc-50 hover:text-ink dark:bg-zinc-900 dark:hover:bg-zinc-800'
          }`}
        >
          <Database className="h-4 w-4" />
          Datasets & Market Files
        </button>
        <button
          type="button"
          onClick={() => setSubTab('instruments')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
            subTab === 'instruments'
              ? 'bg-emerald-900 text-white shadow-xs dark:bg-emerald-700'
              : 'bg-white text-ink/70 hover:bg-zinc-50 hover:text-ink dark:bg-zinc-900 dark:hover:bg-zinc-800'
          }`}
        >
          <Layers className="h-4 w-4 text-emerald-400" />
          Multi-Asset Instruments & Contracts
        </button>
        <button
          type="button"
          onClick={() => setSubTab('providers')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
            subTab === 'providers'
              ? 'bg-emerald-900 text-white shadow-xs dark:bg-emerald-700'
              : 'bg-white text-ink/70 hover:bg-zinc-50 hover:text-ink dark:bg-zinc-900 dark:hover:bg-zinc-800'
          }`}
        >
          <Zap className="h-4 w-4 text-amber-400" />
          Market Feeds & Connectors
        </button>
      </div>

      {subTab === 'instruments' ? (
        <InstrumentsManager />
      ) : subTab === 'providers' ? (
        <ProvidersManager
          canEdit={canEdit}
          onDatasetCreated={load}
          onViewDatasets={() => setSubTab('datasets')}
        />
      ) : (
        <>
          {uploading && !limits.csvUploadAllowed && (
            <TierGate
              requiredTier="plus"
              compact
              featureName="Custom CSV Dataset Upload"
              description="Free tier includes 3 curated sample datasets. Upgrade to Plus Trader (₹499/mo) to upload custom CSV bar files with automated quality reports."
            >
              <></>
            </TierGate>
          )}
          {uploading && limits.csvUploadAllowed && (
            <UploadWizard
              datasetNames={(items ?? []).map((d) => d.name)}
              onClose={() => setUploading(false)}
              onDone={ingested}
              onBacktest={backtest}
            />
          )}
          <DatasetList
            items={items}
            error={error}
            loading={loading}
            selectedId={selected}
            canEdit={canEdit}
            onSelect={select}
            onRefresh={load}
            onUpload={() => setUploading(true)}
            uploading={uploading}
            onLoadSamples={handleLoadSamples}
            loadingSamples={loadingSamples}
            missingSamplesCount={missingSamples.length}
          />
          <div ref={detailRef} className="scroll-mt-20">
            {selected ? (
              <DatasetDetail
                key={selected}
                datasetId={selected}
                canEdit={canEdit}
                onBacktest={backtest}
                onChanged={load}
                onDeleted={() => {
                  select(null);
                  load();
                }}
              />
            ) : (
              items &&
              items.length > 0 && (
                <div className="flex min-h-[120px] flex-col items-center justify-center gap-2 rounded-2xl border border-neutral-200/80 bg-white p-6 text-center text-sm text-ink/50 shadow-sm dark:border-ink/15 dark:bg-zinc-900">
                  <Database className="h-5 w-5 text-ink/30" />
                  Pick a dataset to see its quality report, charts and versions.
                </div>
              )
            )}
          </div>
        </>
      )}
    </div>
  );
}
