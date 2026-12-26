import 'server-only'
import type { Session } from './access'

export type Usage = { plan: 'free' | 'pro' | 'owner'; agent_limit: number; smart_model: boolean; used_percent: number }

export async function loadUsage({ supabase }: Session) {
  const { data, error } = await supabase.rpc('my_usage')
  if (error) throw new Error(`my_usage: ${error.message}`)
  return data as Usage
}
