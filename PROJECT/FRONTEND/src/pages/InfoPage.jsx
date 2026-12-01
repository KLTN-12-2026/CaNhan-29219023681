import { Link } from "react-router-dom";

const PAGE_CONTENT = {
  about: {
    badge: "VỀ HỆ THỐNG PCSTORE / NOVA PC",
    title: "Hệ thống bán lẻ PC Gaming, Workstation & Linh kiện chính hãng",
    subtitle:
      "PCSTORE.VN cung cấp giải pháp phần cứng tối ưu cho Game thủ, Nhà sáng tạo nội dung, Kỹ sư AI/3D và Doanh nghiệp trên toàn quốc.",
    sections: [
      {
        heading: "1. Sứ mệnh & Cam kết chất lượng",
        body: [
          "100% linh kiện PC, VGA, CPU, Mainboard, RAM, SSD, Màn hình và Gaming Gear tại PCSTORE đều là hàng chính hãng, nguyên seal, đầy đủ tem nhà phân phối và hóa đơn VAT.",
          "Đội ngũ kỹ thuật viên giàu kinh nghiệm hỗ trợ tư vấn, kiểm tra tương thích 4 lớp (4-Layer Compatibility Engine) và lắp ráp hoàn chỉnh miễn phí.",
        ],
      },
      {
        heading: "2. Công nghệ tư vấn cấu hình AI & Build PC thông minh",
        body: [
          "Tích hợp Trợ lý AI Chatbot RAG tư vấn cấu hình trực tiếp theo ngân sách và nhu cầu (Gaming 2K/4K, Render 3D, Lập trình AI) với dữ liệu tồn kho thực tế.",
          "Công cụ PC Builder trực tuyến tự động kiểm tra Socket, chuẩn RAM, chiều dài VGA, công suất nguồn PSU và hỗ trợ xuất báo giá PDF/Excel trong 1 cú click.",
        ],
      },
    ],
    ctas: [
      { label: "Khám phá sản phẩm", to: "/products", primary: true },
      { label: "Tự Build PC ngay", to: "/pc-builder", primary: false },
    ],
  },
  terms: {
    badge: "ĐIỀU KHOẢN & CHÍNH SÁCH",
    title: "Điều khoản dịch vụ & Chính sách bảo hành đổi trả 15 ngày",
    subtitle:
      "Áp dụng cho toàn bộ đơn hàng mua trực tuyến tại PCSTORE.VN và mua trực tiếp tại hệ thống Showroom.",
    sections: [
      {
        heading: "1. Chính sách đổi mới trong 15 ngày đầu",
        body: [
          "Khách hàng được đổi mới 1-đổi-1 trong vòng 15 ngày kể từ ngày nhận hàng nếu sản phẩm phát sinh lỗi phần cứng từ nhà sản xuất.",
          "Sản phẩm đổi trả cần giữ nguyên hộp, phụ kiện đi kèm, tem bảo hành còn nguyên vẹn và không có dấu hiệu rơi vỡ, vào nước, cháy nổ do người dùng.",
        ],
      },
      {
        heading: "2. Quy trình tiếp nhận bảo hành (RMA)",
        body: [
          "Khách hàng có thể tra cứu tình trạng đơn hàng tại mục Đơn hàng của tôi hoặc gửi yêu cầu trực tiếp qua Cổng Hỗ trợ CSKH (/support).",
          "Thời gian xử lý bảo hành tiêu chuẩn từ 3–7 ngày làm việc; hỗ trợ mượn linh kiện thay thế cho các cấu hình Workstation/Doanh nghiệp.",
        ],
      },
      {
        heading: "3. Thanh toán & Giao nhận",
        body: [
          "Thanh toán khi nhận hàng, tại showroom hoặc chọn VNPAY, chuyển khoản VietQR hay ví MoMo theo các phương thức đang mở ở bước đặt hàng.",
          "Miễn phí giao hàng nội thành Hà Nội & TP.HCM cho đơn hàng từ 2.000.000₫; hỗ trợ đồng kiểm khi nhận hàng toàn quốc.",
        ],
      },
    ],
    ctas: [
      { label: "Gửi yêu cầu Hỗ trợ / Bảo hành", to: "/support", primary: true },
      { label: "Tra cứu đơn hàng", to: "/orders", primary: false },
    ],
  },
  privacy: {
    badge: "BẢO MẬT THÔNG TIN",
    title: "Chính sách bảo mật thông tin khách hàng",
    subtitle:
      "PCSTORE.VN cam kết bảo vệ tuyệt đối quyền riêng tư và dữ liệu cá nhân của khách hàng theo quy định pháp luật hiện hành.",
    sections: [
      {
        heading: "1. Mục đích thu thập thông tin",
        body: [
          "Thu thập họ tên, số điện thoại, email và địa chỉ giao hàng nhằm xác nhận đơn hàng, giao nhận sản phẩm, xuất hóa đơn VAT và kích hoạt bảo hành điện tử.",
          "Lịch sử tư vấn cấu hình AI được lưu ẩn danh nhằm nâng cao độ chính xác của hệ thống gợi ý linh kiện.",
        ],
      },
      {
        heading: "2. Lưu trữ & Bảo vệ dữ liệu",
        body: [
          "Mật khẩu tài khoản được băm một chiều bằng thuật toán BCrypt chuẩn công nghiệp; phiên đăng nhập sử dụng JWT kết hợp HttpOnly Refresh Token.",
          "PCSTORE tuyệt đối không chia sẻ, mua bán hoặc trao đổi thông tin khách hàng cho bên thứ ba ngoại trừ đơn vị vận chuyển/thanh toán để hoàn tất đơn hàng.",
        ],
      },
    ],
    ctas: [
      { label: "Quản lý tài khoản", to: "/account", primary: true },
      { label: "Về trang chủ", to: "/", primary: false },
    ],
  },
  showroom: {
    badge: "HỆ THỐNG SHOWROOM PCSTORE",
    title: "Trải nghiệm trực tiếp & Lắp ráp PC lấy ngay",
    subtitle:
      "Ghé thăm Showroom PCSTORE tại Hà Nội và TP.HCM để trải nghiệm dàn PC Gaming, Màn hình 240Hz và nhận tư vấn từ kỹ thuật viên.",
    sections: [
      {
        heading: "Showroom Hà Nội (Trụ sở chính)",
        body: [
          "Địa chỉ: 377–379 Trương Định, Quận Hoàng Mai, TP. Hà Nội",
          "Giờ mở cửa: 08:30 – 21:00 (Tất cả các ngày trong tuần, kể cả Thứ 7 & Chủ Nhật)",
          "Hotline bán hàng: 1900 6868 — Kỹ thuật & Bảo hành: 098.33333.88",
        ],
      },
      {
        heading: "Showroom TP. Hồ Chí Minh",
        body: [
          "Địa chỉ: 249 Lý Thường Kiệt, Phường 15, Quận 11, TP. Hồ Chí Minh",
          "Giờ mở cửa: 08:30 – 21:00 (Tất cả các ngày trong tuần)",
          "Dịch vụ: Lắp ráp PC lấy ngay, vệ sinh tra keo tản nhiệt miễn phí, nâng cấp linh kiện.",
        ],
      },
    ],
    ctas: [
      { label: "Đặt lịch lắp ráp PC", to: "/pc-assembly", primary: true },
      { label: "Chat với CSKH", to: "/support", primary: false },
    ],
  },
  warranty: {
    badge: "TRUNG TÂM BẢO HÀNH CHÍNH HÃNG",
    title: "Tra cứu bảo hành & Tiếp nhận RMA trực tuyến",
    subtitle:
      "Kiểm tra nhanh tình trạng đơn hàng, thời hạn bảo hành linh kiện hoặc gửi yêu cầu hỗ trợ kỹ thuật 1-1 với đội ngũ PCSTORE.",
    sections: [
      {
        heading: "1. Quyền lợi bảo hành tại PCSTORE",
        body: [
          "Bảo hành chính hãng từ 24 đến 60 tháng tùy nhóm linh kiện (CPU, Mainboard, RAM, VGA, PSU, SSD).",
          "Hỗ trợ kiểm tra lỗi phần cứng miễn phí, vệ sinh máy định kỳ và cập nhật BIOS/Driver miễn phí trọn đời máy.",
        ],
      },
      {
        heading: "2. Hướng dẫn gửi yêu cầu bảo hành (RMA)",
        body: [
          "Bước 1: Đăng nhập tài khoản mua hàng và mở mục Đơn hàng của tôi để xem mã đơn & mã linh kiện.",
          "Bước 2: Nhấn nút Gửi yêu cầu hỗ trợ / Bảo hành bên dưới để tạo Ticket trực tiếp với kỹ thuật viên CSKH.",
        ],
      },
    ],
    ctas: [
      { label: "Tra cứu đơn hàng của tôi", to: "/orders", primary: true },
      { label: "Tạo Ticket Bảo hành / CSKH", to: "/support", primary: false },
    ],
  },
};

export function InfoPage({ topic = "about" }) {
  const data = PAGE_CONTENT[topic] || PAGE_CONTENT.about;

  return (
    <div style={{ background: "#F4F6F8", minHeight: "70vh", padding: "28px 0 56px" }}>
      <div className="p1-container" style={{ maxWidth: 960 }}>
        <nav className="p4-breadcrumb" aria-label="Breadcrumb" style={{ marginBottom: 16 }}>
          <Link to="/">Trang chủ</Link>
          <span>/</span>
          <span className="is-current">{data.title}</span>
        </nav>

        <article
          style={{
            background: "#FFFFFF",
            borderRadius: 12,
            border: "1px solid #E5E7EB",
            padding: "32px 36px",
            boxShadow: "0 2px 10px rgba(15, 23, 42, 0.04)",
          }}
        >
          <span
            style={{
              display: "inline-block",
              padding: "4px 10px",
              borderRadius: 999,
              background: "#FEF2F2",
              color: "#D70018",
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.03em",
              marginBottom: 12,
            }}
          >
            {data.badge}
          </span>
          <h1 style={{ margin: "0 0 10px", fontSize: 28, lineHeight: 1.3, color: "#1A1A1A" }}>
            {data.title}
          </h1>
          <p style={{ margin: "0 0 28px", fontSize: 15, color: "#4B5563", lineHeight: 1.6 }}>
            {data.subtitle}
          </p>

          <div style={{ display: "grid", gap: 22 }}>
            {data.sections.map((sec) => (
              <section
                key={sec.heading}
                style={{
                  padding: "18px 20px",
                  borderRadius: 10,
                  background: "#F9FAFB",
                  border: "1px solid #EEF0F3",
                }}
              >
                <h2 style={{ margin: "0 0 10px", fontSize: 17, color: "#1A1A1A" }}>{sec.heading}</h2>
                <ul style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 8, color: "#374151", lineHeight: 1.6 }}>
                  {sec.body.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 28 }}>
            {data.ctas.map((cta) => (
              <Link
                key={cta.to + cta.label}
                to={cta.to}
                style={
                  cta.primary
                    ? {
                        display: "inline-flex",
                        alignItems: "center",
                        padding: "11px 20px",
                        borderRadius: 8,
                        background: "#D70018",
                        color: "#FFFFFF",
                        fontWeight: 700,
                        textDecoration: "none",
                      }
                    : {
                        display: "inline-flex",
                        alignItems: "center",
                        padding: "11px 20px",
                        borderRadius: 8,
                        background: "#FFFFFF",
                        color: "#1A1A1A",
                        border: "1px solid #D1D5DB",
                        fontWeight: 600,
                        textDecoration: "none",
                      }
                }
              >
                {cta.label}
              </Link>
            ))}
          </div>
        </article>
      </div>
    </div>
  );
}
