import { normalize } from '../shared/search.js'

export const categories = {
  christmas: 'Giáng sinh',
  beat: 'Giật beat',
  sad: 'Buồn',
  happy: 'Vui nhộn',
  chill: 'Chill',
  romantic: 'Lãng mạn',
  anniversary: 'Kỷ niệm',
  trip: 'Du lịch',
  everyday: 'Đời thường',
  wedding: 'Đám cưới',
  birthday: 'Sinh nhật',
}

export function mediaFilter(query) {
  const match = normalize(query).match(/\b(\d+)\s+(anh|doan)\b/)
  if (!match) return () => true
  return (template) => template.count === Number(match[1]) && normalize(template.unit) === match[2]
}

export function topicKeywords(topics) {
  return [
    ...topics.map((key) => categories[key]),
    topics.includes('beat') ? 'giut giut remix' : '',
    topics.includes('christmas') ? 'christmas noel no el xmas giangsinh mua dong' : '',
  ].join(' ')
}
