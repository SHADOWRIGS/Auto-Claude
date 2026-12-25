import Link from 'next/link'
import { Shell } from '@/components/shell'
import { TemplateGrid } from '@/components/template-grid'
import { requireAccess } from '@/lib/access'
import { loadUsage } from '@/lib/usage'
import { getT } from '@/lib/i18n/server'

export default async function NewAgentPage() {
  const t = await getT()
  const session = await requireAccess('/agents/new')
  const [usage, { data }] = await Promise.all([loadUsage(session), session.supabase.from('agents').select('id')])
  const full = (data?.length ?? 0) >= usage.agent_limit
  return (
    <Shell session={session} title={t('Новый агент')}>
      {full ? (
        <section>
          <p>{t('На вашем тарифе можно держать не больше {n} агентов. Удалите ненужного в его настройках.', { n: usage.agent_limit })}</p>
          {usage.plan === 'free' && <Link href="/billing">{t('Посмотреть тариф Pro')}</Link>}
        </section>
      ) : (
        <>
          <p className="lead">{t('Начните с готового. Всё можно изменить в настройках.')}</p>
          <TemplateGrid />
        </>
      )}
    </Shell>
  )
}
