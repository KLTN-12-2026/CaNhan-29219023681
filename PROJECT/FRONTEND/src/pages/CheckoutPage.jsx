import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useCart } from "../context/CartContext.jsx";
import { formatPrice, readStorage, writeStorage } from "../utils/format.js";
import { createOrder, isApiConfigured } from "../services/api.js";

export function CheckoutPage() {
  const { items, subtotal, discount, total, promotion, clearCart, removePromotion } = useCart();
  const navigate = useNavigate();
  const [payment, setPayment] = useState("cod");
  const [error, setError] = useState("");
  const [checkoutCompleted, setCheckoutCompleted] = useState(false);

  if (!items.length && !checkoutCompleted) return <Navigate to="/cart" replace />;
  const shipping = subtotal >= 2000000 ? 0 : 30000;

  async function submitOrder(event) {
    event.preventDefault();
    setError("");
    const formData = new FormData(event.currentTarget);
    const customer = Object.fromEntries(formData.entries());
    if (!customer.fullName || !customer.phone || !customer.address) {
      setError("Vui lòng điền đầy đủ họ tên, số điện thoại và địa chỉ nhận hàng.");
      return;
    }

    try {
      let apiOrder = null;
      if (isApiConfigured()) {
        apiOrder = await createOrder({
          customerName: customer.fullName,
          phone: customer.phone,
          email: customer.email || null,
          address: customer.address,
          note: customer.note || null,
          paymentMethod: payment,
          promotionCode: promotion?.code || null,
          items: items.map(({ product, quantity }) => ({ productId: product.id, quantity })),
        });
      }
      const orders = readStorage("nova-orders", []);
      const order = {
        id: apiOrder?.id || `NV${Date.now().toString().slice(-8)}`,
        createdAt: new Date().toISOString(),
        status: apiOrder?.status || "Chờ xác nhận",
        customer,
        payment,
        items,
        promotionCode: promotion?.code || null,
        discountAmount: apiOrder?.discountAmount ?? discount,
        total: apiOrder?.total ?? total + shipping,
      };
      writeStorage("nova-orders", [order, ...orders]);
      setCheckoutCompleted(true);
      navigate(`/orders?placed=${order.id}`);
      clearCart();
      removePromotion();
    } catch (submitError) {
      console.error("Không thể tạo đơn hàng.", submitError);
      setError(submitError.message || "Có lỗi khi tạo đơn hàng. Vui lòng thử lại.");
    }
  }

  return (
    <div className="container page-wrap">
      <div className="breadcrumbs"><Link to="/">Trang chủ</Link><span>/</span><Link to="/cart">Giỏ hàng</Link><span>/</span><span>Thanh toán</span></div>
      <div className="page-title"><div><span className="section-kicker">HOÀN TẤT ĐƠN HÀNG</span><h1>Thanh toán</h1></div><div className="checkout-progress"><b>1</b> Giỏ hàng <i /> <b className="current">2</b> Giao hàng <i /> <b>3</b> Hoàn tất</div></div>
      <form className="checkout-layout" onSubmit={submitOrder}>
        <section className="checkout-form">
          <div className="checkout-card"><h2>Thông tin nhận hàng</h2><p>Nhập thông tin để NOVA PC giao hàng đến bạn.</p>
            <div className="form-grid">
              <label>Họ và tên <em>*</em><input name="fullName" required placeholder="Nguyễn Văn A" autoComplete="name" /></label>
              <label>Số điện thoại <em>*</em><input name="phone" required type="tel" placeholder="09xx xxx xxx" autoComplete="tel" /></label>
              <label className="span-two">Email <input name="email" type="email" placeholder="email@example.com" autoComplete="email" /></label>
              <label className="span-two">Địa chỉ giao hàng <em>*</em><input name="address" required placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành" autoComplete="street-address" /></label>
              <label className="span-two">Ghi chú đơn hàng <textarea name="note" rows="3" placeholder="Lưu ý khi giao hàng (nếu có)" /></label>
            </div>
          </div>
          <div className="checkout-card"><h2>Phương thức thanh toán</h2>
            <label className={`payment-option ${payment === "cod" ? "selected" : ""}`}><input type="radio" name="payment" value="cod" checked={payment === "cod"} onChange={() => setPayment("cod")} /><span className="payment-symbol">₫</span><span><strong>Thanh toán khi nhận hàng (COD)</strong><small>Thanh toán tiền mặt cho nhân viên giao hàng</small></span><i /></label>
            <label className={`payment-option ${payment === "bank" ? "selected" : ""}`}><input type="radio" name="payment" value="bank" checked={payment === "bank"} onChange={() => setPayment("bank")} /><span className="payment-symbol">▤</span><span><strong>Chuyển khoản ngân hàng</strong><small>Thông tin chuyển khoản sẽ được gửi sau khi đặt hàng</small></span><i /></label>
          </div>
          {error && <div className="form-error" role="alert">{error}</div>}
        </section>
        <aside className="order-summary checkout-summary"><h2>Đơn hàng của bạn</h2>
          {items.map(({ product, quantity }) => <div className="checkout-product" key={product.id}><img src={product.image} alt="" /><span><strong>{product.name}</strong><small>Số lượng: {quantity}</small></span><b>{formatPrice(product.price * quantity)}</b></div>)}
          <div><span>Tạm tính</span><strong>{formatPrice(subtotal)}</strong></div>{promotion && <div className="discount-row"><span>Ưu đãi {promotion.code}</span><strong>−{formatPrice(discount)}</strong></div>}<div><span>Vận chuyển</span><strong>{shipping ? formatPrice(shipping) : "Miễn phí"}</strong></div><div className="summary-total"><span>Tổng thanh toán</span><strong>{formatPrice(total + shipping)}</strong></div>
          <button type="submit" className="button-primary summary-checkout">Đặt hàng ngay →</button><small className="terms-note">Bằng việc đặt hàng, bạn đồng ý với chính sách mua hàng của NOVA PC.</small>
        </aside>
      </form>
    </div>
  );
}
