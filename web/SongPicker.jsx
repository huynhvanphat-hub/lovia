import React, { useEffect, useState, useRef } from 'react'
import { ArrowUpRight, FileMusic, Search, Music2, Play, X } from 'lucide-react'
import { normalize } from '../shared/search'
import { api, Modal } from './ui'
import { songs } from '../shared/music'
import { tiktokUrl } from './TikTok'

export default function SongPicker({ close, choose, initial }) {
  const [library, setLibrary] = useState(songs)
  const [listening, listen] = useState(null)
  const [query, setQuery] = useState(initial?.title || '')
  const input = useRef()
  const choice = useRef()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  useEffect(() => {
    api('/music')
      .then(setLibrary)
      .catch(() => setError('Chưa tải được kho nhạc. Bạn vẫn có thể chọn bản thu trên máy.'))
  }, [])
  const filtered = library.filter((s) =>
    normalize(s.id + ' ' + s.title + ' ' + s.artist).includes(normalize(query))
  )
  async function useTrack(song, file) {
    listen(null)
    setError('')
    setBusy(song.id)
    try {
      if (!file) {
        const response = await fetch('/api/music/' + song.id)
        if (!response.ok) throw new Error('Chưa tải được đoạn nhạc. Thử lại sau.')
        file = await response.blob()
      }
      await choose(file, song)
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
        Nghe thử đoạn nổi bật rồi chọn nhạc cho video. Mỗi đoạn dài tối đa 50 giây.
      </p>
      {listening && (
        <div className="audition">
          <div className="line">
            <strong>{listening.title}</strong>
            <button aria-label="Dừng nghe" onClick={() => listen(null)}>
              <X size={16} />
            </button>
          </div>
          <audio
            autoPlay
            controls
            src={'/api/music/' + listening.id}
            controlsList="nodownload"
            onError={() => setError('Chưa phát được đoạn nhạc. Vui lòng thử lại sau.')}
          />
        </div>
      )}
      <label className="song-query">
        <Search size={17} />
        <input
          type="search"
          aria-label="Tìm bài hát"
          value={query}
          placeholder="Tên bài hát hoặc nghệ sĩ..."
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <input
        ref={input}
        hidden
        type="file"
        accept=".mp3,.wav"
        aria-label="Bản thu cho bài hát"
        onChange={(e) => {
          const file = e.target.files[0]
          if (file) void useTrack(choice.current, file)
          e.target.value = ''
        }}
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="song-list">
        {filtered.map((s) => (
          <div className="song-row" key={s.id}>
            {s.ready ? (
              <button
                className={'audition-btn ' + (listening === s ? 'on' : '')}
                aria-label={'Nghe ' + s.title}
                onClick={() => {
                  listen(listening === s ? null : s)
                  setError('')
                }}
              >
                <Play size={15} fill="currentColor" />
              </button>
            ) : (
              <span>{s.id}</span>
            )}
            <div>
              <strong>{s.title}</strong>
              {s.artist && <small>{s.artist}</small>}
              {s.seconds && <small>{s.seconds.toFixed(1)} giây</small>}
              {!s.ready && (
                <a target="_blank" rel="noreferrer" href={tiktokUrl([s.title, s.artist].join(' ').trim())}>
                  Tìm trên TikTok <ArrowUpRight size={12} />
                </a>
              )}
            </div>
            <button
              className="soft"
              disabled={!!busy}
              aria-label={(s.ready ? 'Dùng bài ' : 'Thêm bản thu ') + s.title}
              onClick={() => {
                if (s.ready) void useTrack(s)
                else {
                  choice.current = s
                  input.current.click()
                }
              }}
            >
              {busy === s.id ? (
                'Đang đọc…'
              ) : s.ready ? (
                <>
                  <Music2 size={14} />
                  Dùng bài
                </>
              ) : (
                <>
                  <FileMusic size={14} />
                  Thêm tệp
                </>
              )}
            </button>
          </div>
        ))}
        {!filtered.length && <p>Chưa tìm thấy bài phù hợp.</p>}
      </div>
    </Modal>
  )
}
