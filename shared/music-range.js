export function rangeError(start, end, duration, source = 'bài hát') {
  if (!Number.isFinite(start) || start < 0) return 'Mốc bắt đầu phải là số từ 0 trở lên.'
  if (end !== null && (!Number.isFinite(end) || end <= start))
    return 'Mốc kết thúc phải lớn hơn mốc bắt đầu hoặc để trống.'
  if (Number.isFinite(duration) && duration > 0) {
    if (start >= duration) return 'Mốc bắt đầu nằm ngoài ' + source + '.'
    if (end !== null && end > duration + 0.005) return 'Mốc kết thúc vượt quá thời lượng ' + source + '.'
  }
  return ''
}
