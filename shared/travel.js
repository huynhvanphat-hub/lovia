export const communityPlace = (place) => place?.id?.startsWith('geo_') === true
export const modes = {
  TWO_WHEELER: { name: 'Xe máy', maps: 'two-wheeler' },
  DRIVE: { name: 'Ô tô', maps: 'driving' },
  WALK: { name: 'Đi bộ', maps: 'walking' },
}
export const travelers = [
  { id: 'a', label: 'Bạn', color: '#1465d8' },
  { id: 'b', label: 'Người ấy', color: '#dc2774' },
]
