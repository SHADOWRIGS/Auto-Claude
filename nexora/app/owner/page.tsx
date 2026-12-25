import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { RegistrationToggle } from './registration-toggle'

const ACTIONS: Record<string, string> = {
  'owner.configured': 'Задана почта владельца',
  'owner.activated': 'Владелец активирован',
  'user.registered': 'Новый аккаунт',
  'registration.opened': 'Регистрация открыта',
  'registration.closed': 'Регистрация закрыта',
}

type Overview = { registration_open: boolean; user_count: number; factor_count: number }

export default async function OwnerPage() {
  const { supabase, access } = await requireAccess('/owner')
  if (!access.is_owner) redirect('/app')
  const [overview, logs] = await Promise.all([
    supabase.rpc('owner_overview'),
    supabase.from('audit_logs').select('id, created_at, actor_id, action').order('id', { ascending: false }).limit(50),
  ])
  if (overview.error || logs.error) throw new Error((overview.error ?? logs.error)?.message)
  const { registration_open, user_count, factor_count } = overview.data as Overview

  return (
    <Shell title="Панель владельца" owner>
      <section>
        <h2>Регистрация</h2>
        <p>{registration_open ? 'Открыта: аккаунт может создать любой.' : 'Закрыта: новые аккаунты отклоняет сама база.'}</p>
        {!registration_open && factor_count < 2 ? (
          <p>
            Чтобы открыть регистрацию, <Link href="/security">добавьте запасное устройство</Link>.
          </p>
        ) : (
          <RegistrationToggle open={registration_open} />
        )}
      </section>
      <section>
        <h2>Аккаунтов</h2>
        <p>{user_count}</p>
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
