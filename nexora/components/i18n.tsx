'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { translator, type Dict, type Lang, type T } from '@/lib/i18n'

const Context = createContext<{ lang: Lang; t: T }>({ lang: 'ru', t: translator({}) })

// Браузер получает словарь только выбранного языка.
export function I18n({ lang, dict, children }: { lang: Lang; dict: Dict; children: ReactNode }) {
  const value = useMemo(() => ({ lang, t: translator(dict) }), [lang, dict])
  return <Context value={value}>{children}</Context>
}

export const useI18n = () => useContext(Context)
export const useT = () => useContext(Context).t
