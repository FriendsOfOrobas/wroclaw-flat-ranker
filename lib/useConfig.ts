'use client';
import { useEffect, useState } from 'react';
import { DEFAULT_CONFIG, type Config } from './scoring';

const KEY = 'wfr-config';

/** Scoring config persisted in localStorage, shared by ranking and map. */
export function useConfig() {
  const [config, setConfig] = useState<Config>(DEFAULT_CONFIG);
  useEffect(() => {
    try {
      const s = localStorage.getItem(KEY);
      if (s) setConfig({ ...DEFAULT_CONFIG, ...JSON.parse(s) });
    } catch {}
  }, []);
  const update = (c: Config) => {
    setConfig(c);
    try { localStorage.setItem(KEY, JSON.stringify(c)); } catch {}
  };
  return [config, update] as const;
}
