// Каждая русская фраза интерфейса должна быть переведена. Запуск: npm run test:i18n
import { globSync, readFileSync } from 'node:fs'

const SKIP = /^lib\/(make|ai|env|service)\.ts$|^lib\/i18n\/|actions\.ts$/
const phrases = new Map()
for (const file of globSync('{app,components,lib}/**/*.{ts,tsx}')) {
  if (SKIP.test(file.replaceAll('\\', '/'))) continue
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const code = line.replace(/(^|\s)\/\/.*$/, '').replace(/throw new Error\([^)]*\)/, '')
    for (const [, text] of code.matchAll(/'([^']*[А-Яа-яЁё][^']*)'/g)) phrases.set(text, file)
    // Русский текст вне кавычек перевести нельзя.
    const rest = code.replace(/'[^']*'/g, '').replace(/\{?\/\*.*?\*\/\}?/g, '')
    if (/[А-Яа-яЁё]/.test(rest)) phrases.set(`${line.trim()} (не обёрнуто)`, file)
  }
}
const load = (lang) => Object.fromEntries(
  [...readFileSync(`lib/i18n/${lang}.ts`, 'utf8').matchAll(/^ {2}'((?:[^'\\]|\\.)*)': ("(?:[^"\\]|\\.)*"),$/gm)].map(([, key, value]) => [key, JSON.parse(value)]))
const slots = (text) => (text.match(/\{\w+\}/g) ?? []).sort().join()

let failed = 0
for (const lang of ['en', 'he']) {
  const dict = load(lang)
  for (const [text, file] of phrases) {
    if (dict[text] && slots(dict[text]) === slots(text)) continue
    failed++
    console.error(`${lang}\t${file}\t${text}`)
  }
  for (const key of Object.keys(dict)) if (!phrases.has(key)) console.warn(`${lang}: лишний перевод «${key}»`)
}
if (failed) process.exit(1)
console.log(`OK: переведено фраз: ${phrases.size}`)
