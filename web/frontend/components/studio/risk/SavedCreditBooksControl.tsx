'use client';

import { useCallback, useEffect, useState } from 'react';
import { FolderOpen, Save } from 'lucide-react';

export type CreditBookKind = 'credit' | 'counterparty' | 'spread';

interface SavedBook {
  id: string;
  kind: CreditBookKind;
  name: string;
  payload_json: unknown;
  updated_at: string;
}

interface SavedCreditBooksControlProps {
  kind: CreditBookKind;
  getPayload: () => unknown;
  onLoadPayload: (payload: unknown) => void;
}

export function SavedCreditBooksControl({ kind, getPayload, onLoadPayload }: SavedCreditBooksControlProps) {
  const [books, setBooks] = useState<SavedBook[]>([]);
  const [name, setName] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const fetchBooks = useCallback(async () => {
    try {
      const res = await fetch(`/api/risk/books?kind=${encodeURIComponent(kind)}`);
      if (!res.ok) return;
      const json = (await res.json()) as { ok?: boolean; books?: SavedBook[] };
      if (json.ok && Array.isArray(json.books)) {
        setBooks(json.books);
      }
    } catch {
      // silently keep empty list when offline/unauthenticated
    }
  }, [kind]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void fetchBooks();
    });
    return () => {
      active = false;
    };
  }, [fetchBooks]);

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setStatus('Enter a book name first.');
      return;
    }
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch('/api/risk/books', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, name: trimmed, payload: getPayload() }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setStatus(res.status === 401 ? 'Sign in to save books.' : (json.error ?? 'Save failed.'));
        return;
      }
      setName('');
      setStatus(`Saved "${trimmed}".`);
      void fetchBooks();
    } catch {
      setStatus('Network error while saving.');
    } finally {
      setSaving(false);
    }
  };

  const handleLoad = (id: string) => {
    setSelectedId(id);
    const found = books.find((b) => b.id === id);
    if (!found) return;
    onLoadPayload(found.payload_json);
    setStatus(`Loaded "${found.name}".`);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#DDE5DF] bg-white px-3.5 py-2 text-xs shadow-sm dark:border-ink/15 dark:bg-zinc-900">
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Save book as…"
          aria-label="Book name to save"
          maxLength={120}
          className="w-40 rounded-lg border border-ink/15 bg-white px-2.5 py-1 text-xs text-ink focus:border-emerald-600 focus:outline-none dark:bg-zinc-900"
        />
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-900 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50 dark:bg-emerald-700"
        >
          <Save className="h-3 w-3" />
          {saving ? 'Saving…' : 'Save Book'}
        </button>
      </div>
      {books.length > 0 && (
        <div className="flex items-center gap-1.5">
          <FolderOpen className="h-3.5 w-3.5 text-ink/50" />
          <select
            aria-label="Load saved credit book"
            value={selectedId}
            onChange={(e) => handleLoad(e.target.value)}
            className="rounded-lg border border-ink/15 bg-white px-2 py-1 text-xs text-ink focus:border-emerald-600 focus:outline-none dark:bg-zinc-900"
          >
            <option value="">Load saved ({books.length})…</option>
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {status && <span className="ml-auto text-[11px] font-medium text-emerald-800 dark:text-emerald-300">{status}</span>}
    </div>
  );
}
