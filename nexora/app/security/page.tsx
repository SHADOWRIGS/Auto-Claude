import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { Factors } from './factors'

export default async function SecurityPage() {
  const { user, access } = await requireAccess('/security')
  const factors = (user.factors ?? [])
    .filter((factor) => factor.status === 'verified')
    .map((factor) => ({ id: factor.id, name: factor.friendly_name || 'Устройство' }))
  return (
    <Shell title="Безопасность" owner={access.is_owner}>
      <Factors factors={factors} />
    </Shell>
  )
}
