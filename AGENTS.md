# Quy tắc dự án FAMINH Online Judge (`themis-online-judge`)

## 1. Giao tiếp & Quy trình trước khi lập trình
- Trả lời bằng tiếng Việt ngắn gọn, rõ ràng, dễ hiểu.
- **BẮT BUỘC phân tích tối ưu dữ liệu trước khi thiết kế/code tính năng mới hoặc thiết kế lại giao diện:**
  - Đánh giá rõ ảnh hưởng đến gói Supabase Free tier (**Database 500 MB**, **Egress 5 GB/tháng**, **File Storage 1 GB**).
  - Nếu có từ 2 phương án thiết kế/kỹ thuật trở lên, **phải trình bày ngắn gọn ưu/nhược điểm và chờ người dùng xác nhận** rồi mới viết code.
- **Giữ đúng phạm vi yêu cầu:** Chỉ sửa đúng phần được yêu cầu, không tự ý thay đổi phần không liên quan.

## 2. Ràng buộc sản phẩm & Giao diện
- **Mô hình 2 vai trò:** Hệ thống chỉ có **Giáo viên / Quản trị viên (`admin` / `teacher`)** và **Học sinh (`student`)**. Không khôi phục trang "Quản trị tối cao" riêng hay cơ chế đổi/đăng nhập bằng mật khẩu Admin cũ (đăng nhập qua Google / Supabase Auth).
- **Miễn trừ cho Giáo viên / Admin:** Mọi giới hạn dành cho học sinh (chặn đăng nhập 2 thiết bị, tự động hết hạn lớp học...) **tuyệt đối không áp dụng** cho tài khoản `admin` và `teacher`.
- **An toàn dữ liệu học sinh:** Không xóa hoặc đặt hạn mặc định lên học sinh đã có trong lớp trừ khi giáo viên chỉnh sửa trực tiếp (mặc định không giới hạn thời gian).
- **Đồng bộ giao diện màn Giáo viên (GV v2):** Giữ nguyên bảng màu editorial (`Be Vietnam Pro`, nền `#F4F0E8`, thẻ `#FFFDF8`, chữ `#1F1D1A`, điểm nhấn `#B4281F`, xanh lá `#2F6B3F`).

## 3. Ràng buộc kỹ thuật & Môi trường
- **Supabase & Tiết kiệm Egress:**
  - Các cấu hình hệ thống dạng JSON được lưu thành dòng ẩn trong bảng `classrooms` với tiền tố `id` là `__system_*` (tự động lọc bỏ ở `apiService.fetchClassrooms`).
  - Ưu tiên cache 2 lớp kiểm tra bằng `select=updated_at` (~70 bytes) thay vì kéo toàn bộ dữ liệu lặp lại.
  - Không dùng header `Date` từ Supabase REST để đồng bộ giờ (bị CORS ẩn `Access-Control-Expose-Headers`); dùng `HEAD /` cùng domain kết hợp mốc `updated_at` từ DB.
  - Không lưu test case lớn hay log/code dư thừa vào Supabase DB (đã chuyển theo mô hình Hybrid VNOI với Storage + VPS).
- **Windows PowerShell 5.1:**
  - Không dùng `&&` để nối lệnh trong PowerShell; dùng `; if ($?) { ... }`.
  - Dùng `curl.exe` thay vì `curl` (tránh alias `Invoke-WebRequest`).
- **Node Test Runner (`npm test`):**
  - `npm test` chạy `node --experimental-strip-types tests/themis-engine.test.ts`. Mọi file được import bắc cầu từ `src/services/storageService.ts` **bắt buộc giữ đuôi `.ts`** trong đường dẫn import tương đối.
- **Triển khai hạ tầng:**
  - Ghi rõ sau mỗi thay đổi xem chỉ cần push GitHub → Vercel tự deploy, hay cần chạy thêm SQL trên Supabase / cập nhật `/root/themis-worker/worker.js` + `pm2 restart themis-worker` trên VPS Nhân Hòa.
