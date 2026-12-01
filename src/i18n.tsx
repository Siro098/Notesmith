import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type Language = 'de' | 'en';

const LANG_STORAGE_KEY = 'notesmith-lang';

function loadInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'de' || saved === 'en') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'de';
}

interface I18nContextValue {
  lang: Language;
  isEn: boolean;
  setLang: (next: Language) => void;
  toggleLang: () => void;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'de',
  isEn: false,
  setLang: () => {},
  toggleLang: () => {},
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(loadInitialLanguage);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'de' ? 'en' : 'de');
  }, [lang, setLang]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      isEn: lang === 'en',
      setLang,
      toggleLang,
    }),
    [lang, setLang, toggleLang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

const CATEGORY_EN_MAP: Record<string, string> = {
  Marsch: 'March',
  'Polka & Walzer': 'Polka & Waltz',
  Konzertwerk: 'Concert Piece',
  'Modern & Pop': 'Modern & Pop',
  'Choral / Kirche': 'Chorale / Sacred',
  Sonstiges: 'Other',
};

const CATEGORY_DE_MAP: Record<string, string> = {
  March: 'Marsch',
  'Polka & Waltz': 'Polka & Walzer',
  'Concert Piece': 'Konzertwerk',
  'Chorale / Sacred': 'Choral / Kirche',
  Other: 'Sonstiges',
};

export function displayCategoryName(cat: string, lang: Language): string {
  if (!cat) return cat;
  if (lang === 'en') {
    return CATEGORY_EN_MAP[cat] ?? cat;
  }
  return CATEGORY_DE_MAP[cat] ?? cat;
}

export function displayCardLabel(label: string, lang: Language): string {
  if (!label) return label;
  if (lang === 'en') {
    return label
      .replace(/^S\.(\d+)/, 'P.$1')
      .replace(/\bZeile\b/g, 'Line')
      .replace(/\bAbschnitt\b/g, 'Section')
      .replace(/\bTeil\b/g, 'Part')
      .replace(/^Schluss$/, 'Ending');
  }
  return label
    .replace(/^P\.(\d+)/, 'S.$1')
    .replace(/\bLine\b/g, 'Zeile')
    .replace(/\bSection\b/g, 'Abschnitt')
    .replace(/\bPart\b/g, 'Teil')
    .replace(/^Ending$/, 'Schluss');
}
