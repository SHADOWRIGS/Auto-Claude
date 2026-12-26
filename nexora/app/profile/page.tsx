import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { getT } from '@/lib/i18n/server'
import { signer } from '@/lib/posts'
import { ProfileForm } from './form'

export default async function ProfilePage() {
  const session = await requireAccess('/profile')
  const { supabase, user } = session
  const [t, { data, error }] = await Promise.all([
    getT(),
    supabase.from('profiles').select('display_name, bio, photo, is_private').eq('id', user.id).single(),
  ])
  if (error) throw new Error(`profiles: ${error.message}`)
  const url = await signer(supabase, [data.photo])
  return (
    <Shell session={session} title={t('Мой профиль')}>
      <section>
        <ProfileForm id={user.id} name={data.display_name} bio={data.bio} photo={url(data.photo)} path={data.photo} closed={data.is_private} />
      </section>
    </Shell>
  )
}
