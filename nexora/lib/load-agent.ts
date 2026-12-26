import 'server-only'
import type { Session } from './access'
import type { Agent } from './agents'

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i
export const isId = (value: string) => UUID.test(value)

export async function loadAgent({ supabase }: Session, id: string) {
  if (!isId(id)) return null
  const { data, error } = await supabase
    .from('agents')
    .select('id, name, template, color, instructions, tone, model, use_memory')
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`agents: ${error.message}`)
  return data as Agent | null
}
