import React, { useState, useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import {
  Volume2,
  Flame,
  TreePine,
  Images,
  Heart,
  Play,
  Pause,
  Film,
  ArrowUpRight,
  Music2,
} from 'lucide-react'
import { Modal, duration } from './ui'
import { TikTokCard } from './TikTok'
import './capcut.css'

function actionLabel(t) {
  return t.platform === 'TikTok' ? 'Xem trên TikTok' : 'Dùng mẫu trên CapCut'
}

function combineCards(items, clips) {
  const urls = new Set(items.map((t) => t.url))
  const videos = clips.filter((clip) => !urls.has(clip.url))
  const cards = []
  let next = 0
  for (const item of items) {
    cards.push(item)
    if (cards.length % 4 === 3 && next < videos.length) cards.push(videos[next++])
  }
  return cards.concat(videos.slice(next))
}

const counts = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })

export function filterWeek(items, category, order) {
  const matches = items.filter((t) => ['all', 'fresh'].includes(category) || t.topics.includes(category))
  if (order === 'short') matches.sort((a, b) => a.seconds - b.seconds)
  if (order === 'few') matches.sort((a, b) => a.count - b.count)
  if (order === 'uses') matches.sort((a, b) => b.uses - a.uses)
  return matches
}

function openCapCut(e, item) {
  if (item.platform === 'TikTok') return
  const templateId = item.url.match(/\/template-detail\/(?:[^/]+\/)?(\d+)$/)?.[1]
  if (!templateId) return
  if (
    e.ctrlKey ||
    e.metaKey ||
    e.shiftKey ||
    e.altKey ||
    e.button !== 0 ||
    !(
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    )
  )
    return
  e.preventDefault()
  const link = 'capcut://template/detail?template_id=' + templateId + '&enter_from=smart_app_banner'
  const cancel = () => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', cancel)
    window.removeEventListener('pagehide', cancel)
  }
  const timer = setTimeout(() => {
    cancel()
    if (!document.hidden) window.location.assign(item.url)
  }, 1800)
  document.addEventListener('visibilitychange', cancel)
  window.addEventListener('pagehide', cancel)
  window.location.assign(link)
}

function Preview({ t, open, suspended }) {
  const box = useRef(null)
  const [visible, setVisible] = useState(false)
  const [failed, setFailed] = useState(false)
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const video = useRef(null)
  useEffect(() => {
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0 })
    io.observe(box.current)
    const onChange = () => {
      if (document.hidden) video.current?.pause()
      else if (!paused)
        video.current?.play().catch((error) => {
          if (error.name === 'NotAllowedError') setPaused(true)
        })
    }
    if (visible && !document.hidden && !paused) onChange()
    document.addEventListener('visibilitychange', onChange)
    return () => {
      io.disconnect()
      document.removeEventListener('visibilitychange', onChange)
    }
  }, [paused, visible])
  const Icon = t.unit === 'ảnh' ? Images : Film
  const Control = paused ? Play : Pause
  const christmas = t.topics.includes('christmas')
  return (
    <div className="cc-preview" ref={box}>
      <img src={t.cover} loading="lazy" alt="" />
      {visible && t.preview && !suspended && !failed && (
        <video
          ref={video}
          src={t.preview}
          poster={t.cover}
          autoPlay={!paused && !document.hidden}
          muted
          loop
          playsInline
          preload={paused ? 'none' : 'auto'}
          onError={() => setFailed(true)}
          onPlaying={() => setPaused(false)}
        />
      )}
      <button
        className="cc-sound"
        type="button"
        onClick={() => open(t)}
        title={t.playback ? 'Phát từ đầu có tiếng' : 'Xem bản đầy đủ trên ' + (t.platform || 'CapCut')}
        aria-label={
          (t.playback ? 'Phát từ đầu có tiếng · ' : 'Xem trên ' + (t.platform || 'CapCut') + ' · ') + t.name
        }
      >
        <span>
          <Volume2 size={18} />
        </span>
      </button>
      <span
        className={christmas ? 'cc-hot cc-noel' : 'cc-hot'}
        title={t.uses ? t.uses.toLocaleString('vi-VN') + ' lượt dùng trên CapCut' : t.badge}
      >
        {christmas ? <TreePine size={14} /> : <Flame size={14} fill="currentColor" />}
        {christmas ? 'Noel' : t.badge || 'Hot'}
        {!!t.uses && <span>{counts.format(t.uses).replace('.', ',')}</span>}
      </span>
      <div className="meta">
        {failed || !t.preview ? (
          <span>{duration(t.seconds)}</span>
        ) : (
          <button
            type="button"
            aria-label={(paused ? 'Phát thử ' : 'Tạm dừng ') + t.name}
            onClick={() => {
              if (paused) video.current?.play().catch(() => setPaused(true))
              else {
                video.current?.pause()
                setPaused(true)
              }
            }}
          >
            <Control size={13} fill="currentColor" />
            {duration(t.seconds)}
          </button>
        )}
        <span>
          <Icon size={16} />
          {t.count} {t.unit}
        </span>
      </div>
    </div>
  )
}

function FullPreview({ t, player, close }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const pause = () => {
      if (document.hidden) player.current?.pause()
    }
    document.addEventListener('visibilitychange', pause)
    return () => document.removeEventListener('visibilitychange', pause)
  }, [player])
  return (
    <Modal title={t.name} close={close}>
      <div className="cc-full">
        {!failed ? (
          <video
            controls
            playsInline
            ref={player}
            poster={t.cover}
            src={t.playback.url}
            onError={() => setFailed(true)}
          />
        ) : (
          <p role="alert">Không phát được video. Bạn có thể mở liên kết gốc bên dưới.</p>
        )}
        <div className="cc-now">
          <Music2 size={17} />
          <div>
            <small>{t.playback.track ? 'Nhạc nghe thử từ thư viện Lovia' : 'Âm thanh của video'}</small>
            <strong>{t.playback.track || t.song}</strong>
          </div>
        </div>
        <a
          className="cc-open"
          href={t.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            player.current?.pause()
            openCapCut(e, t)
          }}
        >
          {actionLabel(t)} <ArrowUpRight size={16} />
        </a>
      </div>
    </Modal>
  )
}

export function CapCards({ items, favorites, toggle, clips = [] }) {
  const [selected, setSelected] = useState(null)
  const cards = combineCards(items, clips)
  const player = useRef(null)
  function open(t) {
    if (!t.playback) {
      window.open(t.url, '_blank', 'noopener,noreferrer')
      return
    }
    // Start in the click handler so mobile browsers allow audible playback.
    flushSync(() => setSelected(t))
    player.current.play().catch(() => {
      /* Native controls remain available if playback is blocked. */
    })
  }
  function close() {
    player.current?.pause()
    setSelected(null)
  }
  if (!cards.length) return null
  return (
    <>
      <div className="grid cc-grid">
        {cards.map((t) => {
          if (t.player) return <TikTokCard key={t.url} clip={t} suspended={Boolean(selected)} />
          const liked = favorites.includes(t.id)
          return (
            <article key={t.id}>
              <Preview t={t} open={open} suspended={Boolean(selected)} />
              <button
                className={'heart ' + (liked ? 'liked' : '')}
                aria-pressed={liked}
                aria-label={(liked ? 'Bỏ lưu ' : 'Lưu ') + t.name}
                onClick={() => toggle(t.id)}
              >
                <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
              </button>
              <h3 title={t.name}>{t.name}</h3>
              <p className="cc-song" title={t.song + ' · Mẫu của ' + t.author}>
                <Music2 size={14} />
                <span>{t.song}</span>
              </p>
              <a
                className="cc-open"
                href={t.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => openCapCut(e, t)}
                title={'Mở ' + t.title + ' của ' + t.author + ' trên ' + (t.platform || 'CapCut')}
              >
                {actionLabel(t)} <ArrowUpRight size={16} />
              </a>
            </article>
          )
        })}
      </div>
      {selected && <FullPreview t={selected} close={close} player={player} />}
    </>
  )
}
