import type { ReactNode } from 'react'
import type { Session } from '@/lib/access'
import type { Color } from '@/lib/agents'
import { NavLink, Sidebar } from './nav'
import { Orb } from './orb'
import { SignOut } from './sign-out'

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="auth">
      <main>
        <p className="brand">NEXORA</p>
        <h1>{title}</h1>
        {children}
      </main>
    </div>
  )
}

export async function Shell({ session, title, children }: { session: Session; title?: string; children: ReactNode }) {
  const { supabase, access } = session
  const [agents, chats] = await Promise.all([
    supabase.from('agents').select('id, name, color').order('created_at'),
    supabase.from('conversations').select('id, title').order('updated_at', { ascending: false }).limit(12),
  ])
  return (
    <div className="shell">
      <Sidebar>
        <nav aria-label="Агенты">
          <h2>Агенты</h2>
          {agents.data?.map((agent) => (
            <NavLink key={agent.id} href={`/agents/${agent.id}`}>
              <Orb name={agent.name} color={agent.color as Color} />
              <span className="clip">{agent.name}</span>
            </NavLink>
          ))}
          <NavLink href="/agents/new">
            <span className="orb plus" aria-hidden="true">+</span>
            Новый агент
          </NavLink>
        </nav>
        {!!chats.data?.length && (
          <nav aria-label="Недавние чаты">
            <h2>Недавние чаты</h2>
            {chats.data.map((chat) => (
              <NavLink key={chat.id} href={`/chat/${chat.id}`}>
                <span className="clip">{chat.title}</span>
              </NavLink>
            ))}
          </nav>
        )}
        <nav aria-label="Аккаунт" className="account">
          <NavLink href="/profile">Профиль</NavLink>
          <NavLink href="/billing">Тариф и оплата</NavLink>
          <NavLink href="/security">Безопасность</NavLink>
          {access.is_owner && <NavLink href="/owner">Панель владельца</NavLink>}
          <SignOut />
        </nav>
      </Sidebar>
      <main>
        {title && <h1>{title}</h1>}
        {children}
      </main>
    </div>
  )
}
