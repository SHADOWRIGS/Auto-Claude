import { Meter, PLAN_NAMES } from '@/components/meter'
import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { billingReady } from '@/lib/config'
import { proPrice } from '@/lib/stripe'
import { loadUsage } from '@/lib/usage'
import { BillingButton } from './button'
import { LOCALES } from '@/lib/i18n'
import { getLang, getT } from '@/lib/i18n/server'

const RESULTS: Record<string, string> = {
  success: 'Оплата принята. Если тариф ещё не изменился, обновите страницу через минуту.',
  cancel: 'Оплата отменена, деньги не списаны.',
}

export default async function BillingPage({ searchParams }: PageProps<'/billing'>) {
  const [t, lang] = await Promise.all([getT(), getLang()])
  const session = await requireAccess('/billing')
  const ready = billingReady()
  const [usage, { data: subscription }, price, params] = await Promise.all([
    loadUsage(session),
    session.supabase.from('subscriptions').select('status, current_period_end, cancel_at_period_end').maybeSingle(),
    ready ? proPrice(lang) : null,
    searchParams,
  ])
  const active = !!subscription && ['active', 'trialing', 'past_due'].includes(subscription.status)
  const until = subscription?.current_period_end && new Date(subscription.current_period_end).toLocaleDateString(LOCALES[lang], { timeZone: 'Asia/Jerusalem' })
  const result = RESULTS[String(params.result)]
  return (
    <Shell session={session} title={t('Тариф и оплата')}>
      {result && <p className="notice" role="status">{t(result)}</p>}
      <section>
        <h2>{t('Сейчас: {plan}', { plan: t(PLAN_NAMES[usage.plan]) })}</h2>
        <Meter usage={usage} />
        {active && (
          <p className="muted">
            {subscription.status === 'past_due'
              ? t('Последний платёж не прошёл. Обновите карту, чтобы не потерять Pro.')
              : subscription.cancel_at_period_end
                ? t('Подписка отменена и действует до {date}.', { date: until ?? '' })
                : t('Следующее списание {date}.', { date: until ?? '' })}
          </p>
        )}
        {subscription && ready && <BillingButton action="portal">{t('Карта, счета и отмена')}</BillingButton>}
      </section>
      <div className="plans">
        <section>
          <h2>{t('Бесплатный')}</h2>
          <p className="price">0 $</p>
          <ul>
            <li>{t('2 агента')}</li>
            <li>{t('Быстрая модель')}</li>
            <li>{t('Память и история чатов')}</li>
          </ul>
        </section>
        <section className="featured">
          <h2>Pro</h2>
          <p className="price">{price ?? t('Цена появится позже')}</p>
          <ul>
            <li>{t('10 агентов')}</li>
            <li>{t('Быстрая и умная модели')}</li>
            <li>{t('Увеличенный лимит AI')}</li>
          </ul>
          {active ? (
            <p>{t('Подключён.')}</p>
          ) : price ? (
            <BillingButton action="checkout">{usage.plan === 'owner' ? t('Проверить оплату') : t('Подключить Pro')}</BillingButton>
          ) : (
            <p className="muted">{t('Оплата ещё не подключена.')}</p>
          )}
          {usage.plan === 'owner' && <p className="hint">{t('У вас как у владельца всё из Pro уже есть бесплатно.')}</p>}
        </section>
      </div>
    </Shell>
  )
}
