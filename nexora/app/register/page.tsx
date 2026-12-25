import Link from 'next/link'
import { AuthCard } from '@/components/shell'
import { serverClient } from '@/lib/supabase-server'
import { RegisterForm } from './form'

export default async function RegisterPage() {
  const { data: open, error } = await (await serverClient()).rpc('registration_status')
  if (error) throw new Error(`registration_status: ${error.message}`)
  return (
    <AuthCard title="Регистрация">
      {open ? (
        <RegisterForm />
      ) : (
        <>
          <p>Регистрация сейчас закрыта.</p>
          <details>
            <summary>У меня есть код владельца</summary>
            <RegisterForm withCode />
          </details>
        </>
      )}
      <p>
        <Link href="/login">Уже есть аккаунт</Link>
      </p>
    </AuthCard>
  )
}
