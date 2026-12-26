'use server'

import { isId } from '@/lib/load-agent'
import { loadFeed, type FeedQuery } from '@/lib/posts'
import { serverClient } from '@/lib/supabase-server'

// Следующая страница ленты. Что можно видеть, решает RLS.
export async function morePosts({ scope, ai, author, before }: FeedQuery) {
  if ((author && !isId(author)) || !before || Number.isNaN(Date.parse(before))) return []
  return loadFeed(await serverClient(), { scope, ai, author, before })
}
