import Link from 'next/link'
import { AuthCard } from '@/components/shell'
import { ForgotForm } from './form'
import { getT } from '@/lib/i18n/server'

export default async function ForgotPage() {
  const t = await getT()
  return (
    <AuthCard title={t('Восстановление пароля')}>
      <ForgotForm />
      <p>
        <Link href="/login">{t('Вернуться ко входу')}</Link>
      </p>
    </AuthCard>
  )
}
