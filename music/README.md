# Nhập kho nhạc

Chỉ nhập các bản thu bạn có quyền sử dụng. Chạy lệnh sau từ thư mục gốc để nhận diện các bài theo [danh sách](../shared/music.js). Dùng tên bài hoặc tên theo số thứ tự như `01.mp3`, `15.mp3` hoặc `25.wav`. Script bỏ qua các tệp mới ghi trong 12 giây gần nhất.

```powershell
rtk proxy npm.cmd run music -- "C:\duong-dan\Nhac_Cua_Toi"
```

Script so sánh năng lượng theo dải tần và nhịp, chọn vị trí nổi bật, cắt khoảng 40–48 giây, làm dịu âm đầu và cuối. Sau khi giải mã kiểm tra lại độ dài và âm lượng, đoạn nhạc mới được lưu trong `music/highlights`. Mốc cắt nằm trong `index.json`. Với bài số 09 trong liên khúc, script chỉ phân tích 200 giây đầu. Đây là điểm bắt đầu gợi ý, có thể điều chỉnh trong đoạn trích khi ghép clip.

Để tự nhập các bài còn thiếu, đặt `MUSIC_INBOX` trong `.env` trỏ đến thư mục nguồn. Máy chủ kiểm tra lúc khởi động và sau khi có thay đổi MP3/WAV. Theo dõi dừng khi cả 28 đoạn đều đã được xác nhận hoặc khi tắt máy chủ. Mở lại bộ chọn nhạc để cập nhật danh sách. Khi muốn thay bản phối, chạy lại lệnh nhập thủ công.

Cũng có thể đặt lần lượt `01.mp3` đến `28.mp3` hoặc WAV tương ứng ngay tại `music/` nếu chưa có đoạn đã xử lý. Lovia chỉ phục vụ đoạn nổi bật tối đa 50 giây. Các tệp riêng được loại khỏi Git và ZIP nguồn. Bất kỳ người dùng nào truy cập được máy chủ đều có thể nghe đoạn trích. Máy chủ mặc định chỉ lắng nghe trên localhost.
