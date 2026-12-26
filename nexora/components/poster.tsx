import { PALETTES, type Pattern, type Poster as PosterData } from '@/lib/poster'

// Рисунок занимает низ плаката и никогда не заходит под заголовок.
function Art({ pattern, seed, a, b }: { pattern: Pattern; seed: number; a: string; b: string }) {
  const at = (index: number, max: number) => (((seed >>> (index % 5)) * (index + 3) * 37) % 1000) / 1000 * max
  switch (pattern) {
    case 'rings': {
      const x = 90 + at(1, 220)
      return <>{[150, 112, 76, 42].map((r, i) => <circle key={r} cx={x} cy={190} r={r} fill={i % 2 ? b : a} />)}</>
    }
    case 'waves':
      return <>{[0, 1, 2, 3].map((i) => {
        const y = 60 + i * 38
        const shift = -at(i + 1, 90)
        return <path key={i} d={`M${shift} ${y}q25-42 50 0t50 0 50 0 50 0 50 0 50 0 50 0 50 0 50 0 50 0 50 0`} fill="none" stroke={i % 2 ? b : a} strokeWidth={17} />
      })}</>
    case 'rays': {
      const x = 120 + at(2, 160)
      return <>
        {Array.from({ length: 13 }, (_, i) => {
          const from = Math.PI + (i * Math.PI) / 13
          const to = from + Math.PI / 26
          return <path key={i} d={`M${x} 205L${x + 420 * Math.cos(from)} ${205 + 420 * Math.sin(from)}L${x + 420 * Math.cos(to)} ${205 + 420 * Math.sin(to)}Z`} fill={a} />
        })}
        <circle cx={x} cy={205} r={72} fill={b} />
      </>
    }
    case 'dots':
      return <>{Array.from({ length: 27 }, (_, i) => (
        <circle key={i} cx={24 + (i % 9) * 44} cy={48 + Math.floor(i / 9) * 56} r={6 + at(i, 17)} fill={(seed + i) % 4 ? a : b} />
      ))}</>
    case 'hills': {
      const x = at(3, 130)
      return <>
        <circle cx={300 - x} cy={74} r={44} fill={b} />
        <path d={`M-20 200L${70 + x} 62L${210 + x} 200Z`} fill={a} />
        <path d={`M${150 - x / 2} 200Q290 ${84 + x / 3} 430 200Z`} fill={b} opacity={0.9} />
      </>
    }
    case 'blocks':
      return <>{Array.from({ length: 8 }, (_, i) => {
        const height = 40 + at(i + 1, 130)
        return <rect key={i} x={i * 50} y={200 - height} width={50} height={height} fill={(seed + i) % 3 ? a : b} />
      })}</>
  }
}

export function Poster({ poster, small }: { poster: PosterData; small?: boolean }) {
  const [bg, fg, a, b] = PALETTES[poster.palette]
  const size = poster.title.length < 24 ? 'big' : poster.title.length < 55 ? 'mid' : 'long'
  return (
    <div className={`poster ${size}${small ? ' small' : ''}`} style={{ background: bg, color: fg }}>
      <p className="poster-title" dir="auto">{poster.title}</p>
      <div className="poster-art">
        <svg viewBox="0 0 400 200" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
          <Art pattern={poster.pattern} seed={poster.seed} a={a} b={b} />
        </svg>
        {poster.emoji && <span className="poster-emoji" aria-hidden="true">{poster.emoji}</span>}
      </div>
    </div>
  )
}
