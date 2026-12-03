import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import en, { type Dict } from './en';
import es from './es';

/**
 * Tiny translation layer (English and Spanish).
 * `es` is typed as `Dict`, so a key missing in Spanish fails `npm run typecheck`.
 */
export type Lang = 'en' | 'es';
export type Key = keyof Dict;
type Args<K extends Key> = Dict[K] extends (...a: infer A) => string ? A : [];

const DICTS: Record<Lang, Dict> = { en, es };
const STORAGE_KEY = 'gymbuddy.lang';

function phoneLanguage(): Lang {
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  return langs.some((l) => l?.toLowerCase().startsWith('es')) ? 'es' : 'en';
}

/** Saved choice on this device, or null for "follow the phone". */
export function savedChoice(): Lang | null {
  const v = localStorage.getItem(STORAGE_KEY);
  return v === 'en' || v === 'es' ? v : null;
}

let current: Lang = savedChoice() ?? phoneLanguage();
document.documentElement.lang = current;

export const getLang = () => current;

/** Locale for dates and numbers: the phone's own variant when it matches (es-CL, en-GB...). */
export function locale(): string {
  const phone = navigator.language ?? '';
  return phone.toLowerCase().startsWith(current) ? phone : current;
}

export function t<K extends Key>(key: K, ...args: Args<K>): string {
  const v = DICTS[current][key] as string | ((...a: unknown[]) => string);
  return typeof v === 'function' ? v(...args) : v;
}

/** Server errors come with a stable code; show our own text for it when we have one. */
export function errorText(code: string | undefined, fallback: string): string {
  const key = `error.${code}` as Key;
  return code && key in DICTS[current] ? (DICTS[current][key] as string) : fallback;
}

// ---------- React ----------
interface LangCtx {
  lang: Lang;
  /** The user's explicit choice, or null when following the phone. */
  choice: Lang | null;
  setChoice: (choice: Lang | null) => void;
  t: typeof t;
}
const LangContext = createContext<LangCtx>(null!);

export function LangProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] = useState<Lang | null>(savedChoice());
  const [lang, setLang] = useState<Lang>(current);

  const setChoice = useCallback((c: Lang | null) => {
    if (c) localStorage.setItem(STORAGE_KEY, c);
    else localStorage.removeItem(STORAGE_KEY);
    current = c ?? phoneLanguage();
    document.documentElement.lang = current;
    setChoiceState(c);
    setLang(current);
  }, []);

  // `t` is a new function per language so memoised children re-render on a switch.
  const value = useMemo<LangCtx>(
    () => ({ lang, choice, setChoice, t: ((key, ...args) => t(key, ...args)) as typeof t }),
    [lang, choice, setChoice],
  );
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export const useT = () => useContext(LangContext);
