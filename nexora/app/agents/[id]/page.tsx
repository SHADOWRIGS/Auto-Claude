import { notFound } from 'next/navigation'
import { Chat } from '@/components/chat'
import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { aiNotice } from '@/lib/config'
import { loadAgent } from '@/lib/load-agent'

export default async function AgentPage({ params }: PageProps<'/agents/[id]'>) {
  const { id } = await params
  const session = await requireAccess(`/agents/${id}`)
  const agent = await loadAgent(session, id)
  if (!agent) notFound()
  return (
    <Shell session={session}>
      <Chat key={id} agent={agent} initial={[]} notice={aiNotice()} />
    </Shell>
  )
}
