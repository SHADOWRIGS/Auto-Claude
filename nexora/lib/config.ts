import 'server-only'

const has = (...names: string[]) => names.every((name) => Boolean(process.env[name]))

export const aiReady = () => has('ANTHROPIC_API_KEY', 'SUPABASE_SECRET_KEY')
export const billingReady = () => has('STRIPE_SECRET_KEY', 'STRIPE_PRICE_PRO', 'STRIPE_WEBHOOK_SECRET', 'SUPABASE_SECRET_KEY')
