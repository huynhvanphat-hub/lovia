import { savedPlace } from './map-links.js'

// Published activities, with approximate pins at the street address or host venue.
const saigon = 'https://vinpearl.com/vi/to-tuong-sai-gon'
const venues = [
  ['Họa Sĩ Cà Phê', '343/5 Tô Hiến Thành, TP. Hồ Chí Minh', 10.777239, 106.6646434, saigon],
  ['Colormate Store', '19 Phan Đăng Lưu, TP. Hồ Chí Minh', 10.8028271, 106.6928378, saigon],
  ['Le Ciel Café', '523 Hoàng Sa, TP. Hồ Chí Minh', 10.7917709, 106.682801, saigon],
  [
    'Funny Kids Landmark 81',
    'Tầng B1, 720A Điện Biên Phủ, TP. Hồ Chí Minh',
    10.7948354,
    106.7217434,
    saigon,
  ],
  ['Công viên Lê Thị Riêng', '875 Cách Mạng Tháng 8, TP. Hồ Chí Minh', 10.791779, 106.658096, saigon],
  [
    'Cà Phê Cỏ Quán',
    'Công viên Bờ Hồ, KDC Hiệp Thành III, Thủ Dầu Một, Bình Dương',
    11.004047,
    106.667897,
    'https://dulichbinhduong.org.vn/du-lich/cafe-co-quan/ct',
  ],
  [
    'Kao Kids Kafé',
    '323 Huỳnh Văn Lũy, Thủ Dầu Một, Bình Dương',
    10.9971287,
    106.6748349,
    'https://www.junbaby.vn/dich-vu/quan-cafe-kao-kids-co-khu-vui-choi-cho-be-o-thu-dau-mot-1550.html',
  ],
  [
    'Bánh Tráng Trộn - Tô Tượng',
    '504 Nguyễn Tri Phương, Chánh Nghĩa, Thủ Dầu Một, Bình Dương',
    10.9617258,
    106.6540474,
    'https://www.foody.vn/binh-duong/banh-trang-tron-to-tuong-nguyen-tri-phuong',
  ],
  [
    'Trung tâm giáo trí - Khu vui chơi trẻ em Funny Kids - Vincom Cao Lãnh',
    'Tầng 5, Vincom Plaza, Cao Lãnh, Đồng Tháp',
    10.456173,
    105.633879,
    'https://vincom.com.vn/trend/caolanh-or-to-tuong-ngay-tai-vincom-cao-lanh-gia-ve-vao-cong-chi-10k',
  ],
  [
    'Dreamer Milk Tea & Coffee',
    '213 Thiên Hộ Dương, Cao Lãnh, Đồng Tháp',
    10.465348,
    105.621212,
    'https://www.findglocal.com/VN/Cao-L%C3%A3nh/100849145832087/Dreamer-Milk-Tea-%26-Coffee',
  ],
]

export const statuePainting = venues.map(([name, address, latitude, longitude, website]) => ({
  ...savedPlace({ name, address, location: { latitude, longitude } }),
  alias: 'tô tượng',
  activity: 'Tô tượng · Ghim gần đúng',
  website,
}))
