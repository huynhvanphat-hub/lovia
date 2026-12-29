import React, { useEffect, useState } from 'react'
import { ArrowUpRight, Music2 } from 'lucide-react'
import { appTarget, api } from './ui'
export { tiktokUrl } from '../shared/tiktok'

export function useTikTokClips(query, revision) {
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
  }, [query, attempt, revision])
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

export function TikTokCard({ clip, children }) {
  return (
    <article className="tik-card">
      {children || (
        <div className="cc-preview tik-unavailable">
          <Music2 size={30} />
          <span>Mẫu này chưa có âm thanh gốc.</span>
        </div>
      )}
      <h3 title={'@' + clip.author}>@{clip.author}</h3>
      <p className="cc-song">
        <Music2 size={14} />
        {children ? 'Âm thanh gốc' : 'TikTok'}
      </p>
      <a className="cc-open" href={clip.url} target={appTarget} rel="noopener noreferrer">
        Xem trên TikTok <ArrowUpRight size={16} />
      </a>
    </article>
  )
}
