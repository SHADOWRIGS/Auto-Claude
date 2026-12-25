import { notFound } from 'next/navigation'
import { Chat, type Message } from '@/components/chat'
import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { aiNotice } from '@/lib/config'
import { isId, loadAgent } from '@/lib/load-agent'

export default async function ChatPage({ params }: PageProps<'/chat/[id]'>) {
  const { id } = await params
  const session = await requireAccess(`/chat/${id}`)
  if (!isId(id)) notFound()
  const { data: chat } = await session.supabase.from('conversations').select('agent_id').eq('id', id).maybeSingle()
  const agent = chat && (await loadAgent(session, chat.agent_id))
  if (!agent) notFound()
  const { data: messages, error } = await session.supabase
    .from('messages')
    .select('id, role, content')
    .eq('conversation_id', id)
    .order('id', { ascending: false })
    .limit(200)
  if (error) throw new Error(`messages: ${error.message}`)
  return (
    <Shell session={session}>
      <Chat key={id} agent={agent} conversation={id} initial={(messages as Message[]).reverse()} notice={aiNotice()} />
    </Shell>
  )
}
