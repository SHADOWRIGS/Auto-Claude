import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { aiProvider, billingReady, PROVIDERS } from '@/lib/config'
import { proPrice } from '@/lib/stripe'
import { LimitsForm } from './limits-form'
import { RegistrationToggle } from './registration-toggle'
import { LOCALES } from '@/lib/i18n'
import { getLang, getT } from '@/lib/i18n/server'

const ACTIONS: Record<string, string> = {
  'owner.configured': 'Задана почта владельца',
  'owner.activated': 'Владелец активирован',
  'user.deleted': 'Аккаунт удалён',
  'user.banned': 'Аккаунт ограничен',
  'user.unbanned': 'Ограничение снято',
  'report.dismiss': 'Жалоба: нарушения нет',
  'report.hide': 'Жалоба: скрыто',
  'report.ban': 'Жалоба: скрыто, автор ограничен',
  'user.registered': 'Новый аккаунт',
  'registration.opened': 'Регистрация открыта',
  'registration.closed': 'Регистрация закрыта',
  'ai.limits_changed': 'Изменены настройки AI',
  'subscription.changed': 'Изменилась подписка',
}

type Overview = {
  registration_open: boolean
  user_count: number
  factor_count: number
  subscriber_count: number
  ai_enabled: boolean
  ai_daily_usd: number
  ai_today_usd: number
  ai_month_usd: number
  free_usd: number
  pro_usd: number
  owner_usd: number
}

const usd = (value: number) => `$${value.toFixed(2)}`

export default async function OwnerPage() {
  const [t, lang] = await Promise.all([getT(), getLang()])
  const session = await requireAccess('/owner')
  const { supabase, access } = session
  if (!access.is_owner) redirect('/feed')
  const paid = billingReady()
  const provider = aiProvider()
  const [overview, logs, price] = await Promise.all([
    supabase.rpc('owner_overview'),
    supabase.from('audit_logs').select('id, created_at, actor_id, action').order('id', { ascending: false }).limit(50),
    paid ? proPrice(lang) : null,
  ])
  if (overview.error || logs.error) throw new Error((overview.error ?? logs.error)?.message)
  const data = overview.data as Overview
  const live = /^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY ?? '')

  return (
    <Shell session={session} title={t('Панель владельца')}>
      <dl className="stats">
        <div><dt>{t('Аккаунтов')}</dt><dd>{data.user_count}</dd></div>
        <div><dt>{t('Подписок Pro')}</dt><dd>{data.subscriber_count}</dd></div>
        <div><dt>{t('AI сегодня')}</dt><dd>{usd(data.ai_today_usd)}</dd></div>
        <div><dt>{t('AI за месяц')}</dt><dd>{usd(data.ai_month_usd)}</dd></div>
      </dl>
      <section>
        <h2>{t('Регистрация')}</h2>
        <p>{data.registration_open ? t('Открыта: аккаунт может создать любой.') : t('Закрыта: новые аккаунты отклоняет сама база.')}</p>
        {!data.registration_open && data.factor_count < 2 ? (
          <p>
            <Link href="/security">{t('Чтобы открыть регистрацию, добавьте запасное устройство')}</Link>
          </p>
        ) : (
          <RegistrationToggle open={data.registration_open} />
        )}
      </section>
      <section>
        <h2>{t('Агенты')}</h2>
        <p className="muted">
          {provider
            ? t('Отвечает {name}.', { name: PROVIDERS[provider].name })
            : t('Агенты не отвечают: добавьте в настройки хостинга ключ GEMINI_API_KEY, DEEPSEEK_API_KEY или ANTHROPIC_API_KEY.')}
        </p>
        <LimitsForm enabled={data.ai_enabled} daily={data.ai_daily_usd} free={data.free_usd} pro={data.pro_usd} owner={data.owner_usd} />
      </section>
      <section>
        <h2>{t('Оплата')}</h2>
        {!paid && <p>{t('Не подключена. Ключи Stripe добавляются в настройках хостинга, список есть в README.')}</p>}
        {paid && !price && <p className="error">{t('Stripe не отдал цену Pro. Проверьте STRIPE_SECRET_KEY и STRIPE_PRICE_PRO.')}</p>}
        {paid && price && (
          <p>
            {live ? t('Настоящие платежи.') : t('Тестовый режим: деньги не списываются.')} {t('Pro стоит {price}.', { price })}
          </p>
        )}
        <p className="muted"><a href="https://dashboard.stripe.com" target="_blank" rel="noreferrer">{t('Цена, возвраты и счета меняются в панели Stripe')}</a></p>
      </section>
      <section>
        <h2>{t('Журнал')}</h2>
        <p className="muted">{t('Последние 50 событий. Записи нельзя изменить или удалить из приложения.')}</p>
        <ul className="list">
          {logs.data?.map((log) => (
            <li key={log.id} className="row">
              <span>
                {t(ACTIONS[log.action] ?? log.action)}
                {log.actor_id && <span className="muted"> · {log.actor_id.slice(0, 8)}</span>}
              </span>
              <time className="muted" dateTime={log.created_at}>
                {new Date(log.created_at).toLocaleString(LOCALES[lang], { timeZone: 'Asia/Jerusalem' })}
              </time>
            </li>
          ))}
        </ul>
      </section>
    </Shell>
  )
}
