import { billingReady } from '@/lib/config'
import { sameOrigin } from '@/lib/same-origin'
import { stripeClient } from '@/lib/stripe'
import { serverClient } from '@/lib/supabase-server'

const ACTIVE = ['active', 'trialing', 'past_due']

export async function POST(request: Request) {
  const origin = sameOrigin(request)
  if (!origin) return Response.json({ code: 'not_allowed' }, { status: 403 })
  if (!billingReady()) return Response.json({ code: 'billing_not_configured' }, { status: 503 })

  const supabase = await serverClient()
  const { data } = await supabase.auth.getUser()
  const { data: usage } = await supabase.rpc('my_usage') // null, если второй фактор не пройден
  if (!data.user || !usage) return Response.json({ code: 'mfa_required' }, { status: 403 })

  const { data: current, error } = await supabase.from('subscriptions').select('customer_id, status').maybeSingle()
  if (error) return Response.json({ code: 'billing_failed' }, { status: 500 })
  if (current && ACTIVE.includes(current.status)) return Response.json({ code: 'already_subscribed' }, { status: 409 })

  try {
    const session = await stripeClient().checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price: process.env.STRIPE_PRICE_PRO!, quantity: 1 }],
      ...(current ? { customer: current.customer_id } : { customer_email: data.user.email }),
      subscription_data: { metadata: { user_id: data.user.id } },
      success_url: `${origin}/billing?result=success`,
      cancel_url: `${origin}/billing?result=cancel`,
    })
    return Response.json({ url: session.url })
  } catch (cause) {
    console.error('checkout', cause instanceof Error ? cause.message : cause)
    return Response.json({ code: 'billing_failed' }, { status: 502 })
  }
}
