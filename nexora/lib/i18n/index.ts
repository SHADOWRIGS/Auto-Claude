// Ключ перевода — сама русская фраза. Полноту словарей проверяет npm run test:i18n.
export const LANGS = { ru: 'Русский', he: 'עברית', en: 'English' }
export type Lang = keyof typeof LANGS
export type Dict = Record<string, string>
export type T = (text: string, values?: Record<string, string | number>) => string

export const LOCALES: Record<Lang, string> = { ru: 'ru-RU', he: 'he-IL', en: 'en-US' }

export const translator = (dict: Dict): T => (text, values) =>
  (dict[text] ?? text).replace(/\{(\w+)\}/g, (match, name) => String(values?.[name] ?? match))

export const isLang = (value: unknown): value is Lang => typeof value === 'string' && Object.hasOwn(LANGS, value)

// Первый знакомый язык из настроек браузера. iw — старое обозначение иврита.
export function langFromHeader(header: string | null): Lang {
  for (const part of (header ?? '').split(',')) {
    const code = part.trim().slice(0, 2).toLowerCase().replace('iw', 'he')
    if (isLang(code)) return code
  }
  return 'ru'
}
