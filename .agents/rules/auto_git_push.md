---
trigger: always_on
description: "Quy trình kiểm tra build/test và triển khai thay đổi lên GitHub/Vercel."
---

# Quy tắc kiểm thử & triển khai lên GitHub / Web

Mỗi khi hoàn thành chỉnh sửa hoặc vá lỗi trong dự án:
1. BẮT BUỘC chạy kiểm tra bằng cú pháp tương thích Windows PowerShell 5.1:
   `npx tsc --noEmit; if ($?) { npm run build }; if ($?) { npm test }`
2. Chỉ tiến hành `git add`, `git commit` và `git push origin main` khi cả 3 bước trên đều PASS.
3. **Hỏi trước khi push:** Sau khi sửa xong và kiểm tra build/test PASS, báo tóm tắt kết quả (cùng việc có cần chạy thêm SQL trên Supabase hay cập nhật VPS `worker.js` không) và **chờ người dùng xác nhận** (ví dụ: *"push lên đi"*) rồi mới commit và `git push origin main`.
