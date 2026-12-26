'use client'

import { LANGS, type Lang } from '@/lib/i18n'
import { useI18n } from './i18n'

function remember(name: string, value: string) {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`
}

export function LangSwitch({ label }: { label?: string }) {
  const { lang, t } = useI18n()
  const select = (
    <select
      className={label ? undefined : 'lang'}
      aria-label={t('Язык')}
      value={lang}
      onChange={(event) => {
        remember('lang', event.target.value)
        window.location.reload()
      }}
    >
      {(Object.keys(LANGS) as Lang[]).map((key) => <option key={key} value={key}>{LANGS[key]}</option>)}
    </select>
  )
  return label ? <label>{label}{select}</label> : select
}

export function ThemeSwitch({ theme }: { theme: string }) {
  const { t } = useI18n()
  return (
    <label>
      {t('Тема')}
      <select
        defaultValue={theme}
        onChange={(event) => {
          remember('theme', event.target.value)
          document.documentElement.dataset.theme = event.target.value
        }}
      >
        <option value="auto">{t('Как на устройстве')}</option>
        <option value="light">{t('Светлая')}</option>
        <option value="dark">{t('Тёмная')}</option>
      </select>
    </label>
  )
}
