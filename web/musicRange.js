import { useLayoutEffect } from 'react'

export function restart(media, start) {
  if (!media) return
  media.currentTime = start ?? 0
  return media.play()
}

// Start both elements during the gesture so mobile browsers allow the audible play().
export function restartPreview(video, audio, start) {
  if (!video) return restart(audio, start)
  if (!audio) return restart(video, start)
  video.muted = true
  return Promise.all([restart(video, 0), restart(audio, start)])
}

export function usePreviewRange(video, audio, item, src, audible) {
  const { audio_url, music_start, music_end } = item
  useMusicRange(video, !audio_url && src, music_start, music_end)
  useMusicRange(audio, audible && src && audio_url, music_start, music_end)
  useLayoutEffect(() => {
    const picture = video.current
    const track = audio.current
    if (!src || !audio_url || !track || !audible) return
    const pause = () => track.pause()
    if (!picture) return pause
    const resume = () => {
      if (!document.hidden && !picture.paused && track.paused) track.play().catch(() => {})
    }
    const rate = () => {
      track.playbackRate = picture.playbackRate
    }
    // Native controls must never mix the short MP4 soundtrack with the full song.
    const mute = () => {
      if (!picture.muted) picture.muted = true
    }
    const events = { pause, waiting: pause, playing: resume, ratechange: rate, volumechange: mute }
    for (const [name, fn] of Object.entries(events)) picture.addEventListener(name, fn)
    return () => {
      pause()
      for (const [name, fn] of Object.entries(events)) picture.removeEventListener(name, fn)
    }
  }, [video, audio, src, audio_url, audible])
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
