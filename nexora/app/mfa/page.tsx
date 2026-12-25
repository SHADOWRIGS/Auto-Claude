import { redirect } from 'next/navigation'
import { AuthCard } from '@/components/shell'
import { SignOut } from '@/components/sign-out'
import { nextPath } from '@/lib/next-path'
import { serverClient } from '@/lib/supabase-server'
import { MfaForm } from './form'

export default async function MfaPage({ searchParams }: PageProps<'/mfa'>) {
  const next = nextPath((await searchParams).next)
  const { data } = await (await serverClient()).auth.getUser()
  if (!data.user) redirect('/login')
  const factors = (data.user.factors ?? [])
    .filter((factor) => factor.status === 'verified' && factor.factor_type === 'totp')
    .map((factor) => ({ id: factor.id, name: factor.friendly_name || 'Устройство' }))
  if (factors.length === 0) redirect(next)
  return (
    <AuthCard title="Второй шаг входа">
      <MfaForm factors={factors} next={next} />
      <p className="muted">Нет основного телефона? Выберите запасное устройство.</p>
      <SignOut />
    </AuthCard>
  )
}
