# NOVA PC

Website bán linh kiện máy tính, đặt lắp ráp và tư vấn cấu hình từ kho sản phẩm. Dự án gồm cửa hàng React/Vite, API ASP.NET Core, cơ sở dữ liệu PostgreSQL và dịch vụ FastAPI mẫu độc lập.

## Cấu trúc dự án

- `DATABASE/` là nơi duy nhất lưu schema, seed/migration SQL, catalog nguồn, dữ liệu demo, model/seeder EF Core và tài sản công khai trong `DATABASE/data`. Ảnh sản phẩm nằm chung trong `DATABASE/data/images/products`, tên file có tiền tố slug để tránh trùng. Frontend và Backend dùng catalog tại đây, không giữ bản sao trong `FRONTEND/src/data` hoặc `BACKEND/Data`.
- `AISERVICE/` chứa logic tư vấn và tương thích AI dùng chung, giao diện AI của cửa hàng/quản trị và dịch vụ FastAPI mẫu. Những module được Backend biên dịch dùng liên kết từ `AISERVICE/dotnet`.
- `BACKEND/` chứa API, xác thực, nghiệp vụ đơn hàng và cấu hình triển khai; không chứa model hoặc dữ liệu catalog.
- `FRONTEND/` chứa phần khung cửa hàng, các trang nghiệp vụ và kiểm thử. Vite ánh xạ `@catalog` tới `DATABASE/storefront` và `@ai` tới `AISERVICE/web`.

## Chạy trên máy phát triển

1. Cài .NET 10 SDK, Node.js và PostgreSQL. Tạo cơ sở dữ liệu rồi khởi tạo schema. Khi nâng cấp một cơ sở dữ liệu hiện có, sao lưu trước khi áp dụng schema.

   ```sh
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f DATABASE/schema.sql
   ```

2. Thiết lập biến môi trường rồi chạy API. Dùng khóa JWT ngẫu nhiên tối thiểu 32 byte và giữ ngoài Git.

   ```sh
   export ConnectionStrings__DefaultConnection='Host=localhost;Port=5432;Database=novapc;Username=YOUR_DB_USER;Password=YOUR_LOCAL_PASSWORD'
   export Jwt__Secret="$(openssl rand -hex 32)"
   dotnet run --project BACKEND/NovaPc.Api.csproj
   ```

3. Chạy cửa hàng tại cổng 5173. Chuyển tiếp `/api` đến cổng 5050 ở chế độ phát triển và xem trước.

   ```sh
   cd FRONTEND
   npm ci
   cp .env.example .env.local
   npm run dev
   ```

Backend tự nạp danh mục khởi đầu. Tài khoản và đơn hàng mẫu được tạo trong môi trường Development. Chế độ demo của frontend có thể bật bằng cách bỏ `VITE_API_BASE_URL`. AI Builder của cửa hàng lấy giá và tồn kho từ PostgreSQL. Dịch vụ FastAPI trong [AISERVICE](AISERVICE/README.md) có thể chạy riêng để thử danh mục mẫu.

## Cấu hình triển khai

- Thiết lập SMTP để gửi mã kích hoạt và đặt lại mật khẩu. Development có thể hiện mã thử nghiệm khi SMTP chưa cấu hình.
- Khi phát hành frontend, định tuyến `/api` đến backend hoặc cấu hình `VITE_API_BASE_URL` với URL API. Sử dụng HTTPS, cấu hình CORS theo tên miền nếu chạy riêng và thiết lập thông tin Google OAuth hoặc Gemini nếu sử dụng.
- Checkout báo phí theo địa chỉ, hỗ trợ trả khi nhận, tại showroom hoặc qua VNPAY, VietQR và ví MoMo khi cửa hàng cấu hình. Khách có thể chọn GHN để lấy phí theo địa chỉ và kiện hàng. Nhân viên tạo vận đơn sau khi xác nhận, khách xem tiến độ trong đơn.
- Quản trị viên có thể tạo và tải tệp sao lưu PostgreSQL khi máy chủ có `pg_dump` tương thích. Khôi phục qua công cụ PostgreSQL. Quản lý có thể xuất tập dữ liệu huấn luyện AI dạng JSONL.
- Cấu hình tài khoản nhận VietQR, thông tin doanh nghiệp VNPAY/MoMo và tài khoản GHN để dùng các dịch vụ trên môi trường thật.

Xem hướng dẫn bổ sung trong [BACKEND](BACKEND/README.md) và [DATABASE](DATABASE/README.md).

## Đối chiếu với chương II của khóa luận

| Nhóm chức năng | Đã có trong web | Phần còn thiếu hoặc cần xác nhận khi triển khai |
| --- | --- | --- |
| Đăng ký, đăng nhập, tài khoản | OTP, Google OAuth, đổi và khôi phục mật khẩu, sổ địa chỉ, phân quyền theo vai trò | Cần thử email và OAuth bằng thông tin của cửa hàng. Chưa có bước reCAPTCHA sau ba lần sai. Refresh token dùng cookie HttpOnly, access token của giao diện còn dùng sessionStorage. |
| Tra cứu và so sánh | Tìm theo tên, SKU, hãng, danh mục bằng tiếng Việt có hoặc không dấu. Bộ lọc kỹ thuật, so sánh tối đa bốn món cùng nhóm, làm nổi bật khác biệt. Bán chạy tính theo số lượng trong đơn đã giao. | Cần đo lại mục tiêu dưới một giây trên quy mô kho và lưu lượng triển khai. |
| Giỏ hàng, đặt hàng và theo dõi | Giỏ lưu theo tài khoản trên máy chủ, chọn từng món, báo phí theo khu vực, thanh toán COD, VNPAY, VietQR hoặc MoMo, theo dõi trạng thái, hủy và mua lại. | Voucher được lưu tại thiết bị. GHN trả báo phí theo kiện. Các phương thức giao của cửa hàng dùng bảng giá riêng. Tự giải phóng kho sau phiên trả tiền hết hạn và hoàn tiền qua cổng cần quy trình riêng. |
| AI Chat, AI Builder và PC Builder | Truy xuất tri thức sản phẩm, lọc yêu cầu riêng, kiểm tra socket, RAM, nguồn và kích thước, chuyển cấu hình sang giỏ và xuất PDF/Excel. | Thông số vật lý cần được nhập chính xác cho từng mẫu. Phân tích ngôn ngữ mở qua Gemini cần khóa dịch vụ. |
| Xử lý đơn, tư vấn và bảo hành | Nhân viên xử lý đơn, nhập mã vận đơn, xem lịch sử, nhận phiếu hỗ trợ, trả lời, ghi chú và tạo yêu cầu đổi trả. Phiếu mới được phân lần lượt cho nhân viên đang trực. Khách có thể đóng và mở lại phiếu. | Chưa triển khai nhắc sau 15 phút và tự đóng sau 30 phút cho phiên live chat. Cần chính sách lưu trữ và sao lưu để bảo đảm thời hạn lưu lịch sử. |
| Quản lý sản phẩm, tri thức và báo cáo | Sửa thông số cấu trúc, giá và tồn kho. Có đồng bộ vector, quản lý prompt, xuất dữ liệu huấn luyện, báo cáo doanh thu, tồn kho và xuất báo cáo. | Các kiểm tra kỹ thuật chính nằm trong mã nguồn. Không phải mọi quy tắc JSON nhập qua giao diện đều được thực thi động. Huấn luyện mô hình và đo chuyển đổi đầu cuối cần triển khai riêng. |
| Người dùng, nhật ký và bảo trì | Có quản lý vai trò, thu hồi phiên, nhật ký thao tác và tạo bản sao PostgreSQL. | Chưa có quy trình khôi phục trực tiếp trên web có xác thực hai lớp, lịch sao lưu tự động hoặc gửi cảnh báo vận hành qua Telegram/email. |

Sau khi sao lưu cơ sở dữ liệu đang dùng, áp dụng bản cập nhật trong `DATABASE/schema.sql` rồi khởi động lại backend. Trên PostgreSQL đã cài pgvector đúng phiên bản máy chủ, chạy thêm `DATABASE/enable_pgvector.sql` và đồng bộ vector tại trang quản lý AI để dùng chỉ mục HNSW. PostgreSQL thông thường dùng các vector chuẩn hóa lưu trong bảng `product_embeddings`.
