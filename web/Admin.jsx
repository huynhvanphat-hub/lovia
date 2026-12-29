import React, { useState, useEffect } from 'react'
import { Plus, Search, Clapperboard, MapPin, Users, ArrowLeft } from 'lucide-react'
import { api, Modal } from './ui'
import { send } from './Account'
import { normalize } from '../shared/search'

const tabs = {
  templates: ['Mẫu video', Clapperboard],
  places: ['Địa điểm', MapPin],
  users: ['Tài khoản', Users],
}
const fields = {
  templates: [
    ['title', 'Tên mẫu'],
    ['url', 'Link mẫu CapCut hoặc TikTok', 'url'],
    ['preview_url', 'Ảnh bìa HTTPS hoặc MP4 cục bộ'],
    ['tags', 'Chủ đề, cách nhau bằng dấu phẩy'],
    ['music_name', 'Tên nhạc'],
    ['badge', 'Nhãn'],
    ['duration', 'Thời lượng (giây)', 'number'],
    ['photo_count', 'Số ảnh hoặc đoạn', 'number'],
  ],
  places: [
    ['name', 'Tên địa điểm'],
    ['address', 'Địa chỉ'],
    ['lat', 'Vĩ độ', 'number'],
    ['lng', 'Kinh độ', 'number'],
    ['category', 'Loại địa điểm'],
    ['tiktok_url', 'Link TikTok review (tùy chọn)', 'url'],
  ],
}
const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
const website = 'https://lovia-vn.vercel.app/'

export default function Admin({ user, refresh }) {
  const [tab, setTab] = useState('templates')
  const [list, setList] = useState([])
  const [filter, setFilter] = useState(() => new URLSearchParams(location.search).get('template') || '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(null)
  const [revision, reload] = useState(0)
  const endpoint = '/admin/' + tab
  useEffect(() => {
    const c = new AbortController()
    setBusy(true)
    api(endpoint, { signal: c.signal })
      .then((data) => {
        if (!c.signal.aborted) setList(data)
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message)
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false)
      })
    return () => c.abort()
  }, [endpoint, revision])
  const visible = list.filter((t) =>
    normalize(
      [t.id, t.name, t.title, t.tags, t.email, t.address, t.category, t.music_name].join(' ')
    ).includes(normalize(filter))
  )
  async function change(row, method, body) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await send(endpoint + (row.id ? '/' + encodeURIComponent(row.id) : ''), method, body)
      setEditing(null)
      reload((i) => i + 1)
      refresh()
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  function submit(e) {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.currentTarget))
    for (const [key, , type] of fields[tab]) if (type === 'number') values[key] = Number(values[key])
    change(editing, editing.id ? 'PUT' : 'POST', values)
  }
  const status = (t) =>
    tab === 'places'
      ? t.status === 'pending'
        ? 'Chờ duyệt'
        : 'Đã duyệt'
      : tab === 'users'
        ? !t.is_verified
          ? 'Chờ xác minh email'
          : t.is_active
            ? 'Hoạt động'
            : 'Đã khóa'
        : t.is_active
          ? 'Đang hiện'
          : 'Đã ẩn'
  return (
    <section className="manage">
      <a href="#home" className="textbtn">
        <ArrowLeft size={16} />
        Về trang chủ
      </a>
      <h1>Quản trị Lovia</h1>
      {local ? (
        <p className="manage-scope">
          <strong>Bản trên máy</strong> · Thay đổi ở đây chỉ áp dụng trên máy này.{' '}
          <a href={website + '#admin'} target="_blank" rel="noreferrer">
            Mở quản trị lovia-vn.vercel.app ↗
          </a>
        </p>
      ) : (
        <p className="manage-scope">
          Đang quản lý website <strong>{location.hostname}</strong>
        </p>
      )}
      <div className="manage-tabs">
        {Object.entries(tabs).map(([k, [label, Icon]]) => (
          <button
            key={k}
            disabled={busy}
            aria-pressed={k === tab}
            onClick={() => {
              setList([])
              setFilter('')
              setTab(k)
              setError('')
            }}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </div>
      <div className="manage-tools">
        <label>
          <Search size={17} />
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={'Tìm ' + tabs[tab][0].toLowerCase()}
          />
        </label>
        {tab !== 'users' && (
          <button
            className="primary"
            onClick={() => {
              setEditing({ badge: 'Mới' })
              setError('')
            }}
          >
            <Plus size={17} />
            {tab === 'places' ? 'Thêm địa điểm' : 'Thêm mẫu'}
          </button>
        )}
      </div>
      {!editing && error && (
        <p role="alert" className="account-error">
          {error}
        </p>
      )}
      <div className="manage-list" aria-busy={busy}>
        {!visible.length && <p>{busy ? 'Đang tải…' : 'Chưa có kết quả.'}</p>}
        {visible.map((t) => (
          <article key={t.id}>
            <div>
              <strong>{t.name || t.title}</strong>
              <small>
                {tab === 'templates'
                  ? [t.music_name, t.tags, t.kind === 'shared' ? 'Link cộng đồng' : t.badge]
                      .filter(Boolean)
                      .join(' · ')
                  : tab === 'places'
                    ? t.address
                    : t.email}
              </small>
            </div>
            <span className={t.is_active || t.status === 'approved' ? 'on' : ''}>{status(t)}</span>
            <div className="manage-buttons">
              {tab === 'templates' ? (
                <>
                  <a href={t.capcut_url || t.tiktok_url} target="_blank" rel="noreferrer">
                    Mở
                  </a>
                  <button
                    onClick={() => {
                      setEditing({ ...t, url: t.capcut_url || t.tiktok_url })
                      setError('')
                    }}
                  >
                    Sửa
                  </button>
                  <button disabled={busy} onClick={() => change(t, 'PATCH', { is_active: !t.is_active })}>
                    {t.is_active ? 'Ẩn mẫu' : 'Bật mẫu'}
                    {local && ' trên máy'}
                  </button>
                  {local && (
                    <a
                      href={website + '?template=' + encodeURIComponent(t.id) + '#admin'}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Quản lý trên web ↗
                    </a>
                  )}
                </>
              ) : tab === 'places' ? (
                <>
                  <a href={t.gmap_url} target="_blank" rel="noreferrer">
                    Bản đồ
                  </a>
                  {t.tiktok_url && (
                    <a href={t.tiktok_url} target="_blank" rel="noreferrer">
                      Review
                    </a>
                  )}
                  {t.status === 'pending' && (
                    <button disabled={busy} onClick={() => change(t, 'PATCH', {})}>
                      Duyệt
                    </button>
                  )}
                  <button
                    disabled={busy}
                    className="remove-action"
                    onClick={() => {
                      if (confirm('Xóa ' + t.name + ' và các đánh giá trong Lovia?')) change(t, 'DELETE')
                    }}
                  >
                    Xóa
                  </button>
                </>
              ) : (
                <>
                  <select
                    aria-label={'Vai trò ' + t.name}
                    disabled={busy || !t.is_verified || t.id === user.id}
                    value={t.role}
                    onChange={(e) => {
                      if (
                        confirm('Đổi quyền của ' + t.email + ' và đăng xuất các phiên của tài khoản này?')
                      )
                        change(t, 'PATCH', { role: e.target.value, is_active: Boolean(t.is_active) })
                    }}
                  >
                    <option value="user">Người dùng</option>
                    <option value="admin">Quản trị</option>
                  </select>
                  <button
                    disabled={busy || !t.is_verified || t.id === user.id}
                    onClick={() => {
                      if (confirm((t.is_active ? 'Khóa ' : 'Mở khóa ') + t.email + '?'))
                        change(t, 'PATCH', { role: t.role, is_active: !t.is_active })
                    }}
                  >
                    {t.is_active ? 'Khóa' : 'Mở khóa'}
                  </button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>
      {editing && (
        <Modal
          title={tab === 'places' ? 'Thêm địa điểm' : editing.id ? 'Sửa mẫu' : 'Thêm mẫu'}
          close={() => {
            setEditing(null)
            setError('')
          }}
        >
          <form className="account-form" onSubmit={submit}>
            {fields[tab].map(([key, label, type]) => (
              <label key={key}>
                {label}
                <input
                  required={key !== 'tiktok_url'}
                  type={type || 'text'}
                  step={type === 'number' ? 'any' : undefined}
                  name={key}
                  defaultValue={editing[key] ?? ''}
                  placeholder={
                    key === 'preview_url'
                      ? '/capcut/123.mp4'
                      : key === 'tags'
                        ? 'beat, happy, cặp đôi'
                        : undefined
                  }
                />
              </label>
            ))}
            {error && (
              <p role="alert" className="account-error">
                {error}
              </p>
            )}
            <button className="primary" disabled={busy}>
              Lưu thay đổi
            </button>
          </form>
        </Modal>
      )}
    </section>
  )
}
