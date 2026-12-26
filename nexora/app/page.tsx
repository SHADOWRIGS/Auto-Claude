import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Maker } from '@/components/maker'
import { PostCard } from '@/components/post-card'
import { LangSwitch } from '@/components/switches'
import { aiNotice } from '@/lib/config'
import { getT } from '@/lib/i18n/server'
import { loadSource } from '@/lib/load-source'
import { loadFeed } from '@/lib/posts'
import { serverClient } from '@/lib/supabase-server'

const STEPS = [
  ['Придумал', 'Напишите идею одной фразой. Можно взять чужую: у каждого поста есть кнопка «Сделать так же».'],
  ['Сделал', 'Плакат рисуется сразу, пока вы пишете. Поменяйте вид, слова или добавьте фото.'],
  ['Показал', 'Одно нажатие, и пост в ленте. Без вашего «да» ничего не публикуется.'],
]
const DIFFERENCES = [
  ['Листаешь чужое', 'Делаешь своё: первый экран начинается с вашей идеи, а не с чужой ленты'],
  ['Работы с AI прячут', 'AI разрешён и честно подписан меткой. Лента настраивается: всё, только AI, без AI'],
  ['Понравилось, и пролистал', '«Сделать так же» под каждым постом: идея и оформление уже подставлены'],
  ['Разбирайся сам', 'Помощник задаёт не больше трёх вопросов и отдаёт готовый текст'],
]
const QUESTIONS = [
  ['Это бесплатно?', 'Да. Делать посты, смотреть ленту и пользоваться помощником можно бесплатно.'],
  ['Нужно уметь рисовать или писать?', 'Нет. Хватит одной фразы, остальное можно поправить кнопками.'],
  ['Что значит метка «AI»?', 'Что пост сделан с помощью искусственного интеллекта. Такие посты у нас не блокируют и не прячут.'],
  ['Кто увидит мои посты?', 'Все, если профиль открыт. Закройте профиль в настройках, и посты увидят только те, кого вы одобрите.'],
  ['Можно всё удалить?', 'Да. Пост удаляется в два нажатия, аккаунт со всеми постами и фото удаляется в настройках.'],
  ['Сколько мне должно быть лет?', 'Nexora только для тех, кому есть 18.'],
]

export default async function Landing({ searchParams }: PageProps<'/'>) {
  const supabase = await serverClient()
  const { data } = await supabase.auth.getUser()
  if (data.user) redirect('/feed')
  const [t, posts, source, { data: open }] = await Promise.all([
    getT(),
    loadFeed(supabase, {}),
    loadSource(supabase, (await searchParams).like),
    supabase.rpc('registration_status'),
  ])
  return (
    <div className="landing">
      <header className="topbar">
        <span className="brand">Nexora</span>
        <LangSwitch />
        <Link href="/login">{t('Войти')}</Link>
      </header>
      <main>
        <div className="hero" id="try">
          <div className="hero-words">
            <h1>{t('Хватит листать чужое. Сделай своё за минуту.')}</h1>
            <p className="lead">{t('Придумал – сделал – показал')}</p>
          </div>
          <Maker key={source?.id} ai={aiNotice()} closed={!open} source={source} />
        </div>

        <div className="band">
          <h2>{t('Что показывают сейчас')}</h2>
          {posts.length ? (
            <div className="wall">{posts.slice(0, 6).map((post) => <PostCard key={post.id} post={post} guest />)}</div>
          ) : (
            <p className="lead">{t('Пока ни одного поста. Ваш может стать первым.')} <a href="#try">{t('Написать идею')}</a></p>
          )}
        </div>

        <ol className="steps">
          {STEPS.map(([title, text]) => <li key={title}><h2>{t(title!)}</h2><p>{t(text!)}</p></li>)}
        </ol>

        <div className="band">
          <h2>{t('Чем это не похоже на другие соцсети')}</h2>
          <dl className="versus">
            {DIFFERENCES.map(([usual, here]) => (
              <div key={usual}><dt>{t(usual!)}</dt><dd>{t(here!)}</dd></div>
            ))}
          </dl>
        </div>

        <div className="band faq">
          <h2>{t('Вопросы')}</h2>
          {QUESTIONS.map(([question, answer]) => (
            <details key={question}><summary>{t(question!)}</summary><p>{t(answer!)}</p></details>
          ))}
        </div>

        <div className="finale">
          <p>{t('Какая у вас идея?')}</p>
          <a className="button main" href="#try">{t('Попробовать бесплатно')}</a>
        </div>
      </main>
      <footer><Link href="/rules">{t('Правила и данные')}</Link></footer>
    </div>
  )
}
