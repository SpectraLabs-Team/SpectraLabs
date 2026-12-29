'use client';

import { useEffect, useState } from 'react';
import { request } from '@/lib/api';
import type { Experiment } from '../ExperimentRegistry';

type ExperimentNoteDetail = {
  id: string;
  body: string;
  author_email: string | null;
  created_at: string;
};

export function ExperimentsListCard({
  items,
  selected,
  selectedExperiment,
  onSelect,
  onFork,
  expNote,
  onExpNoteChange,
  savingNote,
  onAddNote,
  onChanged,
}: {
  items: Experiment[];
  selected: string;
  selectedExperiment: Experiment | null;
  onSelect: (id: string) => void;
  onFork: (exp: Experiment) => void;
  expNote: string;
  onExpNoteChange: (value: string) => void;
  savingNote: boolean;
  onAddNote: (event: React.FormEvent<HTMLFormElement>) => void;
  onChanged: () => void;
}) {
  const [noteDetails, setNoteDetails] = useState<ExperimentNoteDetail[]>([]);
  const [editingHypothesis, setEditingHypothesis] = useState(false);
  const [hypothesisDraft, setHypothesisDraft] = useState('');
  const [savingHypothesis, setSavingHypothesis] = useState(false);
  const expId = selectedExperiment?.id ?? '';
  const noteCount = selectedExperiment?.notes.length ?? 0;

  const saveHypothesis = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedExperiment) return;
    setSavingHypothesis(true);
    try {
      await request(`/api/v1/experiments/${encodeURIComponent(selectedExperiment.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ hypothesis: hypothesisDraft }),
      });
      setEditingHypothesis(false);
      onChanged();
    } finally {
      setSavingHypothesis(false);
    }
  };

  const archiveExperiment = async () => {
    if (!selectedExperiment) return;
    await request(`/api/v1/experiments/${encodeURIComponent(selectedExperiment.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ archived: true }),
    });
    onChanged();
  };

  useEffect(() => {
    if (!expId) {
      const id = requestAnimationFrame(() => setNoteDetails([]));
      return () => cancelAnimationFrame(id);
    }
    let cancelled = false;
    void request<{ items: ExperimentNoteDetail[] }>(`/api/v1/experiments/${encodeURIComponent(expId)}/notes`)
      .then((res) => {
        if (!cancelled) setNoteDetails(res.items ?? []);
      })
      .catch(() => {
        if (!cancelled) setNoteDetails([]);
      });
    return () => {
      cancelled = true;
    };
  }, [expId, noteCount]);

  return (
    <div data-tour="registry-runs" className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
      <h2 className="text-base font-semibold text-ink">
        Experiments <span className="font-mono text-xs text-ink/40">{items.length}</span>
      </h2>
      <div className="mt-3 space-y-2">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            aria-pressed={selected === item.id}
            className={`w-full rounded-xl border p-3 text-left transition ${
              selected === item.id
                ? 'border-ink/[0.08] border-l-4 border-l-emerald-900 dark:border-l-emerald-500 bg-white dark:bg-zinc-900 shadow-xs'
                : 'border-ink/[0.08] bg-white dark:bg-zinc-900 hover:border-ink/20'
            }`}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="font-semibold text-ink">{item.name}</span>
              <span
                className="shrink-0 rounded-full bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-ink/55"
                title={`${item.succeeded_count} succeeded`}
              >
                {item.run_count} {item.run_count === 1 ? 'run' : 'runs'}
              </span>
            </span>
            <span className="mt-1 block line-clamp-2 text-xs text-ink/55">{item.hypothesis || 'No hypothesis added.'}</span>
            <span className="mt-2.5 flex items-center justify-between gap-1">
              <span className="flex flex-wrap gap-1">
                {item.tags.map((tag) => (
                  <span key={tag} className="rounded-full bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-ink/55">
                    {tag}
                  </span>
                ))}
              </span>
              <span
                onClick={(e) => {
                  e.stopPropagation();
                  onFork(item);
                }}
                className="rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-800 px-2 py-0.5 text-[10.5px] font-medium text-ink transition hover:border-emerald-900/30 hover:text-emerald-900 dark:hover:border-emerald-500/40 dark:hover:text-emerald-400 cursor-pointer"
                title="Fork / branch a child experiment from this"
              >
                + Branch
              </span>
            </span>
          </button>
        ))}
        {!items.length && (
          <p className="rounded-lg border border-dashed border-ink/15 p-4 text-sm text-ink/45">
            Create an experiment to start recording research.
          </p>
        )}
      </div>

      {selectedExperiment && (
        <div className="mt-4 border-t border-ink/10 pt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-ink/70">
              Manage {selectedExperiment.name}
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setHypothesisDraft(selectedExperiment.hypothesis);
                  setEditingHypothesis((prev) => !prev);
                }}
                className="rounded-lg border border-ink/10 bg-zinc-50 dark:bg-zinc-800/60 px-2 py-0.5 text-[11px] font-medium text-ink/70 hover:text-emerald-900 dark:hover:text-emerald-400 transition"
              >
                {editingHypothesis ? 'Cancel' : 'Edit hypothesis'}
              </button>
              <button
                type="button"
                onClick={() => void archiveExperiment()}
                className="rounded-lg border border-ink/10 bg-zinc-50 dark:bg-zinc-800/60 px-2 py-0.5 text-[11px] font-medium text-ink/60 hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-400 transition"
                title="Archive this experiment"
              >
                Archive
              </button>
            </div>
          </div>
          {editingHypothesis && (
            <form onSubmit={saveHypothesis} className="mb-3 space-y-2">
              <textarea
                value={hypothesisDraft}
                onChange={(event) => setHypothesisDraft(event.target.value)}
                maxLength={10000}
                className="input min-h-16 w-full resize-y text-xs"
                placeholder="Update experiment hypothesis..."
              />
              <button
                disabled={savingHypothesis}
                className="rounded-xl bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-emerald-700 transition hover:opacity-90 disabled:opacity-50"
              >
                Save hypothesis
              </button>
            </form>
          )}
          <h3 className="text-xs font-semibold text-ink/70">
            Experiment Notes <span className="font-mono text-[10px] text-ink/40">{selectedExperiment.notes.length}</span>
          </h3>
          {noteDetails.length > 0 ? (
            <ul className="mt-2 space-y-1.5">
              {noteDetails.map((n) => (
                <li key={n.id} className="rounded-lg bg-zinc-50 dark:bg-zinc-800/60 px-3 py-2 text-xs text-ink/75">
                  <p>{n.body}</p>
                  <p className="mt-1 flex items-center justify-between gap-2 font-mono text-[10px] text-ink/45">
                    <span>{n.author_email ?? 'Unknown author'}</span>
                    <span>{n.created_at.slice(0, 10)}</span>
                  </p>
                </li>
              ))}
            </ul>
          ) : selectedExperiment.notes.length > 0 ? (
            <ul className="mt-2 space-y-1.5">
              {selectedExperiment.notes.map((text, idx) => (
                <li key={idx} className="rounded-lg bg-zinc-50 dark:bg-zinc-800/60 px-3 py-2 text-xs text-ink/75">
                  {text}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1.5 text-xs text-ink/45">No notes yet for {selectedExperiment.name}.</p>
          )}
          <form onSubmit={onAddNote} className="mt-2 flex gap-2">
            <input
              value={expNote}
              onChange={(event) => onExpNoteChange(event.target.value)}
              maxLength={2000}
              placeholder="Add a research note..."
              className="input min-w-0 flex-1 text-xs"
            />
            <button
              disabled={savingNote || !expNote.trim()}
              className="rounded-xl bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-emerald-700 transition hover:opacity-90 disabled:opacity-50"
            >
              Add
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
