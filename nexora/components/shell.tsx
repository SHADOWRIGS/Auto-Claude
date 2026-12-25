import Link from 'next/link'
import type { ReactNode } from 'react'
import type { Viewer } from '@/lib/access'
import { getT } from '@/lib/i18n/server'
import { Icon } from './icons'
import { NavLink } from './nav'
import { LangSwitch } from './switches'

export async function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="auth">
      <div className="auth-top">
        <Link className="brand" href="/">Nexora</Link>
        <LangSwitch />
      </div>
      <main>
        <h1>{title}</h1>
        {children}
      </main>
    </div>
  )
}

export async function Shell({ session, title, wide, children }: { session: Viewer; title?: string; wide?: boolean; children: ReactNode }) {
  const t = await getT()
  const { user } = session
  const content = (
    <main className={wide ? 'wide' : undefined}>
      {title && <h1>{title}</h1>}
      {children}
    </main>
  )
  if (!user) {
    return (
      <div className="guest">
        <header className="topbar">
          <Link className="brand" href="/">Nexora</Link>
          <LangSwitch />
          <Link href="/login">{t('Войти')}</Link>
        </header>
        {content}
      </div>
    )
  }
  return (
    <div className="shell">
      <header className="side">
        <Link className="brand" href="/feed">Nexora</Link>
        <nav aria-label={t('Разделы')}>
          <NavLink href="/feed"><Icon name="home" />{t('Лента')}</NavLink>
          <NavLink href="/do"><Icon name="help" />{t('Помощник')}</NavLink>
          <NavLink href="/create" className="make"><Icon name="plus" />{t('Создать')}</NavLink>
          <NavLink href={`/u/${user.id}`}><Icon name="user" />{t('Профиль')}</NavLink>
          <NavLink href="/settings"><Icon name="gear" />{t('Настройки')}</NavLink>
        </nav>
      </header>
      {content}
    </div>
  )
}
