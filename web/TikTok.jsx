import React, { useEffect, useState } from 'react'
import { ArrowUpRight, Music2 } from 'lucide-react'
import { appTarget, api } from './ui'
export { tiktokUrl } from '../shared/tiktok'

export function useTikTokClips(query) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (query === null) return
    const controller = new AbortController()
    const params = query ? '?' + new URLSearchParams({ q: query }) : ''
    api('/tiktok' + params, { signal: controller.signal })
      .then(({ clips }) => {
        if (!controller.signal.aborted) setResult({ query, clips })
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ query, error: true })
      })
    return () => controller.abort()
  }, [query, attempt])
  const current = result?.query === query ? result : null
  return {
    clips: current?.clips ?? [],
    loading: !current,
    error: current?.error,
    retry: () => {
      setResult(null)
      setAttempt((n) => n + 1)
    },
  }
}

export function TikTokCard({ clip, suspended }) {
  return (
    <article className="tik-card">
      <div className="cc-preview">
        {!suspended && (
          <iframe
            title={'TikTok @' + clip.author}
            src={clip.player}
            allow="fullscreen; encrypted-media; picture-in-picture"
            loading="lazy"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        )}
      </div>
      <h3 title={'@' + clip.author}>@{clip.author}</h3>
      <p className="cc-song">
        <Music2 size={14} />
        TikTok
      </p>
      <a className="cc-open" href={clip.url} target={appTarget} rel="noopener noreferrer">
        Xem trên TikTok <ArrowUpRight size={16} />
      </a>
    </article>
  )
}
