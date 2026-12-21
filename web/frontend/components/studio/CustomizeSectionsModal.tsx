'use client';

import type { ComponentType } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { PERSONA_PRESETS, type PersonaId, type StudioTabId } from '@/lib/workspacePersona';
import { cn } from '@/lib/utils';

export interface CustomizeTabItem {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

export function CustomizeSectionsModal({
  open,
  onClose,
  tabs,
  persona,
  visibleTabs,
  onApplyPersona,
  onToggleTab,
}: {
  open: boolean;
  onClose: () => void;
  tabs: readonly CustomizeTabItem[];
  persona: PersonaId;
  visibleTabs: StudioTabId[];
  onApplyPersona: (pid: PersonaId) => void;
  onToggleTab: (id: StudioTabId) => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
        }}
        className="max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#DDE5DF] bg-white dark:border-ink/15 dark:bg-panel p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-ink">Customize Workspace</h2>
            <p className="mt-0.5 text-xs text-ink/60">Pick a profile preset or toggle individual sections on/off anytime.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-ink/50 hover:bg-ink/5 hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4">
          <p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-ink/50">Profile Tag</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(Object.keys(PERSONA_PRESETS) as PersonaId[]).map((pid) => {
              const p = PERSONA_PRESETS[pid];
              const active = persona === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => onApplyPersona(pid)}
                  className={cn(
                    'rounded-xl border p-2.5 text-left transition',
                    active ? 'border-emerald-500 bg-emerald-900/10' : 'border-ink/10 bg-ink/[0.02] hover:border-ink/25'
                  )}
                >
                  <div className="text-xs font-bold text-ink">{p.label}</div>
                  <div className="mt-0.5 text-[10px] text-ink/55">
                    {p.defaultTabs.filter((id) => tabs.some((t) => t.id === id)).length} tabs
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <p className="font-mono text-[10px] uppercase tracking-wider text-ink/50">Visible Sections</p>
            <button
              type="button"
              onClick={() => onApplyPersona(persona)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-900 dark:text-emerald-400 hover:underline"
            >
              <RotateCcw className="h-3 w-3" /> Reset to {PERSONA_PRESETS[persona].label}
            </button>
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {tabs.map((t) => {
              const checked = visibleTabs.includes(t.id as StudioTabId) || t.id === 'settings';
              const locked = t.id === 'settings';
              return (
                <label
                  key={t.id}
                  className={cn(
                    'flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs transition',
                    checked ? 'border-emerald-500/30 bg-emerald-900/[0.06] text-ink' : 'border-ink/10 text-ink/60 hover:bg-ink/[0.03]',
                    locked && 'cursor-not-allowed opacity-75'
                  )}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={locked}
                      onChange={() => onToggleTab(t.id as StudioTabId)}
                      className="rounded border-ink/30 accent-emerald-900 text-emerald-900 dark:text-emerald-400 focus:ring-emerald-900"
                    />
                    <t.icon className="h-3.5 w-3.5 text-ink/60" />
                    <span className="font-medium">{t.label}</span>
                  </span>
                  {locked && <span className="text-[10px] text-ink/45">Required</span>}
                </label>
              );
            })}
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:brightness-110"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
