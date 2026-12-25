// Плакат: заголовок, палитра и рисунок. В базе лежат только имена, рисует components/poster.tsx.
export const PALETTES = {
  indigo: ['#3a2bdb', '#ffffff', '#ff5d73', '#ffc52e'],
  sun: ['#ffc52e', '#1b1430', '#3a2bdb', '#ff5d73'],
  coral: ['#ff6b7d', '#1b1430', '#ffe08a', '#3a2bdb'],
  mint: ['#5fd9b0', '#1b1430', '#ffffff', '#3a2bdb'],
  ink: ['#1b1430', '#ffffff', '#ff5d73', '#5fd9b0'],
  sky: ['#9ad5ff', '#1b1430', '#ffffff', '#ff5d73'],
} as const
export const PATTERNS = ['rings', 'waves', 'rays', 'dots', 'hills', 'blocks'] as const
export type Palette = keyof typeof PALETTES
export type Pattern = (typeof PATTERNS)[number]
export type Poster = { title: string; palette: Palette; pattern: Pattern; seed: number; emoji?: string }

export const TITLE_MAX = 90
const palettes = Object.keys(PALETTES) as Palette[]

export function hash(text: string) {
  let value = 7
  for (const char of text) value = (value * 31 + char.codePointAt(0)!) >>> 0
  return value
}

// Короткая идея целиком становится заголовком, у длинной берём первое предложение.
export function titleOf(idea: string) {
  const text = idea.trim().replace(/\s+/g, ' ')
  if (text.length <= TITLE_MAX) return text
  const sentence = text.match(/^.{10,89}?[.!?…](?=\s)/)?.[0]
  return sentence ?? `${text.slice(0, TITLE_MAX - 1).replace(/\s+\S*$/, '')}…`
}

export function draw(title: string, seed: number): Poster {
  return { title, seed, palette: palettes[seed % palettes.length]!, pattern: PATTERNS[Math.floor(seed / 7) % PATTERNS.length]! }
}

// Чужой или присланный моделью плакат: берём только знакомые значения.
export function cleanPoster(value: unknown): Poster | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, TITLE_MAX) : ''
  if (!title) return null
  const seed = Number.isSafeInteger(raw.seed) ? Math.abs(raw.seed as number) : hash(title)
  const base = draw(title, seed)
  const emoji = typeof raw.emoji === 'string' && /^\p{Extended_Pictographic}/u.test(raw.emoji) ? raw.emoji.slice(0, 16) : undefined
  return {
    ...base,
    ...(palettes.includes(raw.palette as Palette) && { palette: raw.palette as Palette }),
    ...(PATTERNS.includes(raw.pattern as Pattern) && { pattern: raw.pattern as Pattern }),
    ...(emoji && { emoji }),
  }
}
