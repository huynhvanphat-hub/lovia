import React, { useState } from 'react'
import { Star } from 'lucide-react'
import { api } from './ui'

export default function LoviaReviews({ place, updated }) {
  const mine = place.reviews.find((r) => r.mine)
  const [rating, rate] = useState(mine?.rating ?? 0)
  const [text, write] = useState(mine?.text ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(remove) {
    if (remove && !window.confirm('Xóa đánh giá của bạn tại địa điểm này?')) return
    setBusy(true)
    setError('')
    try {
      const result = await api(
        '/places/' + encodeURIComponent(place.id) + '/review',
        remove
          ? { method: 'DELETE' }
          : {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ rating, text: text.trim() }),
            }
      )
      updated(result)
      if (remove) {
        rate(0)
        write('')
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="community">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit(false)
        }}
      >
        <div className="review-stars" role="group" aria-label="Đánh giá của bạn">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              type="button"
              key={n}
              aria-label={n + ' sao'}
              aria-pressed={rating === n}
              disabled={busy}
              onClick={() => rate(n)}
            >
              <Star
                size={22}
                color={n <= rating ? '#ed9c08' : '#9993a9'}
                fill={n <= rating ? '#ffbd3d' : 'none'}
              />
            </button>
          ))}
          <small>{rating ? rating + ' / 5' : 'Chọn số sao'}</small>
        </div>
        <textarea
          aria-label="Bình luận của bạn"
          value={text}
          placeholder="Chia sẻ trải nghiệm hoặc dán link video TikTok review địa điểm này"
          disabled={busy}
          maxLength={600}
          onChange={(e) => write(e.target.value)}
        />
        <small>Đánh giá hiển thị công khai trên Lovia. Hãy giữ riêng địa chỉ cá nhân.</small>
        <div>
          <button className="soft" disabled={!rating || busy}>
            {mine ? 'Cập nhật đánh giá' : 'Gửi đánh giá'}
          </button>
          {mine && (
            <button type="button" className="textbtn" disabled={busy} onClick={() => submit(true)}>
              Xóa đánh giá
            </button>
          )}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
      <div className="community-list" aria-live="polite">
        {!place.reviews.length && <p>Chưa có đánh giá trên Lovia. Bạn có thể là người đầu tiên.</p>}
        {place.reviews.map((r, i) => (
          <article key={i} className="review">
            <strong>{r.author}</strong>
            <span className="rating">
              <Star size={15} fill="#ffb228" color="#ffb228" />
              {r.rating} · {new Date(r.updated).toLocaleDateString('vi-VN')}
            </span>
            <p>{r.text}</p>
          </article>
        ))}
      </div>
    </div>
  )
}
