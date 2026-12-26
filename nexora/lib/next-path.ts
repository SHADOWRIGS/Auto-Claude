const ID = '[\\w-]{36}'
const PATH = new RegExp(
  `^/(feed|create(\\?like=${ID})?|do|settings|profile|billing|security|owner|moderation|reset-password|agents(/new|/${ID}(/settings)?)?|chat/${ID}|p/${ID}|u/${ID})$`,
)

// Только известные страницы, чтобы ссылка не увела на чужой сайт.
export function nextPath(value: unknown) {
  return typeof value === 'string' && PATH.test(value) ? value : '/feed'
}
