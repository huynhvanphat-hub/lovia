import React, { useState, useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import {
  Volume2,
  VolumeX,
  Maximize2,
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
import { appTarget, Modal, duration } from './ui'
import { TikTokCard } from './TikTok'
import { restartPreview, usePreviewRange } from './musicRange'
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

function stayOnCard(e) {
  e.preventDefault()
  e.stopPropagation()
}

const missingSound = 'Mẫu này chưa có âm thanh gốc.'
function hasOriginal(t) {
  if (t.audio_url || (t.playback?.url === t.preview && /^https:\/\//.test(t.preview))) return true
  return (
    !!t.preview &&
    t.playback?.url === t.preview &&
    !t.playback.track &&
    /^\/previews\/(cc|tt|short)_[\da-f]+-[\da-f]{16}\.mp4$/.test(t.preview)
  )
}

function Preview({ t, open, suspended, audible, setAudible }) {
  const box = useRef(null)
  const [visible, setVisible] = useState(false)
  const [failed, setFailed] = useState(false)
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const video = useRef(null)
  const track = useRef(null)
  const [notice, setNotice] = useState('')
  const src = t.preview
  usePreviewRange(video, track, t, visible && !suspended && !failed && (src || t.audio_url), audible)
  const silent = !hasOriginal(t)
  useEffect(() => {
    const io = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting)
    })
    io.observe(box.current)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 2600)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    if (!visible || suspended) return
    const mute = () => setAudible((id) => (id === t.id ? null : id))
    const onChange = () => {
      if (document.hidden) {
        video.current?.pause()
        mute()
      } else if (!paused)
        video.current?.play().catch((error) => {
          if (error.name === 'NotAllowedError') setPaused(true)
        })
    }
    if (!document.hidden && !paused) onChange()
    document.addEventListener('visibilitychange', onChange)
    return () => {
      document.removeEventListener('visibilitychange', onChange)
    }
  }, [paused, visible, suspended])
  useEffect(() => {
    return () => setAudible((id) => (id === t.id ? null : id))
  }, [visible, suspended, t.id, setAudible])

  function toggleSound(e) {
    stayOnCard(e)
    if (audible) {
      setAudible(null)
      return
    }
    if (silent || failed || (!video.current && !t.audio_url)) {
      setAudible(null)
      setNotice(missingSound)
      return
    }
    flushSync(() => {
      setNotice('')
      setAudible(t.id)
    })
    const el = video.current
    restartPreview(el, track.current, t.music_start)?.catch((error) => {
      if (video.current !== el || (!track.current && el?.muted) || error.name === 'AbortError') return
      setAudible(null)
      setNotice('Chưa phát được âm thanh. Chạm để thử lại.')
      setPaused(true)
    })
  }
  const Sound = audible ? Volume2 : VolumeX
  const soundLabel = audible ? 'Tắt tiếng' : 'Bật tiếng'
  const Icon = t.unit === 'ảnh' ? Images : Film
  const Control = paused ? Play : Pause
  const christmas = t.topics.includes('christmas')
  return (
    <div className="cc-preview" ref={box}>
      {t.cover && <img src={t.cover} loading="lazy" alt="" />}
      {visible && src && !suspended && !failed && (
        <video
          key={src}
          ref={video}
          src={src}
          poster={t.cover}
          autoPlay={!paused && !document.hidden}
          muted={!!t.audio_url || !audible}
          loop={!!t.audio_url || (!t.music_start && t.music_end == null)}
          playsInline
          preload={paused ? 'none' : 'auto'}
          onError={() => {
            setAudible((id) => (id === t.id ? null : id))
            setFailed(true)
            setNotice(missingSound)
          }}
          onPlaying={() => setPaused(false)}
        />
      )}
      {audible && visible && !suspended && !failed && t.audio_url && (
        <audio
          ref={track}
          src={t.audio_url}
          preload="none"
          onError={() => {
            setAudible((id) => (id === t.id ? null : id))
            setNotice('Không tải được bài hát. Chạm để thử lại.')
          }}
        />
      )}
      <button
        type="button"
        className="cc-sound"
        onClick={toggleSound}
        aria-label={soundLabel + ' · ' + t.name}
        aria-pressed={audible}
        title={silent ? missingSound : soundLabel}
      >
        <span>
          <Sound size={18} />
        </span>
      </button>
      {notice && (
        <span role="status" className="cc-notice">
          {notice}
        </span>
      )}
      {src && !failed && (
        <button
          className="cc-expand"
          type="button"
          aria-label={'Xem toàn màn hình · ' + t.name}
          onClick={(e) => {
            stayOnCard(e)
            open(t)
          }}
        >
          <Maximize2 size={17} />
        </button>
      )}
      <span
        className={christmas ? 'cc-hot cc-noel' : 'cc-hot'}
        title={t.uses ? t.uses.toLocaleString('vi-VN') + ' lượt dùng trên CapCut' : t.badge}
      >
        {christmas ? <TreePine size={14} /> : <Flame size={14} fill="currentColor" />}
        {christmas ? 'Noel' : t.badge || 'Hot'}
        {!!t.uses && <span>{counts.format(t.uses).replace('.', ',')}</span>}
      </span>
      {!t.player && (
        <div className="meta">
          {failed || !src ? (
            <span>{duration(t.seconds)}</span>
          ) : (
            <button
              type="button"
              aria-label={(paused ? 'Phát thử ' : 'Tạm dừng ') + t.name}
              onClick={() => {
                if (paused)
                  restartPreview(
                    video.current,
                    track.current,
                    t.audio_url && !audible ? 0 : t.music_start
                  )?.catch(() => setPaused(true))
                else {
                  track.current?.pause()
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
      )}
    </div>
  )
}

function FullPreview({ t, player, track, close }) {
  const [failed, setFailed] = useState(false)
  const [muted, setMuted] = useState(false)
  const [audioError, setAudioError] = useState(false)
  usePreviewRange(player, track, t, !failed && t.preview, true)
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
            src={t.preview}
            muted={!!t.audio_url || !hasOriginal(t)}
            loop={!!t.audio_url}
            onError={() => setFailed(true)}
          />
        ) : (
          <p role="alert">Không phát được video. Bạn có thể mở liên kết gốc bên dưới.</p>
        )}
        {!failed && t.audio_url && (
          <audio
            ref={track}
            src={t.audio_url}
            muted={muted}
            preload="none"
            onError={() => setAudioError(true)}
          />
        )}
        <div className="cc-now">
          <Music2 size={17} />
          <div>
            <small>
              {audioError
                ? 'Không tải được bài hát.'
                : t.audio_url
                  ? t.song
                  : hasOriginal(t)
                    ? 'Âm thanh gốc của video'
                    : missingSound}
            </small>
            <strong>{t.name}</strong>
          </div>
          {t.audio_url && !failed && !audioError && (
            <button
              type="button"
              className="textbtn"
              aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}
              onClick={() => setMuted(!muted)}
            >
              {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
            </button>
          )}
        </div>
        <a
          className="cc-open"
          href={t.url}
          target={appTarget}
          rel="noopener noreferrer"
          onClick={() => player.current?.pause()}
        >
          {actionLabel(t)} <ArrowUpRight size={16} />
        </a>
      </div>
    </Modal>
  )
}

export function CapCards({ items, favorites, toggle, clips = [] }) {
  const [selected, setSelected] = useState(null)
  const [audibleId, setAudible] = useState(null)
  const cards = combineCards(items, clips)
  const player = useRef(null)
  const track = useRef(null)
  function open(t) {
    // Start in the click handler so mobile browsers allow audible playback.
    flushSync(() => {
      setAudible(null)
      setSelected(t)
    })
    restartPreview(player.current, track.current, t.music_start).catch(() => {
      /* Native controls remain available if playback is blocked. */
    })
  }
  function close() {
    track.current?.pause()
    player.current?.pause()
    setSelected(null)
  }
  if (!cards.length) return null
  return (
    <>
      <div className="grid cc-grid">
        {cards.map((t) => {
          if (t.player) {
            const preview = t.preview_url
            const clip = {
              ...t,
              name: '@' + t.author,
              platform: 'TikTok',
              topics: [],
              badge: 'TikTok',
              preview,
              playback: preview ? { url: preview } : undefined,
            }
            return (
              <TikTokCard key={t.url} clip={t}>
                {preview && (
                  <Preview
                    t={clip}
                    open={open}
                    suspended={Boolean(selected)}
                    audible={audibleId === t.id}
                    setAudible={setAudible}
                  />
                )}
              </TikTokCard>
            )
          }
          const liked = favorites.includes(t.id)
          const song = t.song
          return (
            <article key={t.id}>
              <Preview
                t={t}
                open={open}
                suspended={Boolean(selected)}
                audible={audibleId === t.id}
                setAudible={setAudible}
              />
              <button
                className={'heart ' + (liked ? 'liked' : '')}
                aria-pressed={liked}
                aria-label={(liked ? 'Bỏ lưu ' : 'Lưu ') + t.name}
                type="button"
                onClick={(e) => {
                  stayOnCard(e)
                  toggle(t.id)
                }}
              >
                <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
              </button>
              <h3 title={t.name}>
                <a href={t.url} target={appTarget} rel="noopener noreferrer">
                  {t.name}
                </a>
              </h3>
              <p className="cc-song" title={song + ' · Mẫu của ' + t.author}>
                <Music2 size={14} />
                <span>{song}</span>
              </p>
              <a
                className="cc-open"
                href={t.url}
                target={appTarget}
                rel="noopener noreferrer"
                title={'Mở ' + t.title + ' của ' + t.author + ' trên ' + (t.platform || 'CapCut')}
              >
                {actionLabel(t)} <ArrowUpRight size={16} />
              </a>
            </article>
          )
        })}
      </div>
      {selected && (
        <FullPreview
          t={items.find((t) => t.id === selected.id) || selected}
          close={close}
          player={player}
          track={track}
        />
      )}
    </>
  )
}
