import 'server-only'
import Stripe from 'stripe'

export function stripeClient() {
  // STRIPE_API_BASE нужен только тестам.
  const base = process.env.STRIPE_API_BASE ? new URL(process.env.STRIPE_API_BASE) : null
  return new Stripe(process.env.STRIPE_SECRET_KEY!, {
    ...(base && { host: base.hostname, port: base.port, protocol: 'http' as const }),
  })
}

export async function proPrice() {
  try {
    const price = await stripeClient().prices.retrieve(process.env.STRIPE_PRICE_PRO!)
    if (!price.active || price.unit_amount === null || !price.recurring) return null
    const amount = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: price.currency, minimumFractionDigits: 0 })
    const { interval, interval_count } = price.recurring
    const periods: Record<string, string> = { month: 'в месяц', year: 'в год', week: 'в неделю', day: 'в день' }
    const period = interval_count === 1 && periods[interval]
    return period ? `${amount.format(price.unit_amount / 100)} ${period}` : null
  } catch (cause) {
    console.error('stripe price', cause instanceof Error ? cause.message : cause)
    return null
  }
}

// Адрес сайта берём из Origin и сверяем с Host: чужой сайт не начнёт оплату за человека.
export function sameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  return origin && new URL(origin).host === host ? origin : null
}
