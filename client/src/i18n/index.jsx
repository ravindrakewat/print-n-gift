import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Languages } from 'lucide-react';
import { rebrand } from '../config/brand';

// The Hindi dictionary is a separate download, fetched only when someone picks Hindi, so
// English visitors (most ad traffic) get a smaller, faster page.
let hi = null;
let loading = null;
const loadHindi = () => {
  if (!loading) loading = import('./hi').then((m) => (hi = m.default));
  return loading;
};

/**
 * Hindi / English for the store and the admin panel.
 *
 * Text is written in English in the code and wrapped in t('…'). In Hindi mode the English
 * text is looked up in ./hi.js; anything not translated yet simply shows in English, so a
 * missing entry never breaks a page. Use {name} placeholders for values:
 *   t('Order {number} created', { number })
 * The choice is remembered on this device.
 */

const KEY = 'png_lang';
const readLang = () => {
  try {
    return localStorage.getItem(KEY) === 'hi' ? 'hi' : 'en';
  } catch (_) {
    return 'en';
  }
};

const fill = (text, vars) => (vars ? text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m)) : text); // keeps 0

/** Translate without a component (e.g. inside helpers). Prefer useT() in components. */
export const translate = (lang, text, vars) => {
  if (typeof text !== 'string' || !text) return text;
  return rebrand(fill(lang === 'hi' && hi ? hi[text] ?? text : text, vars));
};

// The language currently shown. Set while rendering so plain t() calls in any component
// follow the switch (the whole app re-renders when the language changes; see App.jsx).
let current = readLang();

/** Translate in the current language. Safe to call anywhere during render. */
export const t = (text, vars) => translate(current, text, vars);

const LangContext = createContext({ lang: 'en', setLang: () => {}, t: (s, v) => translate('en', s, v) });

export const LanguageProvider = ({ children }) => {
  const [lang, setLangState] = useState(readLang);
  const [, setLoaded] = useState(false);
  current = lang;

  // Fetch the dictionary the first time Hindi is needed, then re-render with it.
  useEffect(() => {
    if (lang === 'hi' && !hi) loadHindi().then(() => setLoaded(true)).catch(() => {});
  }, [lang]);

  useEffect(() => {
    document.documentElement.lang = lang === 'hi' ? 'hi' : 'en';
    try {
      localStorage.setItem(KEY, lang);
    } catch (_) {}
  }, [lang]);

  const setLang = useCallback((l) => setLangState(l === 'hi' ? 'hi' : 'en'), []);
  const ready = lang !== 'hi' || Boolean(hi);
  const t = useCallback((text, vars) => translate(lang, text, vars), [lang, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const value = useMemo(() => ({ lang, setLang, t, ready }), [lang, setLang, t, ready]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
};

export const useT = () => useContext(LangContext);

/** Button that switches between English and हिंदी. */
export const LanguageToggle = ({ className = '', compact = false }) => {
  const { lang, setLang } = useT();
  const next = lang === 'hi' ? 'en' : 'hi';
  return (
    <button
      type="button"
      className={`lang-toggle ${className}`}
      onClick={() => setLang(next)}
      aria-label={next === 'hi' ? 'हिंदी में देखें' : 'View in English'}
      title={next === 'hi' ? 'हिंदी में देखें' : 'View in English'}
      lang={next}
    >
      <Languages size={16} aria-hidden="true" />
      <span>{compact ? (next === 'hi' ? 'हिं' : 'EN') : next === 'hi' ? 'हिंदी' : 'English'}</span>
    </button>
  );
};
