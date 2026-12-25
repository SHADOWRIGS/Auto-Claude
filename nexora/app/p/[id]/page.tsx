import { notFound } from 'next/navigation'
import { PostCard } from '@/components/post-card'
import { Shell } from '@/components/shell'
import { viewer } from '@/lib/access'
import { getT } from '@/lib/i18n/server'
import { isId } from '@/lib/load-agent'
import { loadComments, loadFeed } from '@/lib/posts'
import { Comments } from './comments'

export default async function PostPage({ params }: PageProps<'/p/[id]'>) {
  const { id } = await params
  if (!isId(id)) notFound()
  const session = await viewer(`/p/${id}`)
  const [t, [post], comments] = await Promise.all([getT(), loadFeed(session.supabase, { post: id }), loadComments(session.supabase, id)])
  if (!post) notFound()
  return (
    <Shell session={session}>
      <h1 className="sr">{t('Пост: {name}', { name: post.author.name })}</h1>
      <PostCard post={post} guest={!session.user} full />
      <Comments post={post.id} own={post.mine} guest={!session.user} comments={comments} />
    </Shell>
  )
}
