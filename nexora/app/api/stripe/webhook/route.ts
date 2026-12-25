import type Stripe from 'stripe'
import { billingReady } from '@/lib/config'
import { serviceClient } from '@/lib/service'
import { stripeClient } from '@/lib/stripe'

// Единственный способ получить подписку в базе. Страница «спасибо» прав не даёт.
export async function POST(request: Request) {
  if (!billingReady()) return new Response('not configured', { status: 503 })
  const stripe = stripeClient()
  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(
      await request.text(),
      request.headers.get('stripe-signature') ?? '',
      process.env.STRIPE_WEBHOOK_SECRET!,
    )
  } catch {
    return new Response('bad signature', { status: 400 })
  }
  if (!event.type.startsWith('customer.subscription.')) return new Response('ignored')

  // События приходят не по порядку, поэтому берём нынешнее состояние у Stripe.
  // Ошибка здесь даёт 500, и Stripe повторит доставку.
  const { id } = event.data.object as Stripe.Subscription
  const subscription = await stripe.subscriptions.retrieve(id)
  const user = subscription.metadata.user_id
  if (!user) return new Response('ignored')

  const end = subscription.items.data[0]?.current_period_end
  const { error } = await serviceClient().rpc('apply_subscription', {
    p_user: user,
    p_customer: typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id,
    p_subscription: subscription.id,
    p_status: subscription.status,
    p_period_end: end ? new Date(end * 1000).toISOString() : null,
    p_cancel_at_end: subscription.cancel_at_period_end || subscription.cancel_at !== null,
  })
  if (error) {
    console.error('apply_subscription', error.message)
    return new Response('database error', { status: 500 })
  }
  return new Response('ok')
}
