import React, { useState, useEffect } from 'react'
import { ArrowUpRight, Music2, Play } from 'lucide-react'
import { canonical, reviewQuery, tiktokUrl, videoUrl } from '../shared/tiktok'
import { communityPlace } from '../shared/travel'
import { appTarget, api } from './ui'

export function ReviewSearch({ place, compact = false }) {
  return (
    <a
      className="review-search"
      href={place.tiktokUrl || tiktokUrl(reviewQuery(place.name, place.address))}
      target={appTarget}
      rel="noopener noreferrer"
      aria-label={'Tìm review ' + place.name + ' trên TikTok'}
    >
      <Music2 size={15} />
      {compact ? 'TikTok' : 'Tìm review trên TikTok'}
      <ArrowUpRight size={13} />
    </a>
  )
}

export function PlaceVideos({ place, enabled }) {
  const { name, address } = place
  const [results, setResults] = useState([])
  const [active, play] = useState(null)
  useEffect(() => {
    if (!enabled || !name || !address) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      api('/places/videos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, address }),
        signal: controller.signal,
      })
        .then((rows) => {
          if (!controller.signal.aborted) setResults(rows)
        })
        .catch(() => {})
    }, 350)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [enabled, name, address])
  const videos = new Map()
  function add(link, source) {
    const clip = canonical(link)
    if (clip && !videos.has(clip.id)) videos.set(clip.id, { ...clip, source })
  }
  if (communityPlace(place)) {
    for (const review of place.reviews ?? []) {
      for (const link of (review.text ?? '').split(/\s+/)) add(link, 'Cộng đồng Lovia')
    }
  }
  results.forEach((link) => add(link, 'Video gợi ý'))
  return (
    <div className="place-videos">
      <ReviewSearch place={place} />
      {[...videos.values()].slice(0, 3).map((clip) => (
        <div key={clip.id} className="review-video">
          <button className="textbtn" onClick={() => play(active === clip.id ? null : clip.id)}>
            <Play size={14} />
            {active === clip.id ? 'Đóng video' : 'Xem trước'}
          </button>
          <a href={videoUrl(clip)} target={appTarget} rel="noopener noreferrer">
            {clip.source} · @{clip.author} <ArrowUpRight size={14} />
          </a>
        </div>
      ))}
      {videos.has(active) && (
        <iframe
          title={'Review TikTok · ' + name}
          key={active}
          src={'https://www.tiktok.com/player/v1/' + active + '?autoplay=0&rel=0'}
          allowFullScreen
          referrerPolicy="no-referrer"
        />
      )}
    </div>
  )
}
