import Link from 'next/link'
import { redirect } from 'next/navigation'
import { REASONS } from '@/components/more'
import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { getT } from '@/lib/i18n/server'
import { Decision } from './decision'

type Report = {
  id: string
  reason: keyof typeof REASONS
  note: string
  kind: 'post' | 'comment' | 'profile'
  post_id: string | null
  author_id: string
  author_name: string
  content: string
}
const KINDS = { post: 'Пост', comment: 'Комментарий', profile: 'Профиль' }
const LABELS: Record<Report['reason'], string> = {
  children: 'Вредит детям', fraud: 'Мошенничество', fake: 'Выдаёт себя за другого или подделка', violence: 'Угрозы, насилие, травля', adult: 'Откровенное содержание', other: 'Другое',
}

export default async function ModerationPage() {
  const session = await requireAccess('/moderation')
  if (!session.access.is_moderator) redirect('/settings')
  const [t, { data, error }] = await Promise.all([getT(), session.supabase.rpc('open_reports')])
  if (error) throw new Error(`open_reports: ${error.message}`)
  const reports = data as Report[]
  return (
    <Shell session={session} title={t('Жалобы')}>
      {reports.length === 0 && <p className="lead">{t('Новых жалоб нет.')}</p>}
      {reports.map((report) => (
        <section key={report.id}>
          <h2>{t(LABELS[report.reason])}</h2>
          <p className="muted">
            {t(KINDS[report.kind])} · <Link href={`/u/${report.author_id}`}><bdi>{report.author_name || t('Без имени')}</bdi></Link>
            {report.post_id && <> · <Link href={`/p/${report.post_id}`}>{t('Открыть пост')}</Link></>}
          </p>
          {report.content && <blockquote dir="auto">{report.content}</blockquote>}
          {report.note && <p dir="auto">{t('Пояснение: {note}', { note: report.note })}</p>}
          <Decision id={report.id} profile={report.kind === 'profile'} />
        </section>
      ))}
    </Shell>
  )
}
