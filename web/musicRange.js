import { useLayoutEffect } from 'react'

export function restart(media, start) {
  if (!media) return
  media.currentTime = start ?? 0
  return media.play()
}

// Use the media clock, including after buffering, a native seek or a speed change.
export function useMusicRange(ref, src, start = 0, end = null, repeat = true) {
  useLayoutEffect(() => {
    const media = ref.current
    if (!media || !src) return
    let timer
    const stop = () => clearTimeout(timer)
    function check() {
      stop()
      if (!media.readyState || media.seeking) return
      const limit = Math.min(end ?? Infinity, media.duration)
      if (!(start < limit)) {
        media.pause()
        return
      }
      if (media.currentTime < start - 0.001) {
        media.currentTime = start
        return
      }
      if (media.ended || media.currentTime >= limit) {
        if (!repeat) {
          media.pause()
          return
        }
        const ended = media.ended
        media.currentTime = start
        if (ended && !document.hidden) media.play().catch(() => {})
        return
      }
      if (!media.paused && media.playbackRate > 0 && end != null)
        timer = setTimeout(check, Math.max(16, ((limit - media.currentTime) * 1000) / media.playbackRate))
    }
    function position() {
      if (media.readyState && start < media.duration && media.currentTime !== start)
        media.currentTime = start
      check()
    }
    const events = ['playing', 'timeupdate', 'seeked', 'ratechange', 'ended']
    events.forEach((event) => media.addEventListener(event, check))
    media.addEventListener('loadedmetadata', position)
    media.addEventListener('pause', stop)
    position()
    return () => {
      stop()
      events.forEach((event) => media.removeEventListener(event, check))
      media.removeEventListener('loadedmetadata', position)
      media.removeEventListener('pause', stop)
    }
  }, [ref, src, start, end, repeat])
}
