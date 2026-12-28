import React, { useEffect, useRef, useState } from 'react'
import { Link2, LoaderCircle, MapPin, X, ArrowUpRight } from 'lucide-react'
import { appTarget, api } from './ui'
import { mapsUrl } from '../shared/travel'

export default function MapImport({ term, onSave, managed }) {
  const [expanded, toggle] = useState(false)
  const [link, setLink] = useState('')
  const [draft, setDraft] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef()
  const field = useRef()
  useEffect(() => () => pending.current?.abort(), [])
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    const controller = new AbortController()
    pending.current = controller
    try {
      const result = await api(draft ? '/places/save' : '/places/resolve-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft || { link }),
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (draft) {
        onSave(result)
        toggle(false)
        setLink('')
        setDraft(null)
      } else {
        setDraft({ ...result, name: result.name || term, alias: term })
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  const coords = draft && [draft.location.latitude, draft.location.longitude].join(', ')
  return (
    <section className="map-import">
      <button
        type="button"
        className="textbtn"
        aria-expanded={expanded}
        onClick={() => {
          toggle(!expanded)
          if (!expanded) requestAnimationFrame(() => field.current?.focus())
        }}
        disabled={busy}
      >
        <Link2 size={17} />
        Không tìm thấy? Dán link Google Maps tại đây
      </button>
      {expanded && (
        <form onSubmit={submit}>
          <label className="import-url">
            Liên kết Google Maps
            <input
              ref={field}
              type="url"
              required
              maxLength={4096}
              disabled={busy}
              placeholder="https://maps.app.goo.gl/…"
              value={link}
              onChange={(e) => {
                setLink(e.target.value)
                setDraft(null)
                setError('')
              }}
            />
          </label>
          {draft && (
            <>
              <div className="import-position">
                <a className="textbtn" href={mapsUrl(coords)} target={appTarget} rel="noreferrer">
                  <MapPin size={16} />
                  {coords}
                  <ArrowUpRight size={14} />
                </a>
                <small>
                  {draft.estimated
                    ? 'Đã tìm theo tên trong link. Kiểm tra ghim trước khi lưu.'
                    : draft.camera
                      ? 'Link chỉ có tâm bản đồ. Hãy kiểm tra lại ghim trước khi lưu.'
                      : 'Kiểm tra tên và địa chỉ của ghim trước khi lưu.'}
                </small>
              </div>
              <label>
                Tên địa điểm
                <input
                  required
                  value={draft.name}
                  maxLength={160}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <label>
                Địa chỉ
                <input
                  required
                  value={draft.address}
                  maxLength={350}
                  onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                />
              </label>
              <label>
                Từ khóa tìm lại
                <input
                  value={draft.alias}
                  maxLength={100}
                  onChange={(e) => setDraft({ ...draft, alias: e.target.value })}
                />
              </label>
              {managed && (
                <>
                  <label>
                    Loại địa điểm
                    <input
                      maxLength={64}
                      placeholder="cafe, nha_hang, cong_vien…"
                      value={draft.category || ''}
                      onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                    />
                  </label>
                  <label>
                    Link review TikTok (tùy chọn)
                    <input
                      type="url"
                      placeholder="https://www.tiktok.com/…"
                      value={draft.tiktok_url || ''}
                      onChange={(e) => setDraft({ ...draft, tiktok_url: e.target.value })}
                    />
                  </label>
                </>
              )}
              <small>
                {managed
                  ? 'Địa điểm được lưu cho bạn và gửi quản trị viên duyệt trước khi hiển thị chung. Chỉ gửi địa điểm công cộng.'
                  : 'Địa điểm được lưu trong Lovia cho phiên của bạn trên trình duyệt này.'}
              </small>
            </>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="import-actions">
            <button className="primary" disabled={busy}>
              {busy && <LoaderCircle size={16} className="spin" />}
              {draft ? 'Lưu và chọn địa điểm' : 'Đọc liên kết'}
            </button>
            <button className="textbtn" type="button" disabled={busy} onClick={() => toggle(false)}>
              <X size={15} />
              Đóng
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
