# NOVA PC API

API ASP.NET Core 10 sử dụng EF Core và PostgreSQL. Phản hồi JSON dùng cấu trúc `{ "success": true, "message": "...", "data": ... }`. Xem [hướng dẫn chạy dự án](../README.md) để thiết lập kết nối PostgreSQL và JWT. Cổng mặc định khi dùng hồ sơ phát triển là `5050`.

## Tài khoản và xác thực

- `POST /api/v1/auth/register`, `verify-otp`, `resend-otp`, `login`, `forgot-password` và `reset-password` dùng địa chỉ email của người dùng. Khóa tạm 15 phút sau 5 lần nhập sai mật khẩu.
- Cấu hình `Smtp__Host`, `Smtp__From` và, nếu cần, `Smtp__Port`, `Smtp__Username`, `Smtp__Password`, `Smtp__EnableSsl`. Sử dụng máy chủ SMTP hỗ trợ STARTTLS. Khi chạy cục bộ ở Development mà thiếu SMTP, API trả OTP thử nghiệm cho giao diện. OTP có thời hạn 10 phút và lưu trong bộ nhớ của một máy chủ. Khi triển khai nhiều máy chủ, cần dùng kho OTP dùng chung hoặc định tuyến các yêu cầu xác thực tới cùng một máy chủ.
- JWT gắn với phiên đăng nhập, tài khoản đang hoạt động và vai trò hiện tại. Mật khẩu đặt lại sẽ thu hồi các phiên cũ. Sau lần nâng cấp đầu tiên, đăng nhập lại nếu trình duyệt còn giữ token trước khi bổ sung mã phiên.
- Tài khoản demo chỉ tự tạo ở Development. Khi triển khai bản nâng cấp lên cơ sở dữ liệu từng chạy Development, cần kiểm tra và xử lý các tài khoản demo đã tồn tại.

## Đặt hàng, hỗ trợ và lắp ráp

- `POST /api/orders` yêu cầu vai trò Customer. API kiểm tra giá, tồn kho và voucher trong cùng giao dịch. Client có thể gửi `requestId` dạng UUID để gửi lại cùng yêu cầu mà không tạo đơn trùng. Phương thức nhận hàng `standard`, `express` hoặc `showroom` quyết định phí vận chuyển. Yêu cầu cũ thiếu trường này tiếp tục dùng cách tính phí mặc định của API.
- Khách hàng xem đơn và yêu cầu hỗ trợ tại `/api/v1/orders` và `/api/v1/support/tickets`. Phiếu hỗ trợ nhận một tệp JPEG, PNG, WebP hoặc MP4 tối đa 20 MB. Chủ phiếu và bộ phận hỗ trợ có quyền tải tệp. Trạng thái vận chuyển phản ánh cập nhật của cửa hàng. Nhân viên có thể nhập mã vận đơn khi bàn giao.
- `POST /api/assembly-requests` lưu yêu cầu lắp ráp cùng dữ liệu liên hệ. Yêu cầu gửi khi đăng nhập xuất hiện tại `/api/me/assembly-requests`. Nhân viên tra cứu và cập nhật trạng thái tại `/api/staff/assembly-requests`.
- `POST /api/ai/build` đề xuất linh kiện từ kho PostgreSQL và trả báo cáo tương thích; `selectedSlots` giới hạn nhóm cần mua, `requirements` nhận yêu cầu phần cứng (tối đa 500 ký tự, ví dụ CPU Intel hoặc VGA tối thiểu 24GB VRAM), và `includeMonitor: true` thêm màn hình. Dịch vụ FastAPI độc lập dùng danh mục mẫu riêng.

## Quản trị

Bản sao lưu cơ sở dữ liệu cần `pg_dump` tương thích trong PATH của máy chủ. Tệp tạo tại thư mục `backups` trong thư mục chạy Backend. Tải tệp qua giao diện quản trị và thực hiện khôi phục bằng công cụ PostgreSQL trên môi trường đích. Tập dữ liệu JSONL có thể xuất từ mục quản lý AI. Kiểm tra cấu hình SMTP, Google và Gemini theo `.env.example` trước khi bật các tích hợp tương ứng.

## Trợ lý tư vấn

Khung chat và AI Builder dùng chung bộ chọn linh kiện. Ví dụ, gửi “PC gaming 30 triệu, CPU Intel, RAM 32GB, SSD 1TB”, rồi gửi “đổi sang Ryzen” để đổi nền tảng và giữ các điều kiện còn lại. Chat nhận tối đa bốn tin nhắn người dùng gần nhất và mã các linh kiện của cấu hình trước để trả lời câu hỏi tiếp theo. Kết quả nêu các điều kiện đã áp dụng và tổng giá theo kho.

Đặt biến môi trường `GEMINI_API_KEY` hoặc `Gemini__ApiKey` cho tiến trình Backend và khởi động lại để bật trả lời câu hỏi mở và diễn giải điều kiện ngoài bộ lọc cục bộ. Khi bật, backend gửi câu hỏi, ngữ cảnh gần đây và thông số danh mục tới Gemini. Khi thiếu khóa hoặc dịch vụ gián đoạn, bộ lọc cục bộ vẫn xử lý hãng, dòng CPU/GPU, dung lượng, chuẩn RAM, Wi-Fi và một số yêu cầu linh kiện thông dụng.
