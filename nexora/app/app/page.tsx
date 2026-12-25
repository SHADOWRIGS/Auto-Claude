import Link from 'next/link'
import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { ClaimForm } from './claim-form'

export default async function AppPage() {
  const { supabase, user, access } = await requireAccess('/app')
  const { data: profile } = await supabase.from('profiles').select('display_name').maybeSingle()
  return (
    <Shell title={`Здравствуйте, ${profile?.display_name || user.email}`} owner={access.is_owner}>
      {access.can_claim && (
        <section>
          <h2>Активация владельца</h2>
          {access.factor_count > 0 ? (
            <>
              <p>Почта и второй фактор подтверждены. Осталось получить права владельца.</p>
              <ClaimForm />
            </>
          ) : (
            <p>
              Чтобы получить права владельца, <Link href="/security">подключите второй фактор</Link>.
            </p>
          )}
        </section>
      )}
      <section>
        <h2>Аккаунт</h2>
        <p>{user.email}</p>
        <p className="muted">
          {access.factor_count === 0 && 'Вход защищён только паролем.'}
          {access.factor_count === 1 && 'Второй фактор включён, запасного устройства нет.'}
          {access.factor_count > 1 && 'Второй фактор включён, запасное устройство есть.'}
        </p>
      </section>
    </Shell>
  )
}
