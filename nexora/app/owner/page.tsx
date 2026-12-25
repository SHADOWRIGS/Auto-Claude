import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { aiProvider, billingReady, PROVIDERS } from '@/lib/config'
import { proPrice } from '@/lib/stripe'
import { LimitsForm } from './limits-form'
import { RegistrationToggle } from './registration-toggle'

const ACTIONS: Record<string, string> = {
  'owner.configured': 'Задана почта владельца',
  'owner.activated': 'Владелец активирован',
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
  const session = await requireAccess('/owner')
  const { supabase, access } = session
  if (!access.is_owner) redirect('/app')
  const paid = billingReady()
  const provider = aiProvider()
  const [overview, logs, price] = await Promise.all([
    supabase.rpc('owner_overview'),
    supabase.from('audit_logs').select('id, created_at, actor_id, action').order('id', { ascending: false }).limit(50),
    paid ? proPrice() : null,
  ])
  if (overview.error || logs.error) throw new Error((overview.error ?? logs.error)?.message)
  const data = overview.data as Overview
  const live = /^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY ?? '')

  return (
    <Shell session={session} title="Панель владельца">
      <dl className="stats">
        <div><dt>Аккаунтов</dt><dd>{data.user_count}</dd></div>
        <div><dt>Подписок Pro</dt><dd>{data.subscriber_count}</dd></div>
        <div><dt>AI сегодня</dt><dd>{usd(data.ai_today_usd)}</dd></div>
        <div><dt>AI за месяц</dt><dd>{usd(data.ai_month_usd)}</dd></div>
      </dl>
      <section>
        <h2>Регистрация</h2>
        <p>{data.registration_open ? 'Открыта: аккаунт может создать любой.' : 'Закрыта: новые аккаунты отклоняет сама база.'}</p>
        {!data.registration_open && data.factor_count < 2 ? (
          <p>
            Чтобы открыть регистрацию, <Link href="/security">добавьте запасное устройство</Link>.
          </p>
        ) : (
          <RegistrationToggle open={data.registration_open} />
        )}
      </section>
      <section>
        <h2>Агенты</h2>
        <p className="muted">
          {provider
            ? `Отвечает ${PROVIDERS[provider].name}.`
            : 'Агенты не отвечают: добавьте в настройки хостинга SUPABASE_SECRET_KEY и ключ GEMINI_API_KEY, DEEPSEEK_API_KEY или ANTHROPIC_API_KEY.'}
        </p>
        <LimitsForm enabled={data.ai_enabled} daily={data.ai_daily_usd} free={data.free_usd} pro={data.pro_usd} owner={data.owner_usd} />
      </section>
      <section>
        <h2>Оплата</h2>
        {!paid && <p>Не подключена. Ключи Stripe добавляются в настройках хостинга, список есть в README.</p>}
        {paid && !price && <p className="error">Stripe не отдал цену Pro. Проверьте STRIPE_SECRET_KEY и STRIPE_PRICE_PRO.</p>}
        {paid && price && (
          <p>
            {live ? 'Настоящие платежи.' : 'Тестовый режим: деньги не списываются.'} Pro стоит {price}.
          </p>
        )}
        <p className="muted">Цена, возвраты и счета меняются в <a href="https://dashboard.stripe.com" target="_blank" rel="noreferrer">панели Stripe</a>.</p>
      </section>
      <section>
        <h2>Журнал</h2>
        <p className="muted">Последние 50 событий. Записи нельзя изменить или удалить из приложения.</p>
        <ul className="list">
          {logs.data?.map((log) => (
            <li key={log.id} className="row">
              <span>
                {ACTIONS[log.action] ?? log.action}
                {log.actor_id && <span className="muted"> · {log.actor_id.slice(0, 8)}</span>}
              </span>
              <time className="muted" dateTime={log.created_at}>
                {new Date(log.created_at).toLocaleString('ru-RU', { timeZone: 'Asia/Jerusalem' })}
              </time>
            </li>
          ))}
        </ul>
      </section>
    </Shell>
  )
}
