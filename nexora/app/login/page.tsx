import Link from 'next/link'
import { OtherWays } from '@/components/other-ways'
import { AuthCard } from '@/components/shell'
import { authOptions } from '@/lib/auth-options'
import { getT } from '@/lib/i18n/server'
import { nextPath } from '@/lib/next-path'
import { LoginForm } from './form'

const NOTICES: Record<string, string> = {
  link: 'Ссылка устарела или уже использована. Если почта подтверждена, просто войдите.',
  closed: 'Войти не получилось. Возможно, регистрация сейчас закрыта.',
}

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const params = await searchParams
  const notice = NOTICES[String(params.notice)]
  const next = nextPath(params.next)
  const [t, options] = await Promise.all([getT(), authOptions()])
  return (
    <AuthCard title={t('Вход')}>
      {notice && <p className="notice">{t(notice)}</p>}
      <LoginForm next={next} />
      <OtherWays {...options} next={next} />
      <p>
        <Link href="/forgot">{t('Забыли пароль?')}</Link> · <Link href="/register">{t('Регистрация')}</Link>
      </p>
    </AuthCard>
  )
}
