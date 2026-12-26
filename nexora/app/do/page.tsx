import Link from 'next/link'
import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { aiNotice } from '@/lib/config'
import { getT } from '@/lib/i18n/server'
import { Helper } from './helper'

export default async function DoPage() {
  const session = await requireAccess('/do')
  const t = await getT()
  return (
    <Shell session={session}>
      <Helper ai={aiNotice()} />
      <p className="muted center"><Link href="/agents">{t('Мои агенты с памятью')}</Link></p>
    </Shell>
  )
}
