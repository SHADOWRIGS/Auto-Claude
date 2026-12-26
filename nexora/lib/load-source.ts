import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Source } from '@/components/maker'
import { isId } from './load-agent'
import { loadFeed } from './posts'

// Пост, по мотивам которого делают новый. Недоступный пост просто не подставляется.
export async function loadSource(supabase: SupabaseClient, id: unknown): Promise<Source | null> {
  if (typeof id !== 'string' || !isId(id)) return null
  const [post] = await loadFeed(supabase, { post: id })
  return post ? { id: post.id, name: post.author.name, idea: post.idea || post.poster?.title || post.text.slice(0, 300), poster: post.poster } : null
}
