import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { Factors } from './factors'

export default async function SecurityPage() {
  const session = await requireAccess('/security')
  const factors = (session.user.factors ?? [])
    .filter((factor) => factor.status === 'verified')
    .map((factor) => ({ id: factor.id, name: factor.friendly_name || 'Устройство' }))
  return (
    <Shell session={session} title="Безопасность">
      <Factors factors={factors} />
    </Shell>
  )
}
