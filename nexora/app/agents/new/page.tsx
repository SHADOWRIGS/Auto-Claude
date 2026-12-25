import Link from 'next/link'
import { Shell } from '@/components/shell'
import { TemplateGrid } from '@/components/template-grid'
import { requireAccess } from '@/lib/access'
import { loadUsage } from '@/lib/usage'

export default async function NewAgentPage() {
  const session = await requireAccess('/agents/new')
  const [usage, { data }] = await Promise.all([loadUsage(session), session.supabase.from('agents').select('id')])
  const full = (data?.length ?? 0) >= usage.agent_limit
  return (
    <Shell session={session} title="Новый агент">
      {full ? (
        <section>
          <p>На вашем тарифе можно держать не больше {usage.agent_limit} агентов. Удалите ненужного в его настройках.</p>
          {usage.plan === 'free' && <Link href="/billing">Посмотреть тариф Pro</Link>}
        </section>
      ) : (
        <>
          <p className="lead">Начните с готового. Всё можно изменить в настройках.</p>
          <TemplateGrid />
        </>
      )}
    </Shell>
  )
}
