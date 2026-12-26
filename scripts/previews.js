import { mkdir } from 'node:fs/promises'
import { encodeFilm } from '../server/film-worker.js'
const demo = {
  rush: 'p23 p47 p31 bike p62 p14 p24 golden coast p25 p45 p22',
  crush: 'p43 p44',
  booth: 'p31 p37 p14 p31',
  pop: 'p14 p31',
  rain: 'p34 p45',
  afterglow: 'p45 p47',
  spring: 'p38 p25',
}

await mkdir('public/previews', { recursive: true })
for (const [id, covers] of Object.entries(demo)) {
  const photos = covers.split(' ').map((id) => ({ path: 'public/covers/' + id + '.webp' }))
  const base = 'public/previews/' + id
  await encodeFilm({
    id,
    files: { photos },
    width: 360,
    height: 640,
    poster: base + '.webp',
    output: base + '.mp4',
  })
  console.log(id)
}
