import React, { useEffect, useState } from 'react'
import { ArrowUpRight, Link2, LoaderCircle, Music2, Search, Check } from 'lucide-react'
import { appTarget, api, CapIcon, Modal } from './ui'
import { tiktokUrl } from '../shared/tiktok'
import './template-search.css'

export function SaveLink({ query, close, saved }) {
  const [label, setLabel] = useState(query)
  const [url, setUrl] = useState('')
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
        body: JSON.stringify({ query: label, url }),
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
        <small>
          Mọi người dùng chung máy chủ Lovia đều có thể tìm thấy link và từ khóa này. Chỉ chia sẻ mẫu công
          khai.
        </small>
        {error && <div role="alert">{error}</div>}
        <button className="primary" disabled={busy || !label.trim() || !url.trim()}>
          {busy ? <LoaderCircle className="spin" size={16} /> : <Link2 size={16} />}Lưu vào kho chung
        </button>
      </form>
    </Modal>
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
