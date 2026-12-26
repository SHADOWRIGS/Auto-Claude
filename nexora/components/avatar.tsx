import { hash, PALETTES } from '@/lib/poster'

const COLORS = Object.values(PALETTES)

export function Avatar({ person, large }: { person: { id: string; name: string; photo: string | null }; large?: boolean }) {
  const [background, color] = COLORS[hash(person.id) % COLORS.length]!
  return (
    <span className={`avatar${large ? ' large' : ''}`} style={{ background, color }} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {person.photo ? <img src={person.photo} alt="" /> : [...person.name.trim()][0]?.toUpperCase()}
    </span>
  )
}
