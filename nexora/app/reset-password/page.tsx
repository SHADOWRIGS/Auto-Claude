import { AuthCard } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { ResetForm } from './form'

export default async function ResetPasswordPage() {
  await requireAccess('/reset-password') // с 2FA сначала второй фактор, потом новый пароль
  return (
    <AuthCard title="Новый пароль">
      <ResetForm />
    </AuthCard>
  )
}
