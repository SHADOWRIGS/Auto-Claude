import type { T } from './i18n'

export type TaskKey = 'social' | 'clients' | 'mail' | 'learn'
type Task = {
  title: string
  about: string
  questions: string[]
  // Черновик без AI. Нет функции — задание появляется, только когда AI подключён.
  draft?: (answers: string[], t: T) => string
}

// Не больше трёх вопросов на задание.
export const TASKS: Record<TaskKey, Task> = {
  social: {
    title: 'Соцсети и ролики',
    about: 'Пост или сценарий короткого ролика',
    questions: ['О чём рассказать?', 'Для кого это?', 'Что человеку сделать дальше?'],
    draft: ([topic, who, next], t) => [topic, who && t('Для кого: {who}', { who }), next].filter(Boolean).join('\n\n'),
  },
  clients: {
    title: 'Ответить клиенту',
    about: 'Вежливый ответ на сообщение или отзыв',
    questions: ['Что написал клиент?', 'Что вы хотите ответить?'],
    draft: ([, reply], t) => [t('Здравствуйте! Спасибо, что написали.'), reply, t('Если останутся вопросы, напишите, я помогу.')].join('\n\n'),
  },
  mail: {
    title: 'Почта и документы',
    about: 'Письмо, заявление, просьба',
    questions: ['Кому пишем?', 'Что нужно сказать?', 'Как подписать?'],
    draft: ([who, what, from], t) => [t('Здравствуйте, {who}!', { who: who ?? '' }), what, `${t('С уважением,')}\n${from}`].join('\n\n'),
  },
  learn: {
    title: 'Объяснить и научить',
    about: 'Любая тема простыми словами',
    questions: ['Что объяснить?', 'Что вы уже знаете об этом?'],
  },
}
