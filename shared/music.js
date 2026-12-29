export const maxMusicSeconds = 50
export const builtIns = {
  pulse: 'Neon · Beat 120',
  sunshine: 'Nắng lên · Pop',
  midnight: 'Mưa đêm · Lo-fi',
  piano: 'Piano · Dịu êm',
}
export const songs = [
  ['Thành Đô'],
  ['Mashup 7IN1 Vết Thương Trong'],
  ['Mashup 10in1 DC Tâm'],
  ['Cố Quên Đi Ngày Tháng Bên Nhau'],
  ['Chắc Gì Anh Yêu Cô Ấy'],
  ['Xao Xuyến'],
  ['Trả Cho Anh'],
  ['Ngày Mình Chia Tay'],
  ['Mùa Thu Và Lời Xin Lỗi'],
  ['Sóng Gió'],
  ['Yêu Sai Người Mất Cả'],
  ['Mashup Tạm Biệt Người Anh'],
  ['Anh Đã Không Biết Cách Yêu Em'],
  ['Look At Me Now', 'Chris Brown'],
  ['Ba Đừng Nhậu Nữa (Sẵn Sàng Yêu Em Đi Thôi)', 'Woni, Luny'],
  ['Falling In Love (Nguyễn Hoàng Remix) [Full Instrumental]', 'Exclusive Music, Na Ngọc Anh, Theanh28'],
  ['Như Anh Đã Thấy Em', 'PhucXp, Freak D'],
  ['Kẹo Bông Gòn', 'H2K, TRUNKY'],
  ['Cô Gái M52', 'HuyR'],
  ['Thương Quá Việt Nam', 'Quang Linh, Phạm Anh Duy / Our Song Việt Nam'],
  ['Mưa Đợi Chờ', 'Miu Lê'],
  ['Đếm Ngày Xa Em', 'Only C, Lou Hoàng'],
  ['Em Sẽ Là Cô Dâu', 'Minh Vương M4U'],
  ['LỄ ĐƯỜNG (Dreamland Version)', 'Kai Đinh'],
  ['Bạn Đời', 'Karik, GDucky'],
  ['Nơi Ta Chờ Em', 'Will'],
  ['THE HE TAN VO', 'KAIDINH X SIVAN'],
  ['Số 1 Thế Giới', 'Phát Huy T4'],
].map(([title, artist = ''], i) => ({ id: String(i + 1).padStart(2, '0'), title, artist }))

export const clipUrl = (id, download = false) =>
  '/api/music/' + encodeURIComponent(id) + (download ? '?download=1' : '')

export const clipName = (song) => song.id + ' - ' + song.title + '.mp3'

// Score overlapping windows on short-term loudness and rhythmic accents.
// A log scale and the silence penalty favor a sustained chorus over a single loud transient.
export function highlight(samples, rate, seconds) {
  const block = Math.max(1, Math.round(rate / 10))
  const n = Math.floor(samples.length / block)
  const width = Math.ceil((Math.min(maxMusicSeconds, seconds) * rate) / block)
  if (width >= n || !width) return 0
  const scores = []
  let prev = 0
  for (let i = 0; i < n; i++) {
    let energy = 0
    for (let j = i * block; j < (i + 1) * block; j++) energy += samples[j] * samples[j]
    const rms = Math.sqrt(energy / block)
    scores.push(Math.log1p(80 * rms) + Math.min(0.55, 3 * Math.max(0, rms - prev)) - (rms < 0.008 ? 1 : 0))
    prev = rms
  }
  let best = 0,
    bestScore = -Infinity,
    sum = 0
  for (let i = 0; i < n; i++) {
    sum += scores[i]
    if (i >= width) sum -= scores[i - width]
    if (i >= width - 1 && sum > bestScore + 1e-7) {
      bestScore = sum
      best = i - width + 1
    }
  }
  return (best * block) / rate
}
