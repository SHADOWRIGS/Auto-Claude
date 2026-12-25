import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { authOptions } from '@/lib/auth-options'
import { Factors } from './factors'
import { LinkPhone } from './phone'
import { getT } from '@/lib/i18n/server'

export default async function SecurityPage() {
  const t = await getT()
  const session = await requireAccess('/security')
  const options = await authOptions()
  const factors = (session.user.factors ?? [])
    .filter((factor) => factor.status === 'verified')
    .map((factor) => ({ id: factor.id, name: factor.friendly_name || t('Устройство') }))
  return (
    <Shell session={session} title={t('Безопасность')}>
      <Factors factors={factors} />
      {options.phone && !session.user.phone && <LinkPhone />}
    </Shell>
  )
}
