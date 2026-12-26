import { cookies } from 'next/headers'
import Link from 'next/link'
import { Shell } from '@/components/shell'
import { SignOut } from '@/components/sign-out'
import { LangSwitch, ThemeSwitch } from '@/components/switches'
import { requireAccess } from '@/lib/access'
import { getT } from '@/lib/i18n/server'
import { UnblockButton } from '../u/[id]/actions'
import { DeleteAccount } from './delete-account'

export default async function SettingsPage() {
  const session = await requireAccess('/settings')
  const { supabase, user, access } = session
  const [t, store, { data }] = await Promise.all([getT(), cookies(), supabase.rpc('my_people')])
  const blocked = (data as { blocked: { id: string; name: string }[] } | null)?.blocked ?? []
  const links = [
    ['/profile', 'Профиль: имя, фото, кто видит посты'],
    ['/security', 'Безопасность: второй фактор'],
    ['/agents', 'Мои агенты с памятью'],
    ['/billing', 'Тариф и оплата'],
    ...(access.is_moderator ? [['/moderation', 'Жалобы']] : []),
    ...(access.is_owner ? [['/owner', 'Панель владельца']] : []),
    ['/rules', 'Правила и данные'],
  ] as [string, string][]
  return (
    <Shell session={session} title={t('Настройки')}>
      <nav className="menu-list" aria-label={t('Настройки')}>
        {links.map(([href, label]) => <Link key={href} href={href}>{t(label)}</Link>)}
      </nav>
      <section className="fields">
        <LangSwitch label={t('Язык')} />
        <ThemeSwitch theme={store.get('theme')?.value ?? 'auto'} />
      </section>
      {blocked.length > 0 && (
        <section>
          <h2>{t('Заблокированные')}</h2>
          <ul className="list">
            {blocked.map(({ id, name }) => <li key={id} className="row"><bdi>{name || t('Без имени')}</bdi><UnblockButton id={id} /></li>)}
          </ul>
        </section>
      )}
      <section>
        <p className="muted">{t('Вы вошли как {name}', { name: user.email || user.phone || access.name })}</p>
        <SignOut />
      </section>
      <DeleteAccount id={user.id} />
    </Shell>
  )
}
