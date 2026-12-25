const MESSAGES: [RegExp, string][] = [
  [/invalid login credentials/i, 'Неверная почта или пароль.'],
  [/email not confirmed/i, 'Сначала подтвердите почту по ссылке из письма.'],
  [/invalid totp|invalid.*code/i, 'Код не подошёл. Дождитесь нового кода и проверьте время на телефоне.'],
  [/database error saving new user|registration_closed/i, 'Регистрация закрыта или код владельца не подошёл.'],
  [/ai_not_configured/i, 'Агент ещё не подключён: владельцу нужно добавить ключ Claude API.'],
  [/ai_disabled/i, 'Агенты временно выключены владельцем.'],
  [/ai_failed/i, 'Агент не смог ответить. Отправьте вопрос ещё раз.'],
  [/month_limit/i, 'Лимит AI на этот месяц исчерпан. Он обновится первого числа.'],
  [/daily_limit/i, 'Общий дневной лимит AI исчерпан. Попробуйте завтра.'],
  [/duplicate_request/i, 'Этот вопрос уже отправлен. Обновите страницу.'],
  [/invalid_message/i, 'Сообщение пустое или длиннее 4000 знаков.'],
  [/agent_limit/i, 'Больше агентов на вашем тарифе создать нельзя.'],
  [/plan_required/i, 'Умная модель доступна в тарифе Pro.'],
  [/memory_limit/i, 'Память заполнена: 40 фактов. Удалите лишние.'],
  [/billing_not_configured/i, 'Оплата ещё не подключена.'],
  [/already_subscribed/i, 'Подписка уже действует.'],
  [/billing_failed/i, 'Stripe не ответил. Деньги не списаны, попробуйте ещё раз.'],
  [/not_found/i, 'Не найдено. Возможно, это уже удалено.'],
  [/violates check/i, 'Значение не подходит: проверьте длину текста и числа.'],
  [/backup_factor_required/i, 'Сначала добавьте запасное устройство в разделе «Безопасность».'],
  [/not_allowed/i, 'Недостаточно прав. Войдите заново со вторым фактором.'],
  [/mfa_required|aal2/i, 'Нужен вход со вторым фактором.'],
  [/rate limit|too many|security purposes/i, 'Слишком много попыток. Подождите минуту.'],
  [/different from the old/i, 'Новый пароль должен отличаться от старого.'],
  [/password/i, 'Пароль слишком простой: нужно не меньше 10 символов.'],
  [/fetch|network/i, 'Нет связи с сервером. Проверьте интернет.'],
]

export function errorText(error: { message: string }) {
  return MESSAGES.find(([pattern]) => pattern.test(error.message))?.[1] ?? 'Не получилось. Попробуйте ещё раз.'
}
