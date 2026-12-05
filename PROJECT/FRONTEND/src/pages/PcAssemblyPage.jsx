import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { buildParts } from "@catalog/products.js";
import { useCart } from "../context/CartContext.jsx";
import { createAssemblyRequest, isApiConfigured } from "../services/api.js";
import { formatPrice, readStorage, writeStorage } from "../utils/format.js";

const servicePlans = [
  {
    id: "standard",
    title: "Lắp ráp tiêu chuẩn",
    price: 499000,
    description: "Lắp linh kiện, đi dây gọn, kiểm tra khởi động và bàn giao.",
    features: ["Lắp ráp theo cấu hình", "Đi dây gọn gàng", "Kiểm tra POST & nhiệt độ", "Vệ sinh trước khi bàn giao"],
  },
  {
    id: "stress-test",
    title: "Lắp ráp & kiểm tra chuyên sâu",
    price: 899000,
    description: "Bao gồm lắp ráp tiêu chuẩn và chạy kiểm tra độ ổn định trước khi giao.",
    features: ["Toàn bộ gói tiêu chuẩn", "Stress test CPU & GPU", "Kiểm tra độ ổn định hệ thống", "Gửi kết quả kiểm tra"],
  },
];

const assemblyStages = [
  ["01", "Gửi cấu hình", "Chọn cấu hình đã build hoặc mô tả nhu cầu."],
  ["02", "Kỹ thuật xác nhận", "PCSTORE kiểm tra linh kiện và thời gian dự kiến."],
  ["03", "Lắp ráp & kiểm tra", "Đi dây gọn, kiểm tra nhiệt độ theo gói dịch vụ."],
  ["04", "Bàn giao an tâm", "Nhận máy cùng biên bản kiểm tra và bảo hành."],
];

export function PcAssemblyPage() {
  const apiEnabled = isApiConfigured();
  const signedIn = Boolean(sessionStorage.getItem("nova-auth-user"));
  const [build] = useState(() => readStorage("pcstore-builder-parts", readStorage("nova-build", {})));
  const [serviceLevel, setServiceLevel] = useState("standard");
  const [error, setError] = useState("");
  const [requestNumber, setRequestNumber] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { items } = useCart();
  const parts = useMemo(() => buildParts.map((part) => build[part.type]).filter(Boolean), [build]);
  const selectedProducts = [...new Map((parts.length ? parts : items.map((item) => item.product))
    .map((product) => [product.id, product])).values()];
  const plan = servicePlans.find((item) => item.id === serviceLevel);
  const partsEstimate = selectedProducts.reduce((total, product) => total + product.price, 0);
  const freeAssemblyPromotionActive = Date.now() <= new Date("2026-12-31T23:59:59+07:00").getTime();
  const freeAssembly = freeAssemblyPromotionActive && partsEstimate >= 20000000;
  const serviceFee = selectedProducts.length
    ? (freeAssembly ? Math.max(0, plan.price - servicePlans[0].price) : plan.price)
    : null;

  async function submitRequest(event) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);
    const formData = new FormData(event.currentTarget);
    const request = {
      customerName: String(formData.get("customerName") || "").trim(),
      phone: String(formData.get("phone") || "").trim(),
      email: String(formData.get("email") || "").trim(),
      serviceLevel,
      productIds: selectedProducts.map((product) => product.id),
      notes: String(formData.get("notes") || "").trim(),
    };

    try {
      const apiResult = apiEnabled ? await createAssemblyRequest(request) : null;
      const inquiry = {
        ...request,
        id: apiResult?.id || `NVBUILD${Date.now().toString().slice(-7)}`,
        status: apiResult?.status || "Chờ tư vấn",
        partsEstimate: apiResult?.partsEstimate ?? partsEstimate,
        serviceFee: apiResult?.serviceFee ?? serviceFee ?? plan.price,
        createdAt: apiResult?.createdAt || new Date().toISOString(),
      };
      if (!apiEnabled) {
        const previous = readStorage("nova-assembly-requests", []);
        writeStorage("nova-assembly-requests", [inquiry, ...previous]);
      }
      setRequestNumber(inquiry.id);
    } catch (submitError) {
      console.error("Không thể gửi yêu cầu lắp ráp PC.", submitError);
      setError(submitError.message || "Chưa gửi được yêu cầu. Vui lòng thử lại.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="container page-wrap assembly-page">
      <div className="breadcrumbs"><Link to="/">Trang chủ</Link><span>/</span><span>Dịch vụ lắp ráp PC</span></div>
      <section className="assembly-hero">
        <div className="assembly-hero-copy"><span className="builder-label">PCSTORE BUILD CARE · LẮP RÁP TẬN TÂM</span><h1>Linh kiện bạn chọn.<br /><span>Chuyên gia hoàn thiện.</span></h1><p>Lắp ráp chỉn chu, đi dây gọn gàng và kiểm tra hoạt động trước khi bàn giao.</p><a href="#booking" className="button-primary">Nhận tư vấn lắp ráp ↓</a><div className="assembly-hero-points"><span>✓ Kỹ thuật viên chuyên trách</span><span>✓ Báo phí trước khi thực hiện</span></div></div>
        <div className="assembly-pc-visual"><img src="https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&w=900&q=85" alt="Bộ PC gaming lắp ráp hoàn chỉnh" /><span>BUILD CLEAN<br /><b>PLAY CONFIDENT</b></span></div>
      </section>
      <div className="assembly-advantages"><div><b>01</b><span><strong>Lắp ráp theo cấu hình</strong><small>Kiểm tra socket và kết nối cơ bản</small></span></div><div><b>02</b><span><strong>Đi dây gọn gàng</strong><small>Tối ưu luồng gió trong thùng máy</small></span></div><div><b>03</b><span><strong>Kiểm tra trước bàn giao</strong><small>Kiểm tra khởi động và nhiệt độ</small></span></div></div>
      <section className="assembly-plans">
        <div className="section-heading"><div><span className="section-kicker">CHỌN MỨC KIỂM TRA</span><h2>Gói dịch vụ lắp ráp</h2></div>{freeAssemblyPromotionActive && <span className="assembly-promo-label">Đơn linh kiện từ 20 triệu · Miễn phí lắp ráp tiêu chuẩn đến 31/12/2026</span>}</div>
        <div className="assembly-plan-grid">{servicePlans.map((item) => <button key={item.id} type="button" className={`assembly-plan ${serviceLevel === item.id ? "selected" : ""}`} onClick={() => setServiceLevel(item.id)}><span className="assembly-plan-heading"><span><small>PCSTORE BUILD CARE</small><strong>{item.title}</strong></span><i>{serviceLevel === item.id ? "✓" : "+"}</i></span><span className="assembly-plan-price">{formatPrice(item.price)}<small> / dịch vụ</small></span><p>{item.description}</p><span className="assembly-plan-features">{item.features.map((feature) => <small key={feature}>✓ {feature}</small>)}</span></button>)}</div>
      </section>
      <section className="assembly-process"><div className="section-heading"><div><span className="section-kicker">TỪ Ý TƯỞNG ĐẾN BỘ MÁY HOÀN CHỈNH</span><h2>Quy trình lắp ráp</h2></div></div><div className="assembly-stage-grid">{assemblyStages.map(([number, title, description]) => <article key={number}><span>{number}</span><strong>{title}</strong><p>{description}</p></article>)}</div></section>
      <section className="assembly-booking" id="booking">
        <div className="assembly-booking-copy"><span className="builder-label">BẮT ĐẦU CÙNG PCSTORE</span><h2>Nhận tư vấn<br /><span>và báo phí rõ ràng</span></h2><p>Gửi cấu hình bạn đã chọn. Kỹ thuật viên sẽ liên hệ xác nhận linh kiện, gói dịch vụ và lịch bàn giao.</p><div className="assembly-contact"><span>☎</span><div><small>Cần hỗ trợ ngay?</small><a href="tel:19006868">1900 6868</a></div></div><Link to="/pc-builder" className="assembly-builder-link">Chưa có cấu hình? Tự build PC trước →</Link></div>
        <div className="assembly-booking-card">
          {requestNumber ? <div className="assembly-success"><span>✓</span><h3>{apiEnabled ? "Đã nhận yêu cầu lắp ráp" : "Đã lưu yêu cầu demo"}</h3><p>Mã yêu cầu <strong>{requestNumber}</strong>. {apiEnabled ? "Đội ngũ PCSTORE sẽ liên hệ xác nhận cấu hình và chi phí trước khi thực hiện." : "Yêu cầu được lưu trên trình duyệt này."}</p>{(!apiEnabled || signedIn) && <Link to="/assembly-requests">Xem yêu cầu của tôi →</Link>}<button type="button" onClick={() => setRequestNumber("")}>Gửi yêu cầu khác</button></div> : <><div className="assembly-form-heading"><span>GỬI YÊU CẦU LẮP RÁP</span><small>* Thông tin bắt buộc</small></div>
            {selectedProducts.length ? <div className="assembly-selected-build"><div><strong>{parts.length ? "Cấu hình PC Builder của bạn" : "Sản phẩm trong giỏ hàng"}</strong><span>{selectedProducts.length} linh kiện · {formatPrice(partsEstimate)}</span></div><div>{selectedProducts.slice(0, 4).map((product) => <img src={product.image} alt={product.name} title={product.name} key={product.id} />)}{selectedProducts.length > 4 && <i>+{selectedProducts.length - 4}</i>}</div></div> : <div className="assembly-selected-build no-build"><strong>Bạn chưa có cấu hình</strong><span>Vẫn có thể gửi yêu cầu để được tư vấn build theo ngân sách.</span><Link to="/pc-builder">Chọn linh kiện →</Link></div>}
            <div className="assembly-estimate"><span>Phí dịch vụ dự kiến</span><strong>{serviceFee === null ? `${formatPrice(plan.price)} · báo sau khi tư vấn` : freeAssembly && serviceLevel === "standard" ? "Miễn phí lắp ráp tiêu chuẩn" : freeAssembly ? formatPrice(serviceFee) : formatPrice(serviceFee)}</strong></div>
            <form className="assembly-form" onSubmit={submitRequest}><label>Họ tên <em>*</em><input name="customerName" autoComplete="name" required maxLength="150" placeholder="Nguyễn Văn A" /></label><label>Số điện thoại <em>*</em><input name="phone" type="tel" autoComplete="tel" required maxLength="30" placeholder="09xx xxx xxx" /></label><label>Email<input name="email" type="email" autoComplete="email" maxLength="254" placeholder="email@example.com" /></label><label>Ghi chú cấu hình<textarea name="notes" rows="3" maxLength="1000" placeholder="Ngân sách, mục đích sử dụng hoặc linh kiện bạn đã có..." /></label>{error && <div className="form-error" role="alert">{error}</div>}<button type="submit" className="button-primary" disabled={isSubmitting}>{isSubmitting ? "Đang gửi yêu cầu..." : "Đặt lịch tư vấn lắp ráp →"}</button><small>Chưa phát sinh thanh toán. PCSTORE xác nhận báo phí trước khi lắp ráp.</small></form>
          </>}
        </div>
      </section>
      <section className="assembly-faq"><h2>Khách hàng thường hỏi</h2><details><summary>Tôi có thể mang linh kiện đã mua ở nơi khác đến lắp không?</summary><p>Có. Ghi rõ các linh kiện bạn đã có trong ghi chú; kỹ thuật viên sẽ kiểm tra khả năng tương thích và tình trạng trước khi nhận lắp ráp.</p></details><details><summary>Phí lắp ráp có được báo trước không?</summary><p>Có. Đây là yêu cầu tư vấn, PCSTORE sẽ xác nhận cấu hình và báo phí trước khi thực hiện. Bạn không phải thanh toán khi gửi yêu cầu.</p></details><details><summary>Lắp ráp tiêu chuẩn đã bao gồm kiểm tra máy chưa?</summary><p>Gói tiêu chuẩn bao gồm lắp ráp, đi dây gọn và kiểm tra khởi động cơ bản. Gói chuyên sâu bổ sung kiểm tra tải CPU/GPU và gửi kết quả.</p></details></section>
    </div>
  );
}
