import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { cleanPoster, type Poster } from './poster'

export type Person = { id: string; name: string; photo: string | null }
export type Post = {
  id: string
  text: string
  idea: string
  poster: Poster | null
  photos: string[]
  ai: boolean
  hidden: boolean
  created_at: string
  likes_count: number
  comments_count: number
  author: Person
  mine: boolean
  liked: boolean
  remix: { id: string; name: string } | null
}
export type Comment = { id: string; text: string; created_at: string; mine: boolean; author: Person }
export type FeedQuery = { scope?: 'all' | 'following'; ai?: 'all' | 'ai' | 'human'; author?: string; post?: string; before?: string }

export const PAGE = 12

// Хранилище закрытое: каждому читателю выдаются свои временные ссылки на час.
export async function signer(supabase: SupabaseClient, paths: (string | null)[]) {
  const unique = [...new Set(paths.filter((path) => path !== null))]
  if (!unique.length) return () => null
  const { data, error } = await supabase.storage.from('photos').createSignedUrls(unique, 3600)
  if (error) console.error('photos', error.message)
  const urls = new Map(data?.map((item) => [item.path, item.signedUrl]))
  return (path: string | null) => (path && urls.get(path)) || null
}

export async function loadFeed(supabase: SupabaseClient, query: FeedQuery) {
  const { data, error } = await supabase.rpc('feed', {
    p_scope: query.scope ?? 'all',
    p_ai: query.ai ?? 'all',
    p_author: query.author ?? null,
    p_post: query.post ?? null,
    p_before: query.before ?? null,
  })
  if (error) throw new Error(`feed: ${error.message}`)
  const posts = data as Post[]
  const url = await signer(supabase, posts.flatMap((post) => [post.author.photo, ...post.photos]))
  return posts.map((post) => ({
    ...post,
    poster: cleanPoster(post.poster),
    photos: post.photos.map(url).filter((photo) => photo !== null),
    author: { ...post.author, photo: url(post.author.photo) },
  }))
}

export async function loadComments(supabase: SupabaseClient, post: string) {
  const { data, error } = await supabase.rpc('post_comments', { p_post: post })
  if (error) throw new Error(`post_comments: ${error.message}`)
  const comments = data as Comment[]
  const url = await signer(supabase, comments.map((comment) => comment.author.photo))
  return comments.map((comment) => ({ ...comment, author: { ...comment.author, photo: url(comment.author.photo) } }))
}
