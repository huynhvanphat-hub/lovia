// Cut positions in seconds in the seven supplied edits, measured at 30 fps.
// Keep the template timing independent of the number of photos and the replacement song.
export const films = {
  crush: { source: 1, duration: 32, layout: 'quad', cut: 18.3, slots: [2, 20], poster: 3.55, beat: 0.43 },
  rain: { source: 2, duration: 25.3, layout: 'dusk', cut: 10.4, slots: [3, 13], poster: 4, beat: 0.76 },
  rush: {
    source: 3,
    duration: 8.8,
    layout: 'collage',
    cuts: [3, 3.3, 3.6, 4, 4.3, 4.7, 5, 5.4, 5.7, 6.3, 7.1, 7.5, 7.9, 8.3],
    slots: [3.14, 3.46, 3.82, 4.15, 4.5, 4.86, 5.22, 5.55, 5.85, 6.75, 7.3, 7.7],
    poster: 1.08,
  },
  pop: { source: 4, duration: 28.7, layout: 'film', cut: 15, slots: [6, 17], poster: 6, beat: 0.414 },
  afterglow: {
    source: 5,
    duration: 25.4,
    layout: 'rose',
    cut: 11.1,
    slots: [3, 14],
    poster: 14,
    beat: 0.445,
  },
  spring: { source: 6, duration: 32, layout: 'tilt', cut: 18.3, slots: [2, 20], poster: 5, beat: 0.43 },
  booth: {
    source: 7,
    duration: 41.3,
    layout: 'split',
    cuts: [13.6, 22.5, 25.7, 27, 27.6],
    slots: [3, 15, 29, 29],
    poster: 30,
    beat: 0.425,
  },
}
export const filmFor = (id) => (Object.hasOwn(films, id) ? films[id] : null)
export const lengthOf = (t) => filmFor(t.id)?.duration ?? t.count * t.seconds
