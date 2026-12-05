import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ProductCard } from "../components/ProductCard.jsx";
import { promotions as demoPromotions } from "@catalog/promotions.js";
import { products } from "@catalog/products.js";
import { fetchPromotions, fetchFeaturedProducts, isApiConfigured } from "../services/api.js";
import { formatPrice } from "../utils/format.js";

export function PromotionsPage() {
  const [activePromotions, setActivePromotions] = useState(isApiConfigured() ? [] : demoPromotions);
  const [catalog, setCatalog] = useState(isApiConfigured() ? [] : products);
  const [copyMessage, setCopyMessage] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [apiMessage, setApiMessage] = useState("");

  useEffect(() => {
    if (!isApiConfigured()) return;
    let active = true;
    fetchFeaturedProducts().then(({ items }) => { if (active) setCatalog(items); }).catch(error => { if (active) setCatalogError(error.message); });
    fetchPromotions()
      .then((result) => {
        if (!active) return;
        const apiPromotions = result.map((promotion) => {
          const demo = demoPromotions.find((item) => item.code === promotion.code);
          return {
            ...demo,
            ...promotion,
            id: demo?.id || promotion.code,
            title: demo?.title || promotion.code,
            eyebrow: demo?.eyebrow || "PCSTORE · DEAL ĐANG DIỄN RA",
            label: demo?.label || "ƯU ĐÃI",
            theme: demo?.theme || "campaign-orange",
            href: demo?.href || "/products",
            type: promotion.discountPercent != null ? "percent" : "amount",
            value: promotion.discountPercent ?? promotion.discountAmount ?? 0,
            maximumDiscountAmount: promotion.maximumDiscountAmount ?? 0,
          };
        });
        setActivePromotions(apiPromotions);
        setApiMessage("");
      })
      .catch((error) => {
        console.error("Không thể tải chương trình ưu đãi.", error);
        if (active) setApiMessage(`${error.message}`);
      });
    return () => { active = false; };
  }, []);

  async function copyCode(code) {
    if (!code) {
      setCopyMessage("Ưu đãi lắp ráp được áp dụng khi gửi yêu cầu, không cần nhập mã.");
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setCopyMessage(`Đã sao chép mã ${code}. Dán mã tại giỏ hàng để sử dụng.`);
    } catch (error) {
      console.error("Không thể sao chép mã ưu đãi.", error);
      setCopyMessage(`Không thể sao chép tự động. Hãy nhập mã ${code} tại giỏ hàng.`);
    }
  }

  return (
    <div className="container page-wrap promotions-page">
      <div className="breadcrumbs"><Link to="/">Trang chủ</Link><span>/</span><span>Khuyến mãi</span></div>
      <section className="promotions-hero">
        <div className="promo-hero-copy"><span className="builder-label">PCSTORE · ƯU ĐÃI ĐANG DIỄN RA</span><h1>Deal tốt cho<br /><span>setup chất</span></h1><p>Săn ưu đãi linh kiện, cấu hình PC và dịch vụ lắp ráp chính hãng.</p><a className="button-primary" href="#deal-list">Khám phá chương trình ↓</a></div>
        <div className="promo-ticket"><span>VOUCHER</span><strong>ƯU ĐÃI<br />PCSTORE</strong></div>
        <div className="promotions-orbit" />
      </section>
      {apiMessage && <div className="api-notice">{apiMessage}</div>}
      {!isApiConfigured() && <div className="api-notice demo-api-notice">Ưu đãi đang dùng dữ liệu demo. Mã giảm giá sẽ được kiểm tra lại tại backend khi kết nối API.</div>}
      <div className="promotion-trust"><span>✓ Mã giảm được kiểm tra theo điều kiện đơn hàng</span><span>♢ Giá trị giảm hiển thị trước khi thanh toán</span><span>⌛ Ưu đãi có thời hạn</span></div>
      <section className="promotion-list-section" id="deal-list">
        <div className="section-heading"><div><span className="section-kicker">CHỌN DEAL PHÙ HỢP</span><h2>Ưu đãi dành cho bạn</h2></div><Link className="text-link" to="/products">Mua sắm ngay →</Link></div>
        <div className="promotion-grid">{activePromotions.map((promotion) => (
          <article className={`promotion-card ${promotion.theme}`} key={promotion.id}>
            <div className="promotion-card-top"><span>{promotion.eyebrow}</span><b>{promotion.label}</b></div>
            <h3>{promotion.title}</h3><p>{promotion.description}</p>
            <div className="promotion-condition"><span>Đơn tối thiểu</span><strong>{formatPrice(promotion.minimumOrderAmount)}</strong></div>
            <div className="promotion-card-actions">
              {promotion.code ? <button className="coupon-code" type="button" onClick={() => copyCode(promotion.code)}><span>MÃ <strong>{promotion.code}</strong></span><i>Sao chép</i></button> : <button className="coupon-code" type="button" onClick={() => copyCode("")}><span>ƯU ĐÃI <strong>LẮP RÁP</strong></span><i>Chi tiết</i></button>}
              <Link to={promotion.href}>Khám phá →</Link>
            </div>
          </article>
        ))}</div>
        {copyMessage && <div className="copy-feedback" role="status">{copyMessage}<button type="button" onClick={() => setCopyMessage("")} aria-label="Đóng">×</button></div>}
      </section>
      <section className="promotion-products">
        <div className="section-heading"><div><span className="section-kicker">ĐANG ĐƯỢC QUAN TÂM</span><h2>Gợi ý săn deal</h2></div><Link className="text-link" to="/products">Xem toàn bộ sản phẩm →</Link></div>
        {catalogError && <p role="alert">{catalogError}</p>}
        <div className="product-grid">{catalog.filter((product) => product.inStock > 0 && product.oldPrice > product.price).slice(0, 4).map((product) => <ProductCard key={product.id} product={product} />)}</div>
      </section>
      <section className="promotion-assembly-cta"><div><span className="builder-label">PCSTORE BUILD CARE</span><h2>Đã chọn đủ linh kiện?<br /><span>Để PCSTORE lắp ráp giúp bạn.</span></h2><p>Đi dây gọn đẹp, kiểm tra nhiệt độ và test máy trước khi bàn giao.</p></div><Link to="/pc-assembly" className="button-primary">Đặt lịch lắp ráp →</Link></section>
    </div>
  );
}
