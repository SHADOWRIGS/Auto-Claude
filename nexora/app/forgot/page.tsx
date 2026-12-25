import Link from 'next/link'
import { AuthCard } from '@/components/shell'
import { ForgotForm } from './form'

export default function ForgotPage() {
  return (
    <AuthCard title="Восстановление пароля">
      <ForgotForm />
      <p>
        <Link href="/login">Вернуться ко входу</Link>
      </p>
    </AuthCard>
  )
}
