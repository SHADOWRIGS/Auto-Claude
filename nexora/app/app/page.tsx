import Link from 'next/link'
import { Meter } from '@/components/meter'
import { Orb } from '@/components/orb'
import { Shell } from '@/components/shell'
import { TemplateGrid } from '@/components/template-grid'
import { requireAccess } from '@/lib/access'
import { TEMPLATES, type Agent } from '@/lib/agents'
import { loadUsage } from '@/lib/usage'
import { ClaimForm } from './claim-form'

export default async function AppPage() {
  const session = await requireAccess('/app')
  const { supabase, user, access } = session
  const [{ data: profile }, { data: agents }, usage] = await Promise.all([
    supabase.from('profiles').select('display_name').maybeSingle(),
    supabase.from('agents').select('id, name, color, template').order('created_at'),
    loadUsage(session),
  ])
  const list = (agents ?? []) as Pick<Agent, 'id' | 'name' | 'color' | 'template'>[]
  return (
    <Shell session={session} title={`Здравствуйте, ${profile?.display_name || user.email}`}>
      {access.can_claim && (
        <section className="callout">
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
      {list.length === 0 ? (
        <>
          <p className="lead">Выберите агента, и он сразу возьмётся за дело. Имя и характер можно изменить потом.</p>
          <TemplateGrid />
        </>
      ) : (
        <>
          <p className="lead">С кем поговорим?</p>
          <div className="grid">
            {list.map((agent) => (
              <Link key={agent.id} className={`card ${agent.color}`} href={`/agents/${agent.id}`}>
                <Orb name={agent.name} color={agent.color} large />
                <strong>{agent.name}</strong>
                <span className="muted">{TEMPLATES[agent.template]?.starters[0]}</span>
              </Link>
            ))}
          </div>
          <section>
            <Meter usage={usage} />
          </section>
        </>
      )}
    </Shell>
  )
}
