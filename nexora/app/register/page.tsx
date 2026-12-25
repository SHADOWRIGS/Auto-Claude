import Link from 'next/link'
import { OtherWays } from '@/components/other-ways'
import { AuthCard } from '@/components/shell'
import { authOptions } from '@/lib/auth-options'
import { getT } from '@/lib/i18n/server'
import { serverClient } from '@/lib/supabase-server'
import { RegisterForm } from './form'

export default async function RegisterPage() {
  const [t, options, { data: open, error }] = await Promise.all([getT(), authOptions(), (await serverClient()).rpc('registration_status')])
  if (error) throw new Error(`registration_status: ${error.message}`)
  return (
    <AuthCard title={t('Регистрация')}>
      {open ? (
        <>
          <RegisterForm />
          <OtherWays {...options} next="/create" />
        </>
      ) : (
        <>
          <p>{t('Регистрация сейчас закрыта.')}</p>
          <details>
            <summary>{t('У меня есть код владельца')}</summary>
            <RegisterForm withCode />
          </details>
        </>
      )}
      <p><Link href="/login?next=/create">{t('Уже есть аккаунт')}</Link> · <Link href="/rules">{t('Правила и данные')}</Link></p>
    </AuthCard>
  )
}
