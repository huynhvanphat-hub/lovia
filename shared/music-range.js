export function rangeError(start, end) {
  if (!Number.isFinite(start) || start < 0) return 'Mốc bắt đầu phải là số từ 0 trở lên.'
  if (end !== null && (!Number.isFinite(end) || end <= start))
    return 'Mốc kết thúc phải lớn hơn mốc bắt đầu hoặc để trống.'
  return ''
}
