import 'server-only'
import Stripe from 'stripe'
import { LOCALES, type Lang } from './i18n'
import { getT } from './i18n/server'

export function stripeClient() {
  // STRIPE_API_BASE нужен только тестам.
  const base = process.env.STRIPE_API_BASE ? new URL(process.env.STRIPE_API_BASE) : null
  return new Stripe(process.env.STRIPE_SECRET_KEY!, {
    ...(base && { host: base.hostname, port: base.port, protocol: 'http' as const }),
  })
}

export async function proPrice(lang: Lang) {
  try {
    const price = await stripeClient().prices.retrieve(process.env.STRIPE_PRICE_PRO!)
    if (!price.active || price.unit_amount === null || !price.recurring) return null
    const amount = new Intl.NumberFormat(LOCALES[lang], { style: 'currency', currency: price.currency, minimumFractionDigits: 0 })
    const { interval, interval_count } = price.recurring
    const periods: Record<string, string> = { month: 'в месяц', year: 'в год', week: 'в неделю', day: 'в день' }
    const period = interval_count === 1 && periods[interval]
    return period ? `${amount.format(price.unit_amount / 100)} ${(await getT())(period)}` : null
  } catch (cause) {
    console.error('stripe price', cause instanceof Error ? cause.message : cause)
    return null
  }
}
