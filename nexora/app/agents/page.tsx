import Link from 'next/link'
import { Meter } from '@/components/meter'
import { Orb } from '@/components/orb'
import { Shell } from '@/components/shell'
import { TemplateGrid } from '@/components/template-grid'
import { requireAccess } from '@/lib/access'
import { TEMPLATES, type Agent } from '@/lib/agents'
import { getT } from '@/lib/i18n/server'
import { loadUsage } from '@/lib/usage'

export default async function AgentsPage() {
  const session = await requireAccess('/agents')
  const { supabase } = session
  const [t, { data: agents }, { data: chats }, usage] = await Promise.all([
    getT(),
    supabase.from('agents').select('id, name, color, template').order('created_at'),
    supabase.from('conversations').select('id, title').order('updated_at', { ascending: false }).limit(12),
    loadUsage(session),
  ])
  const list = (agents ?? []) as Pick<Agent, 'id' | 'name' | 'color' | 'template'>[]
  return (
    <Shell session={session} title={t('Мои агенты')}>
      <p className="lead">{t('Агент помнит то, что вы разрешили, и ведёт одно дело в своём чате.')}</p>
      {list.length === 0 ? <TemplateGrid /> : (
        <>
          <div className="grid">
            {list.map((agent) => (
              <Link key={agent.id} className={`card ${agent.color}`} href={`/agents/${agent.id}`}>
                <Orb name={agent.name} color={agent.color} large />
                <strong>{agent.name}</strong>
                <span className="muted">{t(TEMPLATES[agent.template]?.starters[0] ?? '')}</span>
              </Link>
            ))}
          </div>
          <p><Link className="button quiet" href="/agents/new">{t('Новый агент')}</Link></p>
          {!!chats?.length && (
            <nav className="menu-list" aria-label={t('Недавние чаты')}>
              {chats.map((chat) => <Link key={chat.id} href={`/chat/${chat.id}`}><span className="clip">{chat.title}</span></Link>)}
            </nav>
          )}
          <section><Meter usage={usage} /></section>
        </>
      )}
    </Shell>
  )
}
