import { Link } from "react-router-dom";
import { useState } from "react";
import { useCart } from "../context/CartContext.jsx";
import { formatPrice } from "../utils/format.js";
import { promotions } from "../data/promotions.js";
import { isApiConfigured, validatePromotion } from "../services/api.js";

export function CartPage() {
  const { items, subtotal, discount, total, promotion, applyPromotion, removePromotion, updateQuantity, removeItem } = useCart();
  const [code, setCode] = useState(promotion?.code || "");
  const [couponMessage, setCouponMessage] = useState("");
  const [isCheckingCode, setIsCheckingCode] = useState(false);
  const shipping = subtotal >= 2000000 || subtotal === 0 ? 0 : 30000;

  async function checkPromotion(event) {
    event.preventDefault();
    setCouponMessage("");
    const normalizedCode = code.trim().toUpperCase();
    if (!normalizedCode) {
      setCouponMessage("Hãy nhập mã ưu đãi trước khi áp dụng.");
      return;
    }

    setIsCheckingCode(true);
    try {
      if (isApiConfigured()) {
        const result = await validatePromotion({ code: normalizedCode, subtotal });
        const item = result.promotion;
        applyPromotion({
          code: item.code,
          description: item.description,
          type: item.discountPercent != null ? "percent" : "amount",
          value: item.discountPercent ?? item.discountAmount ?? 0,
          minimumOrderAmount: item.minimumOrderAmount,
          maximumDiscountAmount: item.maximumDiscountAmount ?? 0,
        });
      } else {
        const item = promotions.find((candidate) => candidate.code === normalizedCode && candidate.type !== "service");
        if (!item) throw new Error("Mã ưu đãi không hợp lệ hoặc đã hết hạn.");
        if (subtotal < item.minimumOrderAmount) {
          throw new Error(`Đơn hàng cần đạt tối thiểu ${formatPrice(item.minimumOrderAmount)} để dùng mã này.`);
        }
        applyPromotion(item);
      }
      setCouponMessage(`Đã áp dụng mã ${normalizedCode}.`);
    } catch (error) {
      console.error("Không thể áp dụng mã ưu đãi.", error);
      setCouponMessage(error.message || "Không thể áp dụng mã ưu đãi.");
    } finally {
      setIsCheckingCode(false);
    }
  }

  if (!items.length) {
    return <div className="container page-wrap"><div className="empty-cart"><span>🛒</span><h1>Giỏ hàng đang trống</h1><p>Thêm sản phẩm bạn yêu thích và quay lại đây nhé.</p><Link className="button-primary" to="/products">Tiếp tục mua sắm</Link></div></div>;
  }

  return (
    <div className="container page-wrap">
      <div className="breadcrumbs"><Link to="/">Trang chủ</Link><span>/</span><span>Giỏ hàng</span></div>
      <div className="page-title"><div><span className="section-kicker">ĐƠN HÀNG CỦA BẠN</span><h1>Giỏ hàng <small>({items.length} sản phẩm)</small></h1></div><Link to="/products" className="text-link">← Tiếp tục mua sắm</Link></div>
      <div className="cart-layout">
        <section className="cart-list">
          <div className="cart-list-header"><span>Sản phẩm</span><span>Đơn giá</span><span>Số lượng</span><span>Thành tiền</span></div>
          {items.map(({ product, quantity }) => (
            <article className="cart-row" key={product.id}>
              <Link to={`/products/${product.id}`} className="cart-product"><img src={product.image} alt={product.name} /><span><strong>{product.name}</strong><small>{product.category} · Chính hãng</small></span></Link>
              <strong className="cart-price">{formatPrice(product.price)}</strong>
              <div className="quantity-control"><button type="button" onClick={() => updateQuantity(product.id, quantity - 1)} aria-label="Giảm số lượng">−</button><span>{quantity}</span><button type="button" onClick={() => updateQuantity(product.id, quantity + 1)} aria-label="Tăng số lượng">＋</button></div>
              <strong className="cart-total">{formatPrice(product.price * quantity)}</strong>
              <button className="remove-item" type="button" onClick={() => removeItem(product.id)} aria-label={`Xóa ${product.name}`}>×</button>
            </article>
          ))}
          <div className="cart-note">✓ Đơn hàng từ 2.000.000₫ được miễn phí giao hàng</div>
        </section>
        <aside className="order-summary">
          <h2>Tóm tắt đơn hàng</h2>
          <div><span>Tạm tính</span><strong>{formatPrice(subtotal)}</strong></div>
          <form className="coupon-form" onSubmit={checkPromotion}>
            <label htmlFor="cart-coupon">Mã ưu đãi</label>
            <div><input id="cart-coupon" value={code} onChange={(event) => setCode(event.target.value)} placeholder="Nhập mã giảm giá" disabled={Boolean(promotion)} /><button type="submit" disabled={isCheckingCode || Boolean(promotion)}>{isCheckingCode ? "..." : "Áp dụng"}</button></div>
            {couponMessage && <small className={promotion ? "coupon-success" : "coupon-error"} role="status">{couponMessage}</small>}
            {promotion && <button className="coupon-remove" type="button" onClick={() => { removePromotion(); setCode(""); setCouponMessage(""); }}>Gỡ mã ưu đãi</button>}
            {!promotion && <Link className="available-coupons-link" to="/promotions">Xem mã ưu đãi đang có →</Link>}
          </form>
          {promotion && <div className="discount-row"><span>Ưu đãi {promotion.code}</span><strong>−{formatPrice(discount)}</strong></div>}
          <div><span>Phí vận chuyển</span><strong>{shipping === 0 ? "Miễn phí" : formatPrice(shipping)}</strong></div>
          <div className="summary-total"><span>Tổng cộng</span><strong>{formatPrice(total + shipping)}</strong></div>
          <small>Đã bao gồm VAT (nếu có)</small>
          <Link className="button-primary summary-checkout" to="/checkout">Tiến hành thanh toán →</Link>
          <div className="secure-checkout">♢ Thanh toán an toàn · Hỗ trợ đổi trả theo chính sách</div>
        </aside>
      </div>
    </div>
  );
}
