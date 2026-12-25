import { billingReady } from '@/lib/config'
import { sameOrigin } from '@/lib/same-origin'
import { stripeClient } from '@/lib/stripe'
import { serverClient } from '@/lib/supabase-server'

// Карта, счета и отмена подписки — на странице самого Stripe.
export async function POST(request: Request) {
  const origin = sameOrigin(request)
  if (!origin) return Response.json({ code: 'not_allowed' }, { status: 403 })
  if (!billingReady()) return Response.json({ code: 'billing_not_configured' }, { status: 503 })

  const { data } = await (await serverClient()).from('subscriptions').select('customer_id').maybeSingle()
  if (!data) return Response.json({ code: 'not_found' }, { status: 404 })
  try {
    const session = await stripeClient().billingPortal.sessions.create({
      customer: data.customer_id,
      return_url: `${origin}/billing`,
    })
    return Response.json({ url: session.url })
  } catch (cause) {
    console.error('portal', cause instanceof Error ? cause.message : cause)
    return Response.json({ code: 'billing_failed' }, { status: 502 })
  }
}
