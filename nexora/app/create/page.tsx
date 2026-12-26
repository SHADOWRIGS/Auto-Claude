import { Maker } from '@/components/maker'
import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { aiNotice } from '@/lib/config'
import { getT } from '@/lib/i18n/server'
import { isId } from '@/lib/load-agent'
import { loadSource } from '@/lib/load-source'

export default async function CreatePage({ searchParams }: PageProps<'/create'>) {
  const { like } = await searchParams
  const session = await requireAccess(typeof like === 'string' && isId(like) ? `/create?like=${like}` : '/create')
  const source = await loadSource(session.supabase, like)
  const t = await getT()
  return (
    <Shell session={session} title={t('Что покажем?')} wide>
      <Maker key={source?.id} user={session.user.id} ai={aiNotice()} source={source} />
    </Shell>
  )
}
