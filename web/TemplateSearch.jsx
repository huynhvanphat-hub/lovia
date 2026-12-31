import React, { useEffect, useState } from 'react'
import { ArrowUpRight, Link2, LoaderCircle, Music2, Search, Check, GalleryVerticalEnd } from 'lucide-react'
import { appTarget, api, CapIcon, Modal } from './ui'
import { tiktokUrl } from '../shared/tiktok'
import { normalize } from '../shared/search'
import './template-search.css'

export function SaveLink({ query, close, saved }) {
  const [label, setLabel] = useState(query)
  const [url, setUrl] = useState('')
  const [media, setMedia] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await api('/template-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: label, url, media_url: media.trim() || null }),
      })
      saved(label.trim(), result.created)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }
  return (
    <Modal title="Lưu link mẫu" close={close}>
      <form className="share-template" onSubmit={submit}>
        <label>
          Link CapCut hoặc TikTok
          <input
            type="url"
            name="url"
            autoFocus
            required
            maxLength={2048}
            placeholder="https://www.capcut.com/t/…"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        <label>
          Từ khóa để tìm lại
          <input
            required
            maxLength={100}
            placeholder="Ví dụ: Cặp đôi đi Đà Lạt"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
        <label>
          Link bài hát hoặc video (.mp4 / .m4a)
          <input
            name="media_url"
            type="url"
            maxLength={2048}
            placeholder="Tùy chọn · https://…/video.mp4"
            value={media}
            onChange={(e) => setMedia(e.target.value)}
          />
        </label>
        <small>
          Mọi người có thể xem link và từ khóa ngay trong Góc đóng góp. Chỉ chia sẻ link công khai. Mẫu cần
          được duyệt trước khi lên trang chủ.
        </small>
        {error && <div role="alert">{error}</div>}
        <button className="primary" disabled={busy || !label.trim() || !url.trim()}>
          {busy ? <LoaderCircle className="spin" size={16} /> : <Link2 size={16} />}Lưu vào Góc đóng góp
        </button>
      </form>
    </Modal>
  )
}

export function Community() {
  const [items, setItems] = useState(null)
  const [adding, setAdding] = useState(false)
  const [filter, setFilter] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const refresh = () => setVersion((n) => n + 1)
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    api('/template-links', { signal: controller.signal, cache: 'no-store' })
      .then((rows) => {
        if (!controller.signal.aborted) setItems(rows)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    const focus = () => {
      if (!document.hidden) refresh()
    }
    window.addEventListener('focus', focus)
    return () => {
      controller.abort()
      window.removeEventListener('focus', focus)
    }
  }, [version])
  const term = normalize(filter.trim())
  const visible = items?.filter((t) => normalize(t.label + ' ' + t.source).includes(term))
  return (
    <section className="contributions">
      <div className="line">
        <h1>Góc đóng góp</h1>
        <button className="primary" onClick={() => setAdding(true)}>
          <Link2 size={17} />
          Lưu link mẫu
        </button>
      </div>
      <p className="contribution-note">
        Cùng chia sẻ mẫu CapCut và TikTok hay. Mẫu được Admin duyệt sẽ xuất hiện trên trang chủ.
      </p>
      <label className="community-filter">
        <Search size={18} />
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Tìm từ khóa, CapCut hoặc TikTok"
          aria-label="Tìm trong Góc đóng góp"
        />
      </label>
      {notice && (
        <p role="status" className="link-saved">
          <Check size={16} />
          {notice}
        </p>
      )}
      <h2 className="contribution-heading">
        <GalleryVerticalEnd size={19} aria-hidden="true" />
        {term ? 'Kết quả tìm kiếm' : 'Mẫu cộng đồng vừa chia sẻ'}
      </h2>
      {error ? (
        <p role="alert">
          {error}{' '}
          <button className="soft" onClick={refresh}>
            Thử lại
          </button>
        </p>
      ) : !items ? (
        <p role="status">Đang tải danh sách đóng góp…</p>
      ) : !visible.length ? (
        <p>{term ? 'Không tìm thấy link phù hợp.' : 'Chưa có link nào. Hãy chia sẻ mẫu đầu tiên.'}</p>
      ) : (
        <ul className="community-links">
          {visible.map((t) => (
            <li key={t.url + ' ' + t.label}>
              <span className="community-cover" aria-hidden="true">
                {t.thumbnail_url && (
                  <img
                    key={t.thumbnail_url}
                    src={t.thumbnail_url}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    onError={(event) => {
                      event.currentTarget.hidden = true
                    }}
                  />
                )}
              </span>
              <strong>{t.label}</strong>
              <div>
                <a href={t.url} target={appTarget} rel="noopener noreferrer nofollow ugc">
                  {t.source === 'CapCut' ? <CapIcon /> : <Music2 size={16} />} {t.source}
                  <ArrowUpRight size={15} />
                </a>
                {t.media_url && (
                  <a href={t.media_url} target={appTarget} rel="noopener noreferrer nofollow ugc">
                    {/\.mp4(?:$|[?#])/i.test(t.media_url) ? 'MP4' : 'M4A'} <ArrowUpRight size={15} />
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <SaveLink
          query={filter}
          close={() => setAdding(false)}
          saved={(label, created) => {
            setAdding(false)
            setFilter('')
            setNotice(
              created ? 'Đã lưu “' + label + '” vào Góc đóng góp.' : 'Link đã được lưu với từ khóa này.'
            )
            refresh()
          }}
        />
      )}
    </section>
  )
}

export function TemplateResults({ query, renderCards, add, notice }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      api('/template-search?' + new URLSearchParams({ q: query }), { signal: controller.signal })
        .then((result) => {
          if (!controller.signal.aborted) setData(result)
        })
        .catch((err) => {
          if (!controller.signal.aborted) setError(err.message)
        })
    }, 180)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, retry])
  if (error)
    return (
      <div className="empty" role="alert">
        {error}
        <button
          className="soft"
          onClick={() => {
            setError('')
            setRetry((n) => n + 1)
          }}
        >
          Thử lại
        </button>
      </div>
    )
  if (!data)
    return (
      <div className="lookup-pending" role="status">
        <LoaderCircle size={18} className="spin" /> Đang tìm trong Lovia…
      </div>
    )
  const { capcut, clips, shared } = data
  if (!capcut.length && !clips.length && !shared.length) {
    const tt = /\bcapcut\b/i.test(query) ? query : query + ' template CapCut'
    return (
      <div className="search-away">
        <Search size={24} />
        <h3>Chưa có mẫu “{query}” trong Lovia</h3>
        <div className="away-buttons">
          <a
            href={'/api/capcut-search?' + new URLSearchParams({ q: query })}
            target={appTarget}
            rel="noopener noreferrer"
          >
            <CapIcon />
            <span>Tìm mẫu {query} trên CapCut</span>
            <ArrowUpRight size={16} />
          </a>
          <a href={tiktokUrl(tt)} target={appTarget} rel="noopener noreferrer">
            <Music2 size={17} />
            <span>Tìm mẫu {query} trên TikTok</span>
            <ArrowUpRight size={16} />
          </a>
        </div>
        <small>Nếu CapCut chưa có trang cho từ khóa này, Google sẽ tìm riêng trên capcut.com.</small>
        <button onClick={add}>
          <Link2 size={17} />
          Đã tìm thấy mẫu? Dán link để lưu
        </button>
      </div>
    )
  }
  return (
    <div className="template-hits">
      {notice && (
        <div className="link-saved" role="status">
          <Check size={17} />
          {notice}
          <a href="#community">
            Xem Góc đóng góp <ArrowUpRight size={15} />
          </a>
        </div>
      )}
      {shared.length > 0 && (
        <section>
          <h3>Link cộng đồng · {shared.length}</h3>
          <div className="shared-tiles">
            {shared.map((link) => (
              <a key={link.url} target={appTarget} rel="noopener noreferrer nofollow ugc" href={link.url}>
                {link.source === 'CapCut' ? <CapIcon /> : <Music2 size={20} />}
                <span>
                  <strong>{link.label}</strong>
                  <small>{link.source === 'TikTok' ? 'Xem trên TikTok' : 'Dùng mẫu trên CapCut'}</small>
                </span>
                <ArrowUpRight size={18} />
              </a>
            ))}
          </div>
        </section>
      )}
      {renderCards(capcut, clips)}
    </div>
  )
}
