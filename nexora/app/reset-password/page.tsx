import { AuthCard } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { ResetForm } from './form'
import { getT } from '@/lib/i18n/server'

export default async function ResetPasswordPage() {
  const t = await getT()
  await requireAccess('/reset-password', { minor: true }) // с 2FA сначала второй фактор, потом новый пароль
  return (
    <AuthCard title={t('Новый пароль')}>
      <ResetForm />
    </AuthCard>
  )
}
