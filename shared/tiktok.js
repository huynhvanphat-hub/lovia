export function canonical(value) {
  // Never send an arbitrary result URL to an iframe or an HTTP client.
  const match =
    typeof value === 'string' &&
    value.match(/^https:\/\/(?:www\.|m\.)?tiktok\.com\/@([a-z0-9_.]{1,32})\/video\/(\d{15,22})(?:[/?#]|$)/i)
  return match ? { author: match[1], id: match[2] } : null
}

export function tiktokUrl(q) {
  return 'https://www.tiktok.com/search?' + new URLSearchParams({ q })
}

export function reviewArea(address = '') {
  return address
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && !/^(?:Việt Nam|Vietnam|(?:[A-Z]{2} )?\d{5,6})$/i.test(s))
    .map((s) => s.replace(/^(?:Đường|Thành phố|Tỉnh) /i, ''))
    .join(' ')
    .slice(0, 130)
}

export function reviewQuery(name, address) {
  return ['review', name, reviewArea(address)].filter(Boolean).join(' ')
}

export function videoUrl(clip) {
  return 'https://www.tiktok.com/@' + clip.author + '/video/' + clip.id
}
