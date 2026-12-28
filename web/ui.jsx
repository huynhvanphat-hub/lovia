import React, { useEffect, useRef } from 'react'
import { ArrowUpRight, Check, ChevronDown, Search, X } from 'lucide-react'
export async function api(url, options = {}) {
  const res = await fetch('/api' + url, options)
  if (res.status === 204) return
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || 'Không thể kết nối máy chủ.')
  return data
}
export const duration = (seconds) =>
  String(Math.floor(seconds / 60)).padStart(2, '0') +
  ':' +
  String(Math.floor(seconds % 60)).padStart(2, '0')
export const active = (job) => ['queued', 'rendering'].includes(job.status)

export function Modal({ title, children, close, wide = false }) {
  const dialog = useRef()
  useEffect(() => {
    const node = dialog.current
    const prevOverflow = document.body.style.overflow
    node.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      node.close()
      document.body.style.overflow = prevOverflow
    }
  }, [])
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      className={wide ? 'wide' : ''}
      aria-label={title}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="dialog-body">
        <div className="modal-top">
          <h2>{title}</h2>
          <button className="round" onClick={close} aria-label="Đóng">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

// A normal HTTPS link lets the phone hand navigation to the installed app.
export const appTarget = window.matchMedia('(pointer: coarse)').matches ? '_self' : '_blank'

export function CapIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M22 3 3 16v1.4q0 1.6 1.6 1.6h13.8q1.6 0 1.6-1.6V16L3 6v0q0-1 1.6-1h13.8Q20 5 20 6.4V8L3 18M3 6v2l19 13" />
    </svg>
  )
}
export function CapLink({ template }) {
  return (
    <a
      className="caplink"
      href={template?.capcut.url || 'https://www.capcut.com/template/couple'}
      rel="noopener noreferrer"
      target={appTarget}
    >
      <CapIcon />
      {template ? 'Mẫu tương tự trên CapCut' : 'Khám phá thêm trên CapCut'}
      <ArrowUpRight size={17} />
    </a>
  )
}
export function Sort({ value, change, options, label }) {
  return (
    <label className="sort">
      {options[value]}
      <ChevronDown size={16} />
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  )
}
export function SearchBox({ value, change, submit, placeholder }) {
  return (
    <form
      className="searchbox"
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <Search size={21} />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        maxLength={100}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
      {value && (
        <button type="button" className="clear" aria-label="Xóa tìm kiếm" onClick={() => change('')}>
          <X size={17} />
        </button>
      )}
      <button type="submit" className="search-btn" aria-label="Tìm kiếm">
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        >
          <path d="M4 12h16m-6-6 6 6-6 6" />
        </svg>
      </button>
    </form>
  )
}
export function Empty({ children, action, label }) {
  return (
    <div className="empty">
      <p>{children}</p>
      {action && (
        <button className="soft" onClick={action}>
          {label}
        </button>
      )}
    </div>
  )
}
export function Tabs({ items, selected, select }) {
  return (
    <div className="tabs">
      {Object.entries(items).map(([id, name]) => (
        <button
          key={id}
          aria-pressed={selected === id}
          className={selected === id ? 'selected' : ''}
          onClick={() => select(id)}
        >
          {selected === id && <Check size={16} />}
          {name}
        </button>
      ))}
    </div>
  )
}
