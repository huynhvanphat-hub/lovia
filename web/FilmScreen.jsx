import React, { useLayoutEffect, useRef, useState } from 'react'
import { preparePhoto, compositor } from '../shared/compositor'

function surface(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

export default function FilmScreen({ film, photos, time }) {
  const canvas = useRef()
  const paint = useRef()
  const clock = useRef(time)
  const [error, setError] = useState(false)
  useLayoutEffect(() => {
    let cancelled = false
    setError(false)
    const el = canvas.current
    el.getContext('2d').clearRect(0, 0, el.width, el.height)
    async function load() {
      const frames = []
      for (const p of photos) {
        const image = new Image()
        image.src = p.url
        await image.decode()
        if (cancelled) return
        frames.push(preparePhoto(surface, image, film, 1280))
      }
      paint.current = compositor(el, frames, film, surface)
      paint.current(clock.current)
    }
    load().catch(() => {
      if (!cancelled) setError(true)
    })
    return () => {
      cancelled = true
      paint.current = null
    }
  }, [film, photos])
  useLayoutEffect(() => {
    clock.current = time
    paint.current?.(time)
  }, [time])
  return (
    <>
      <canvas ref={canvas} className="film-screen" width="450" height="800" />
      {error && (
        <div className="blank" role="alert">
          Không đọc được ảnh. Hãy thử ảnh khác.
        </div>
      )}
    </>
  )
}
