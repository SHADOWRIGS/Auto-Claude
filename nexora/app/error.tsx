'use client'

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="narrow">
      <h1>Страница не загрузилась</h1>
      <p>Сервер не ответил. Данные не потеряны.</p>
      <button onClick={reset}>Повторить</button>
    </main>
  )
}
