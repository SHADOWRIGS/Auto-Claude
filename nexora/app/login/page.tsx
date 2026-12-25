import Link from 'next/link'
import { AuthCard } from '@/components/shell'
import { LoginForm } from './form'

const NOTICES: Record<string, string> = {
  link: 'Ссылка устарела или уже использована. Если почта подтверждена, просто войдите.',
}

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const notice = NOTICES[String((await searchParams).notice)]
  return (
    <AuthCard title="Вход">
      {notice && <p className="notice">{notice}</p>}
      <LoginForm />
      <p>
        <Link href="/forgot">Забыли пароль?</Link> · <Link href="/register">Регистрация</Link>
      </p>
    </AuthCard>
  )
}
