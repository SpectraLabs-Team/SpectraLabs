export type StudioTabId =
  | 'overview'
  | 'intelligence'
  | 'alpha'
  | 'risk'
  | 'risk-center'
  | 'credit-risk'
  | 'counterparty-risk'
  | 'credit-spread-risk'
  | 'paper'
  | 'screener'
  | 'research'
  | 'portfolio'
  | 'data'
  | 'strategies'
  | 'backtests'
  | 'optimization'
  | 'benchmark'
  | 'registry'
  | 'enterprise'
  | 'settings';

export type PersonaId = 'beginner' | 'intermediate' | 'algo_trader' | 'expert';

export interface PersonaPreset {
  id: PersonaId;
  label: string;
  badgeClass: string;
  description: string;
  defaultTabs: StudioTabId[];
}

export const ALL_STUDIO_TABS: StudioTabId[] = [
  'overview',
  'intelligence',
  'alpha',
  'risk',
  'risk-center',
  'credit-risk',
  'counterparty-risk',
  'credit-spread-risk',
  'paper',
  'screener',
  'research',
  'portfolio',
  'data',
  'strategies',
  'backtests',
  'optimization',
  'benchmark',
  'registry',
  'enterprise',
  'settings',
];

export const PERSONA_PRESETS: Record<PersonaId, PersonaPreset> = {
  beginner: {
    id: 'beginner',
    label: 'Beginner',
    badgeClass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
    description: 'Clean essentials: Paper Trading, Screener, Company Research, and Overview.',
    defaultTabs: ['overview', 'intelligence', 'paper', 'screener', 'research', 'settings'],
  },
  intermediate: {
    id: 'intermediate',
    label: 'Intermediate',
    badgeClass: 'border-sky-500/30 bg-sky-500/10 text-sky-400',
    description: 'Adds Backtests, Strategy Studio, Data, and Portfolio Studio.',
    defaultTabs: ['overview', 'paper', 'screener', 'research', 'strategies', 'backtests', 'data', 'portfolio', 'settings'],
  },
  algo_trader: {
    id: 'algo_trader',
    label: 'Algo Trader',
    badgeClass: 'border-amber-500/30 bg-amber-500/10 text-amber-400',
    description: 'Focused on Strategy Studio, Backtests, Optimization, Alpha, and Risk.',
    defaultTabs: [
      'overview',
      'paper',
      'strategies',
      'backtests',
      'optimization',
      'alpha',
      'risk',
      'data',
      'portfolio',
      'screener',
      'settings',
    ],
  },
  expert: {
    id: 'expert',
    label: 'Expert Quant',
    badgeClass: 'border-purple-500/30 bg-purple-500/10 text-purple-400',
    description: 'Full 15-workspace institutional suite including Risk Center, Registry, and Benchmarks.',
    defaultTabs: [...ALL_STUDIO_TABS],
  },
};

export interface WorkspacePrefs {
  persona: PersonaId;
  visibleTabs: StudioTabId[];
  showAllTabs: boolean;
}

const STORAGE_KEY = 'spectra_workspace_prefs_v1';

export function derivePersona(experience: string, purpose?: string, isAdmin?: boolean): PersonaId {
  if (isAdmin) return 'expert';
  const exp = experience.toLowerCase();
  const purp = (purpose || '').toLowerCase();
  if (exp === 'institutional' || exp === 'expert') return 'expert';
  if (exp === 'advanced' || exp === 'algo_trader' || purp === 'research' || purp === 'algo') return 'algo_trader';
  if (exp === 'intermediate' || purp === 'backtesting' || purp === 'portfolio') return 'intermediate';
  return 'beginner';
}

export function getDefaultPrefs(persona: PersonaId = 'expert'): WorkspacePrefs {
  return {
    persona,
    visibleTabs: [...PERSONA_PRESETS[persona].defaultTabs],
    showAllTabs: false,
  };
}

export function normalizeVisibleTabs(tabs: StudioTabId[]): StudioTabId[] {
  const set = new Set<StudioTabId>(tabs.filter((t) => ALL_STUDIO_TABS.includes(t)));
  set.add('settings'); // Safety guard: Settings is always visible
  return ALL_STUDIO_TABS.filter((t) => set.has(t));
}

export function loadWorkspacePrefs(): WorkspacePrefs {
  if (typeof window === 'undefined') return getDefaultPrefs('expert');
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultPrefs('expert');
    const parsed = JSON.parse(raw) as Partial<WorkspacePrefs>;
    const persona: PersonaId = parsed.persona && parsed.persona in PERSONA_PRESETS ? parsed.persona : 'expert';
    const visibleTabs = Array.isArray(parsed.visibleTabs) && parsed.visibleTabs.length > 0
      ? normalizeVisibleTabs(parsed.visibleTabs as StudioTabId[])
      : [...PERSONA_PRESETS[persona].defaultTabs];
    return {
      persona,
      visibleTabs,
      showAllTabs: Boolean(parsed.showAllTabs),
    };
  } catch {
    return getDefaultPrefs('expert');
  }
}

export function saveWorkspacePrefs(prefs: WorkspacePrefs): void {
  if (typeof window === 'undefined') return;
  try {
    const normalized: WorkspacePrefs = {
      ...prefs,
      visibleTabs: normalizeVisibleTabs(prefs.visibleTabs),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    window.dispatchEvent(new CustomEvent('spectra:workspace-prefs-changed', { detail: normalized }));
  } catch {
    // ignore storage errors
  }
}
