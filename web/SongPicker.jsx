import React, { useEffect, useRef, useState } from 'react'
import { Download, Pause, Play, Search } from 'lucide-react'
import { normalize } from '../shared/search'
import { api, Modal } from './ui'
import { songs, clipUrl, clipName } from '../shared/music'

const searchText = (song) => normalize([song.id, song.title, song.artist].join(' '))

function clipStatus(song, library, busy, error) {
  if (!library) return error ? 'Chưa có dữ liệu' : 'Đang tải…'
  if (!song.ready) return 'Chưa có bản thu'
  if (busy === song.id) return 'Đang đọc…'
  return song.seconds ? Math.round(song.seconds) + ' giây' : 'Đoạn nổi bật'
}

export default function SongPicker({ close, choose, initial }) {
  const [library, setLibrary] = useState(null)
  const [playing, setPlaying] = useState(null)
  const [query, setQuery] = useState(initial?.title || '')
  const player = useRef(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const audio = player.current
    api('/music', { signal: controller.signal })
      .then(setLibrary)
      .catch(() => {
        if (!controller.signal.aborted) setError('Chưa tải được kho nhạc. Hãy mở lại sau.')
      })
    return () => {
      controller.abort()
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
  }, [])
  const term = normalize(query)
  const filtered = (library || songs).filter((s) => searchText(s).includes(term))

  function toggle(song) {
    const audio = player.current
    const url = clipUrl(song.id)
    setError('')
    if (audio.getAttribute('src') !== url) {
      audio.pause()
      audio.src = url
    } else if (!audio.paused) {
      audio.pause()
      return
    } else if (audio.ended) audio.currentTime = 0
    // Keep play() in the tap handler so mobile browsers recognize the gesture.
    audio.play().catch((err) => {
      if (err.name === 'AbortError' || audio.getAttribute('src') !== url) return
      setPlaying(null)
      setError('Chưa phát được bài này. Vui lòng thử lại.')
    })
    setPlaying(song.id)
  }

  async function useTrack(song) {
    player.current.pause()
    setError('')
    setBusy(song.id)
    try {
      const response = await fetch(clipUrl(song.id))
      if (!response.ok) throw new Error('Chưa tải được đoạn nhạc. Thử lại sau.')
      await choose(await response.blob(), song)
      close()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <Modal
      title="Bài hát thịnh hành"
      close={() => {
        if (!busy) close()
      }}
    >
      <p className="song-notice">
        Nghe thử hoặc tải đoạn MP3 dài tối đa 50 giây. Chạm tên bài để dùng cho video.
      </p>
      <audio
        ref={player}
        preload="none"
        onPause={(e) => {
          if (e.currentTarget.paused) setPlaying(null)
        }}
        onEnded={() => setPlaying(null)}
        onError={(e) => {
          if (!e.currentTarget.hasAttribute('src')) return
          setPlaying(null)
          setError('Chưa phát được bài này. Vui lòng thử lại.')
        }}
      />
      <label className="song-query">
        <Search size={17} />
        <input
          type="search"
          aria-label="Tìm bài hát"
          value={query}
          placeholder="Tên bài hát hoặc nghệ sĩ..."
          onChange={(e) => {
            const value = e.target.value
            const current = library?.find((s) => s.id === playing)
            if (current && !searchText(current).includes(normalize(value))) player.current.pause()
            setQuery(value)
          }}
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="song-list" aria-busy={!library && !error}>
        {filtered.map((s) => {
          const active = playing === s.id
          const action = active ? 'Tạm dừng ' : 'Phát '
          const Icon = active ? Pause : Play
          return (
            <div className={'song-row' + (active ? ' playing' : '')} key={s.id}>
              <span>{s.id}</span>
              <button
                type="button"
                className="song-title"
                disabled={!s.ready || !!busy}
                aria-label={'Dùng bài ' + s.title}
                onClick={() => useTrack(s)}
              >
                <strong>{s.title}</strong>
                {s.artist && <small>{s.artist}</small>}
                <small>{clipStatus(s, library, busy, error)}</small>
              </button>
              <div className="song-actions">
                <button
                  type="button"
                  className="audition-btn"
                  aria-label={action + s.title}
                  title={active ? 'Tạm dừng' : 'Phát'}
                  disabled={!s.ready || !!busy}
                  onClick={() => toggle(s)}
                >
                  <Icon size={17} fill="currentColor" />
                </button>
                {s.ready ? (
                  <a
                    href={clipUrl(s.id, true)}
                    download={clipName(s)}
                    aria-label={'Tải về ' + s.title}
                    title="Tải MP3"
                  >
                    <Download size={18} />
                  </a>
                ) : (
                  <button type="button" disabled aria-label={'Tải về ' + s.title}>
                    <Download size={18} />
                  </button>
                )}
              </div>
            </div>
          )
        })}
        {!filtered.length && <p>Chưa tìm thấy bài phù hợp.</p>}
      </div>
    </Modal>
  )
}
