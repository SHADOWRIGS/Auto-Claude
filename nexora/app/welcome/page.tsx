import { redirect } from 'next/navigation'
import Link from 'next/link'
import { AuthCard } from '@/components/shell'
import { SignOut } from '@/components/sign-out'
import { requireAccess } from '@/lib/access'
import { getT } from '@/lib/i18n/server'
import { nextPath } from '@/lib/next-path'
import { WelcomeForm } from './form'

export default async function WelcomePage({ searchParams }: PageProps<'/welcome'>) {
  const next = nextPath((await searchParams).next)
  const { user, access } = await requireAccess(next, { minor: true })
  if (access.adult) redirect(next)
  const t = await getT()
  return (
    <AuthCard title={t('Последний шаг')}>
      <WelcomeForm id={user.id} name={access.name} next={next} />
      <p><Link href="/rules">{t('Правила и данные')}</Link></p>
      <SignOut />
    </AuthCard>
  )
}
