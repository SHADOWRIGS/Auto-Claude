import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { ProfileForm } from './form'

export default async function ProfilePage() {
  const session = await requireAccess('/profile')
  const { data } = await session.supabase.from('profiles').select('display_name, bio').maybeSingle()
  return (
    <Shell session={session} title="Профиль">
      <section>
        <p className="muted">Почта: {session.user.email}. Профиль пока видите только вы: друзья появятся на следующем этапе.</p>
        <ProfileForm id={session.user.id} name={data?.display_name ?? ''} bio={data?.bio ?? ''} />
      </section>
    </Shell>
  )
}
