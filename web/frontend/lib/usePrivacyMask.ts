'use client';

import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'spectra_hide_pnl_v1';
const EVENT_NAME = 'spectra:privacy-mask-changed';

export function maskValue(formatted: string, hidden: boolean): string {
  return hidden ? '••••••' : formatted;
}

export function usePrivacyMask() {
  const [hidden, setHidden] = useState<boolean>(false);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY) === '1';
      queueMicrotask(() => setHidden(stored));
    } catch {
      // ignore storage errors
    }
    const onChanged = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      if (typeof detail === 'boolean') setHidden(detail);
    };
    window.addEventListener(EVENT_NAME, onChanged);
    return () => window.removeEventListener(EVENT_NAME, onChanged);
  }, []);

  const toggle = useCallback(() => {
    const next = !hidden;
    setHidden(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
      window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: next }));
    } catch {
      // ignore storage errors
    }
  }, [hidden]);

  return { hidden, toggle };
}
