import 'server-only'

const has = (...names: string[]) => names.every((name) => Boolean(process.env[name]))

// Порядок важен: если ключей несколько, работает первый. Другой выбирает AI_PROVIDER.
export const PROVIDERS = {
  gemini: { name: 'Google Gemini', key: 'GEMINI_API_KEY', notice: 'Сообщения обрабатывает Google Gemini. С бесплатным ключом Google может просматривать их и обучать на них модели: не пишите ничего личного.' },
  deepseek: { name: 'DeepSeek', key: 'DEEPSEEK_API_KEY', notice: 'Сообщения обрабатывает DeepSeek на серверах в Китае: не пишите ничего секретного.' },
  claude: { name: 'Claude', key: 'ANTHROPIC_API_KEY', notice: 'Сообщения обрабатывает Claude компании Anthropic.' },
} as const
export type Provider = keyof typeof PROVIDERS

export function aiProvider(): Provider | null {
  if (!has('SUPABASE_SECRET_KEY')) return null
  const ready = (Object.keys(PROVIDERS) as Provider[]).filter((provider) => has(PROVIDERS[provider].key))
  return ready.find((provider) => provider === process.env.AI_PROVIDER) ?? ready[0] ?? null
}

export function aiNotice() {
  const provider = aiProvider()
  return provider ? PROVIDERS[provider].notice : 'Агент ещё не подключён.'
}

export const billingReady = () => has('STRIPE_SECRET_KEY', 'STRIPE_PRICE_PRO', 'STRIPE_WEBHOOK_SECRET', 'SUPABASE_SECRET_KEY')
