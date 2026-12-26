import React, { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react'
import {
  ImagePlus,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  X,
  FileMusic,
  Download,
  Plus,
  LoaderCircle,
} from 'lucide-react'
import { api, CapLink, duration, Modal } from './ui'
import { sizes, transitions, motions, tones, fonts, maxPhotos, maxBytes, overlap } from '../shared/options'

import { builtIns, songs, maxMusicSeconds } from '../shared/music'
import { decodeMusic, peakWindow, extract } from './audio'
import FilmScreen from './FilmScreen'
import { filmFor } from '../shared/films'
import { captionStyle } from '../shared/compositor'
import SongPicker from './SongPicker'

function Select({ label, options, value, change }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => change(e.target.value)}>
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  )
}

// The same transparent text layer is previewed and sent to FFmpeg.
async function paint(canvas, caption, font, film) {
  const { width: w, height: h } = canvas
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, w, h)
  if (!caption.trim()) return
  const weight = font === 'serif' ? 500 : 600
  const fontSize = Math.round(
    Math.min(w, h) * (film ? (font === 'hand' ? 0.065 : 0.046) : font === 'modern' ? 0.068 : 0.13)
  )
  const family = weight + ' ' + fontSize + 'px "' + fonts[font] + '"'
  await document.fonts.load(family, caption)
  ctx.clearRect(0, 0, w, h)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillStyle = film?.layout === 'rose' ? '#ffc7df' : '#fff'
  ctx.font = family
  const fit = Math.min(1, (w * (film?.layout === 'rose' ? 0.47 : 0.88)) / ctx.measureText(caption).width)
  ctx.font = weight + ' ' + Math.floor(fontSize * fit) + 'px "' + fonts[font] + '"'
  ctx.shadowColor = 'rgba(0,0,0,.5)'
  ctx.shadowBlur = 12
  ctx.shadowOffsetY = 3
  ctx.fillText(
    caption,
    w / 2,
    h * (film ? (['split', 'rose'].includes(film.layout) ? 0.5 : 0.63) : 0.72),
    w * 0.9
  )
}

function Preview({
  photos,
  options,
  canvas,
  soundUrl,
  segment,
  hasPhotos,
  choose,
  time,
  seek,
  playing,
  setPlaying,
}) {
  const { ratio, seconds, transition, tone, motion, caption, font } = options
  const [width, height] = sizes[ratio]
  const film = filmFor(options.film)
  const total = film?.duration ?? photos.length * seconds
  const displayTime = film && !playing && time === 0 ? film.poster : time
  const lettering = film ? captionStyle(film, displayTime) : null
  const audio = useRef()
  const timeRef = useRef(0)
  const musicTime = (seconds) =>
    segment ? segment.start + seconds : seconds % (audio.current.duration || total)
  timeRef.current = time
  useLayoutEffect(() => {
    void paint(canvas.current, caption, font, film)
  }, [caption, font, width, height, canvas, film])
  useEffect(() => {
    if (!playing || !total) return
    const start = performance.now() - timeRef.current * 1000
    let frame
    function tick(now) {
      seek(Math.max(0, (now - start) / 1000) % total)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, total, seek])
  useEffect(() => {
    const track = audio.current
    if (!playing || !soundUrl) {
      track.pause()
      return
    }
    function play() {
      track.currentTime = musicTime(timeRef.current)
      if (timeRef.current >= (segment?.length ?? maxMusicSeconds)) return
      track.play().catch(() => {})
    }
    track.addEventListener('loadedmetadata', play)
    if (track.readyState > 0) play()
    return () => {
      track.removeEventListener('loadedmetadata', play)
      track.pause()
    }
  }, [playing, soundUrl, total, segment])
  const prior = useRef(0)
  useEffect(() => {
    const track = audio.current
    if (playing && soundUrl && track.readyState > 0) {
      if (film) track.volume = Math.min(1, Math.max(0, (total - time) / 0.65))
      if (time >= (segment?.length ?? maxMusicSeconds)) track.pause()
      else if (time < prior.current || Math.abs(track.currentTime - musicTime(time)) > 0.35) {
        track.currentTime = musicTime(time)
        if (track.paused) track.play().catch(() => {})
      }
    }
    prior.current = time
  }, [time, playing, soundUrl, segment, total, film])
  const index = Math.min(photos.length - 1, Math.floor(time / seconds))
  const mix = transition === 'cut' ? 1 : Math.min(1, (time - index * seconds) / overlap)
  function image(i) {
    const zoom = Math.min(
      1,
      Math.max(
        0,
        (time - i * seconds) / (seconds + (i < photos.length - 1 && transition !== 'cut' ? overlap : 0))
      )
    )
    const frame = Math.max(0, time - i * seconds) * 30
    const hit = ((1 + Math.cos((2 * Math.PI * frame) / 15)) * 0.5) ** 2
    const shake =
      motion === 'shake'
        ? 'translate(' +
          -0.6 * Math.sin((Math.PI * frame) / 15) * hit +
          '%,' +
          -0.4 * Math.cos((Math.PI * frame) / 15) * hit +
          '%) '
        : ''
    const scale = {
      shake: 1.035 + 0.04 * hit,
      bounce: 1.02 + 0.032 * Math.cos((Math.PI * frame) / 15) ** 2,
      still: 1,
      in: 1 + zoom * 0.1,
      out: 1.1 - zoom * 0.1,
    }[motion]
    const style = {}
    if (index > 0 && mix < 1) {
      if (transition === 'fade' && i === index) style.opacity = mix
      if (transition === 'wipeleft' && i === index) style.clipPath = 'inset(0 0 0 ' + 100 * (1 - mix) + '%)'
      if (transition === 'slideleft')
        style.transform = 'translateX(' + 100 * (i === index ? 1 - mix : -mix) + '%)'
    }
    return (
      <div className={'frame ' + tone} key={photos[i].url} style={style}>
        {motion === 'fit' ? (
          <>
            <img
              src={photos[i].url}
              style={{ filter: 'blur(9px) brightness(.72)', transform: 'scale(1.12)' }}
              alt=""
            />
            <img
              src={photos[i].url}
              style={{ position: 'absolute', inset: 0, objectFit: 'contain' }}
              alt=""
            />
          </>
        ) : (
          <img src={photos[i].url} style={{ transform: shake + 'scale(' + scale + ')' }} alt="" />
        )}
      </div>
    )
  }
  return (
    <div className="preview">
      <div className="stage">
        <div
          className={'screen ' + (width >= height ? 'landscape' : '')}
          style={{ aspectRatio: width / height }}
        >
          {film ? (
            <FilmScreen photos={photos} film={film} time={displayTime} />
          ) : total > 0 ? (
            <>
              {index > 0 && mix < 1 && image(index - 1)}
              {image(index)}
            </>
          ) : (
            <button onClick={choose} className="blank">
              <ImagePlus />
              Chọn ảnh
            </button>
          )}
          <canvas
            ref={canvas}
            width={width}
            height={height}
            style={
              lettering
                ? { opacity: lettering.opacity, transform: 'scale(' + lettering.scale + ')' }
                : undefined
            }
          />
        </div>
      </div>
      <audio loop={!segment} ref={audio} src={soundUrl || undefined} />
      {total > 0 && (
        <>
          <div className="player">
            <button aria-label={playing ? 'Tạm dừng' : 'Phát thử'} onClick={() => setPlaying(!playing)}>
              {playing ? <Pause size={19} /> : <Play size={19} fill="currentColor" />}
            </button>
            {duration(time)}
            <input
              type="range"
              aria-label="Tua video"
              min={0}
              max={total - 0.01}
              step="0.01"
              value={time}
              onChange={(e) => {
                setPlaying(false)
                seek(+e.target.value)
              }}
            />
            {duration(total)}
          </div>
          <small>
            {hasPhotos
              ? film
                ? film.layout === 'split'
                  ? 'Xem trước · Khung hình chia đôi'
                  : 'Xem trước · Ảnh ngang có nền mờ'
                : motion === 'fit'
                  ? 'Xem trước · Giữ trọn ảnh'
                  : 'Xem trước · Ảnh được cắt giữa khung hình'
              : 'Xem thử với ảnh minh họa'}
          </small>
        </>
      )}
    </div>
  )
}

export default function Editor({ template: t, close, finished }) {
  const film = filmFor(t.id)
  const limit = film?.slots.length ?? maxPhotos
  const [options, set] = useState({
    ...(film ? { film: t.id } : {}),
    title: t.name || 'Video của mình',
    ratio: '9:16',
    transition: t.transition || 'fade',
    seconds: t.seconds || 3,
    caption: t.caption || '',
    font: t.font || 'script',
    tone: t.tone || 'natural',
    motion: t.motion || 'in',
    music: t.track ? 'custom' : t.music || 'piano',
  })
  const [photos, setPhotos] = useState([])
  const urls = useRef(new Set())
  const [music, setMusic] = useState(() => (t.track ? { ...t.track, ...local(t.track.file) } : undefined))
  const [picker, showPicker] = useState(!!t.songId)
  const [manual, setManual] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [time, seek] = useState(0)
  const upload = useRef(),
    canvas = useRef(),
    sound = useRef()
  const length = film?.duration ?? photos.length * options.seconds
  const segment = useMemo(
    () => (music && options.music === 'custom' ? peakWindow(music.audio, length, manual) : null),
    [music, length, manual, options.music]
  )
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), [])
  function local(file) {
    const url = URL.createObjectURL(file)
    urls.current.add(url)
    return { url, file }
  }
  function free(item) {
    if (item) {
      urls.current.delete(item.url)
      URL.revokeObjectURL(item.url)
    }
  }
  function reset() {
    seek(0)
    setPlaying(false)
  }
  function update(key, value) {
    if (key === 'music') reset()
    if (key === 'seconds') {
      reset()
      value = Number(value)
    }
    set((prev) => ({ ...prev, [key]: value }))
  }
  function add(list) {
    setError('')
    if (list.length + photos.length > limit) return setError('Mẫu này dùng tối đa ' + limit + ' ảnh.')
    if (list.some((f) => !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > maxBytes))
      return setError('Chọn ảnh JPG, PNG hoặc WebP tối đa 12 MB mỗi ảnh.')
    reset()
    setPhotos([...photos, ...list.map(local)])
  }
  function move(i, to) {
    reset()
    const next = [...photos]
    const [p] = next.splice(i, 1)
    if (to == null) free(p)
    else next.splice(to, 0, p)
    setPhotos(next)
  }
  async function custom(file, song) {
    if (!file) return
    if (file.name && !/[.](mp3|wav)$/i.test(file.name)) throw new Error('Chọn bản thu MP3 hoặc WAV.')
    const audio = await decodeMusic(file)
    setError('')
    free(music)
    setMusic({ ...local(file), audio, name: song?.title || file.name })
    setManual(null)
    update('music', 'custom')
  }
  async function submit() {
    if (!photos.length) return upload.current.click()
    if (!options.title.trim()) return setError('Vui lòng đặt tên video.')
    reset()
    setBusy(true)
    setError('')
    try {
      const data = new FormData()
      for (const [key, value] of Object.entries(options))
        if (!['caption', 'font'].includes(key)) data.append(key, value)
      for (const p of photos) data.append('photos', p.file)
      if (segment) data.append('audio', extract(music.audio, segment), 'highlight.wav')
      if (options.caption.trim()) {
        await paint(canvas.current, options.caption, options.font, film)
        const overlay = await new Promise((resolve) => canvas.current.toBlob(resolve))
        data.append('overlay', overlay, 'title.png')
      }
      finished(await api('/videos', { method: 'POST', body: data }))
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  const choose = () => upload.current.click()
  const soundUrl =
    options.music === 'reference'
      ? t.reference
      : Object.hasOwn(builtIns, options.music)
        ? '/' + options.music + '.mp3'
        : options.music === 'custom'
          ? music?.url
          : null
  const select = (key, label, values) => (
    <Select label={label} options={values} value={options[key]} change={(v) => update(key, v)} />
  )
  return (
    <>
      <Modal
        wide
        title={t.name || 'Tạo video mới'}
        close={() => {
          if (!busy) close()
        }}
      >
        <div className="editor">
          <Preview
            {...{ options, canvas, soundUrl, segment, choose, time, seek, playing, setPlaying }}
            photos={photos}
            hasPhotos={!!photos.length}
          />
          <fieldset disabled={busy}>
            <input
              hidden
              type="file"
              multiple
              ref={upload}
              accept="image/png,image/jpeg,image/webp"
              aria-label="Chọn ảnh cho video"
              onChange={(e) => {
                add([...e.target.files])
                e.target.value = ''
              }}
            />
            <div className="line">
              <h3>
                Ảnh của bạn ({photos.length}/{limit})
              </h3>
              <button className="soft" onClick={choose}>
                <Plus size={17} />
                Thêm ảnh
              </button>
            </div>
            {film && (
              <div className="film-note">
                <strong>
                  Mẫu {film.source} · {duration(film.duration)} · 9:16
                </strong>
                <span>
                  {photos.length && photos.length < limit
                    ? 'Ảnh sẽ lặp lại cho đủ ' + limit + ' vị trí. '
                    : ''}
                  Giữ nhịp cắt, màu và hiệu ứng khi thay ảnh hoặc đổi nhạc.
                </span>
              </div>
            )}
            {!photos.length ? (
              <button
                className="drop"
                onClick={choose}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  add([...e.dataTransfer.files])
                }}
              >
                <ImagePlus />
                Chọn hoặc kéo ảnh vào đây
                <small>
                  JPG, PNG, WebP · Tối đa 12 MB/ảnh{t.count ? ' · Gợi ý ' + t.count + ' ảnh' : ''}
                </small>
              </button>
            ) : (
              <div className="strip">
                {photos.map((p, i) => (
                  <div key={p.url}>
                    <button
                      onClick={() => {
                        setPlaying(false)
                        seek(film?.slots[i] ?? i * options.seconds + 0.55)
                      }}
                    >
                      <img src={p.url} alt={'Xem ảnh ' + (i + 1)} />
                    </button>
                    <button className="discard" onClick={() => move(i)} aria-label={'Xóa ảnh ' + (i + 1)}>
                      <X size={13} />
                    </button>
                    <div>
                      <button disabled={i === 0} onClick={() => move(i, i - 1)} aria-label="Dịch trái">
                        <ChevronLeft size={16} />
                      </button>
                      {i + 1}
                      <button
                        disabled={i === photos.length - 1}
                        onClick={() => move(i, i + 1)}
                        aria-label="Dịch phải"
                      >
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <label>
              Tên video
              <input
                value={options.title}
                maxLength={80}
                onChange={(e) => update('title', e.target.value)}
              />
            </label>
            <div className="fields">
              <label>
                Chữ trên video
                <input
                  value={options.caption}
                  maxLength={55}
                  placeholder="Để trống nếu bỏ chữ"
                  onChange={(e) => update('caption', e.target.value)}
                />
              </label>
              {select('font', 'Kiểu chữ', fonts)}
              {!film && (
                <>
                  {select('ratio', 'Tỉ lệ', {
                    '9:16': '9:16 · Dọc',
                    '16:9': '16:9 · Ngang',
                    '1:1': '1:1 · Vuông',
                  })}
                  {select(
                    'seconds',
                    'Thời gian mỗi ảnh',
                    Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [n, n + ' giây']))
                  )}
                  {select('transition', 'Chuyển cảnh', transitions)}
                  {select('motion', 'Cách hiển thị ảnh', motions)}
                  {select('tone', 'Màu sắc', tones)}
                </>
              )}
              <label>
                Nhạc nền
                <select
                  value={options.music}
                  onChange={(e) =>
                    e.target.value === 'library' ? showPicker(true) : update('music', e.target.value)
                  }
                >
                  {t.reference && <option value="reference">Nhạc gốc của mẫu</option>}
                  <option value="silent">Không nhạc</option>
                  {Object.entries(builtIns).map(([id, name]) => (
                    <option value={id} key={id}>
                      {name}
                    </option>
                  ))}
                  {music && <option value="custom">{music.name}</option>}
                  <option value="library">Bài hát thịnh hành…</option>
                </select>
              </label>
            </div>
            <div className="line">
              <input
                hidden
                type="file"
                ref={sound}
                accept=".mp3,.wav"
                onChange={(e) => {
                  custom(e.target.files[0]).catch((e) => setError(e.message))
                  e.target.value = ''
                }}
              />
              <button
                className="textbtn music-choice"
                onClick={() => {
                  reset()
                  showPicker(true)
                }}
              >
                <FileMusic size={16} />
                Bài hát thịnh hành
              </button>
              <button className="textbtn" onClick={() => sound.current.click()}>
                <FileMusic size={16} />
                Tệp riêng
              </button>
              {t.id && !film && <CapLink template={t} />}
            </div>
            {segment && (
              <div className="music-window">
                <div className="line">
                  <strong>
                    {manual == null ? 'Đoạn gợi ý' : 'Đoạn đã chọn'} · {duration(segment.start)} –{' '}
                    {duration(segment.start + segment.length)}
                  </strong>
                  {manual != null && (
                    <button
                      className="textbtn"
                      onClick={() => {
                        reset()
                        setManual(null)
                      }}
                    >
                      Tự chọn lại
                    </button>
                  )}
                </div>
                {segment.last > 0 && (
                  <input
                    type="range"
                    aria-label="Điểm bắt đầu nhạc"
                    value={segment.start}
                    max={segment.last}
                    step=".1"
                    min="0"
                    onChange={(e) => {
                      reset()
                      setManual(+e.target.value)
                    }}
                  />
                )}
              </div>
            )}
            {length > (segment?.length ?? maxMusicSeconds) && options.music !== 'silent' && (
              <small>Phần sau {duration(segment?.length ?? maxMusicSeconds)} không có nhạc.</small>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button className="primary submit" onClick={submit}>
              {busy ? (
                <>
                  <LoaderCircle className="spin" />
                  Đang gửi…
                </>
              ) : photos.length ? (
                <>
                  <Download size={18} />
                  Xuất MP4 · {duration(length)}
                </>
              ) : (
                <>
                  <ImagePlus size={18} />
                  Chọn ảnh để tạo video
                </>
              )}
            </button>
            <small>Không chèn logo · Video lưu trong thư viện 24 giờ</small>
          </fieldset>
        </div>
      </Modal>
      {picker && (
        <SongPicker
          close={() => showPicker(false)}
          choose={custom}
          initial={songs.find((s) => s.id === t.songId)}
        />
      )}
    </>
  )
}
