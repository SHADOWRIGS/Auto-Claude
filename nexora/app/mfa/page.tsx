import { redirect } from 'next/navigation'
import { AuthCard } from '@/components/shell'
import { SignOut } from '@/components/sign-out'
import { nextPath } from '@/lib/next-path'
import { serverClient } from '@/lib/supabase-server'
import { MfaForm } from './form'
import { getT } from '@/lib/i18n/server'

export default async function MfaPage({ searchParams }: PageProps<'/mfa'>) {
  const t = await getT()
  const next = nextPath((await searchParams).next)
  const { data } = await (await serverClient()).auth.getUser()
  if (!data.user) redirect('/login')
  const factors = (data.user.factors ?? [])
    .filter((factor) => factor.status === 'verified' && factor.factor_type === 'totp')
    .map((factor) => ({ id: factor.id, name: factor.friendly_name || t('Устройство') }))
  if (factors.length === 0) redirect(next)
  return (
    <AuthCard title={t('Второй шаг входа')}>
      <MfaForm factors={factors} next={next} />
      <p className="muted">{t('Нет основного телефона? Выберите запасное устройство.')}</p>
      <SignOut />
    </AuthCard>
  )
}
