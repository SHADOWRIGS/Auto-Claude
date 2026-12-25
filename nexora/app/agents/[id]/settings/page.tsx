import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { loadAgent } from '@/lib/load-agent'
import { loadUsage } from '@/lib/usage'
import { AgentForm, DeleteAgent } from './form'
import { Memories, type Memory } from './memories'

export default async function AgentSettingsPage({ params }: PageProps<'/agents/[id]/settings'>) {
  const { id } = await params
  const session = await requireAccess(`/agents/${id}/settings`)
  const agent = await loadAgent(session, id)
  if (!agent) notFound()
  const [usage, { data: memories }, { data: chats }] = await Promise.all([
    loadUsage(session),
    session.supabase.from('agent_memories').select('id, content, created_at, conversation_id').eq('agent_id', id).order('created_at', { ascending: false }),
    session.supabase.from('conversations').select('id, title').eq('agent_id', id),
  ])
  const titles = new Map(chats?.map((chat) => [chat.id, chat.title]))
  const facts: Memory[] = (memories ?? []).map((memory) => ({
    id: memory.id,
    content: memory.content,
    date: new Date(memory.created_at).toLocaleDateString('ru-RU', { timeZone: 'Asia/Jerusalem' }),
    chat: memory.conversation_id ? { id: memory.conversation_id, title: titles.get(memory.conversation_id) ?? 'Чат' } : null,
  }))
  return (
    <Shell session={session} title="Настройка агента">
      <p><Link href={`/agents/${id}`}>Перейти к чату</Link></p>
      <section><AgentForm agent={agent} smart={usage.smart_model} /></section>
      <section>
        <h2>Память</h2>
        <p className="muted">
          Агент знает о вас только эти факты и текущий чат. Сам он ничего не запоминает: факт добавляете вы, здесь или кнопкой «Запомнить» в чате.
        </p>
        <Memories agent={id} facts={facts} />
      </section>
      <section>
        <h2>Удалить агента</h2>
        <p className="muted">Вместе с ним удалятся его память и чаты. Вернуть их нельзя.</p>
        <DeleteAgent id={id} />
      </section>
    </Shell>
  )
}
