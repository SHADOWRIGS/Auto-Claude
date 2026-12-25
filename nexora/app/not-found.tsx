import Link from 'next/link'
import { AuthCard } from '@/components/shell'
import { getT } from '@/lib/i18n/server'

export default async function NotFound() {
  const t = await getT()
  return (
    <AuthCard title={t('Такой страницы нет')}>
      <p>{t('Возможно, это уже удалено или закрыто от вас.')}</p>
      <p><Link href="/">{t('На главную')}</Link></p>
    </AuthCard>
  )
}
