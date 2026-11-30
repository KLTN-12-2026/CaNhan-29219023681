import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { useCart } from "../context/CartContext.jsx";
import { formatPrice, readStorage, writeStorage } from "../utils/format.js";
import { createOrder, fetchUserAddresses, isApiConfigured, validatePromotion } from "../services/api.js";
import { calculateDiscount, promotions } from "@catalog/promotions.js";

function addressText(address) {
  return [address.addressDetail || [address.street, address.ward].filter(Boolean).join(", "), address.district, address.province]
    .filter(Boolean).join(", ");
}

export function CheckoutPage() {
  const { items: cartItems, subtractItems, removePromotion } = useCart();
  const selectedIds = useLocation().state?.selectedIds;
  const items = Array.isArray(selectedIds)
    ? cartItems.filter(({ product }) => selectedIds.includes(product.id))
    : cartItems;
  const subtotal = items.reduce((total, { product, quantity }) => total + product.price * quantity, 0);
  const [searchParams] = useSearchParams();
  const placedOrderId = searchParams.get("placed");
  const apiEnabled = isApiConfigured();
  const [savedAddresses, setSavedAddresses] = useState(() =>
    apiEnabled ? [] : readStorage("nova-addresses", []),
  );
  const [addressError, setAddressError] = useState("");
  const [selectedAddressId, setSelectedAddressId] = useState("");
  const [addressModalOpen, setAddressModalOpen] = useState(false);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [addressDetail, setAddressDetail] = useState("");
  const [orderNote, setOrderNote] = useState("");
  const [formErrors, setFormErrors] = useState({});
  const editedRecipient = useRef(false);

  function useAddress(address) {
    setSelectedAddressId(address.id);
    setFullName(address.recipientName);
    setPhone(address.phone);
    setAddressDetail(addressText(address));
    setFormErrors({});
  }

  useEffect(() => {
    let active = true;
    const loadAddresses = apiEnabled ? fetchUserAddresses() : Promise.resolve(readStorage("nova-addresses", []));
    loadAddresses.then((addresses) => {
      if (!active) return;
      setSavedAddresses(addresses);
      const preferred = addresses.find((address) => address.isDefault) || addresses[0];
      if (preferred && !editedRecipient.current) useAddress(preferred);
    }).catch((error) => {
      if (active) setAddressError(error.message);
    });
    return () => { active = false; };
  }, [apiEnabled]);

  const [deliveryType, setDeliveryType] = useState("home");
  const [shippingMethod, setShippingMethod] = useState("standard");
  const [voucherCode, setVoucherCode] = useState("");
  const [appliedVoucher, setAppliedVoucher] = useState(null);
  const [voucherError, setVoucherError] = useState("");
  const [checkingVoucher, setCheckingVoucher] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [placedOrder, setPlacedOrder] = useState(null);
  const submitting = useRef(false);
  const lastRequest = useRef(null);

  const shippingFee = deliveryType === "showroom" ? 0 : shippingMethod === "express" ? 90000 : 45000;
  const activeVoucher = appliedVoucher?.subtotal === subtotal ? appliedVoucher : null;
  const voucherDiscount = activeVoucher?.discountAmount || 0;
  const grandTotal = subtotal + shippingFee - voucherDiscount;
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);

  async function applyVoucherSubmit() {
    setVoucherError("");
    const code = voucherCode.trim().toUpperCase();
    if (!code) {
      setVoucherError("Vui lòng nhập mã giảm giá.");
      return;
    }
    setCheckingVoucher(true);
    try {
      const discountAmount = apiEnabled
        ? (await validatePromotion({ code, subtotal })).discountAmount
        : calculateDiscount(promotions.find((promotion) => promotion.code === code), subtotal);
      if (!discountAmount) throw new Error("Mã giảm giá đã hết hạn hoặc đơn hàng chưa đủ điều kiện.");
      setAppliedVoucher({ code, discountAmount, subtotal });
    } catch (error) {
      setVoucherError(error.message);
    } finally {
      setCheckingVoucher(false);
    }
  }

  function removeVoucher() {
    setAppliedVoucher(null);
    setVoucherCode("");
    setVoucherError("");
  }

  async function handleConfirmOrder(event) {
    event.preventDefault();
    if (!items.length || submitting.current || checkingVoucher) return;
    const errors = {};
    const normalizedPhone = phone.trim().replace(/\s+/g, "");
    if (!fullName.trim()) errors.fullName = "Vui lòng nhập họ tên người nhận.";
    if (!/^0\d{9,10}$/.test(normalizedPhone)) errors.phone = "Vui lòng nhập số điện thoại hợp lệ (10–11 số).";
    if (deliveryType === "home" && !addressDetail.trim()) {
      errors.addressDetail = "Vui lòng nhập địa chỉ giao hàng chi tiết.";
    }
    setFormErrors(errors);
    setOrderError("");
    if (Object.keys(errors).length) return;

    const request = {
      customerName: fullName.trim(),
      phone: normalizedPhone,
      address: deliveryType === "showroom" ? "Nhận tại showroom PCSTORE" : addressDetail.trim(),
      note: orderNote.trim(),
      shippingMethod: deliveryType === "showroom" ? "showroom" : shippingMethod,
      paymentMethod: "cod",
      promotionCode: activeVoucher?.code || null,
      items: items.map(({ product, quantity }) => ({ productId: product.id, quantity })),
    };
    submitting.current = true;
    setIsSubmitting(true);
    try {
      if (apiEnabled) {
        const signature = JSON.stringify(request);
        if (lastRequest.current?.signature !== signature) {
          lastRequest.current = { signature, id: crypto.randomUUID() };
        }
        const result = await createOrder({ ...request, requestId: lastRequest.current.id });
        setPlacedOrder({ ...result, customer: { fullName: request.customerName, phone: request.phone, address: request.address } });
      } else {
        const id = `ORD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
        const demoOrder = {
          id,
          orderCode: `#${id}`,
          status: "Chờ xác nhận",
          createdAt: new Date().toISOString(),
          total: grandTotal,
          shippingFee,
          discountAmount: voucherDiscount,
          promotionCode: request.promotionCode,
          paymentMethod: request.paymentMethod,
          customer: { fullName: request.customerName, phone: request.phone, address: request.address, note: request.note },
          items,
        };
        writeStorage("nova-orders", [demoOrder, ...readStorage("nova-orders", [])]);
        setPlacedOrder(demoOrder);
      }
      subtractItems(request.items);
      removePromotion();
    } catch (error) {
      setOrderError(error.message || "Không thể đặt hàng. Vui lòng thử lại.");
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  }

  if (placedOrderId && apiEnabled) {
    return <Navigate to={`/orders/${encodeURIComponent(placedOrderId)}`} replace />;
  }

  const displayOrder = placedOrder || (!apiEnabled && placedOrderId
    ? readStorage("nova-orders", []).find((order) => order.id === placedOrderId)
    : null);
  if (displayOrder) {
    return (
      <div className="p7-page">
        <div className="p1-container">
          {/* Stepper: All 3 Done/Active */}
          <div className="p7-stepper" aria-label="Tiến trình đặt hàng">
            <div className="p7-step is-done">
              <span className="p7-step-dot">✓</span>
              <span>Giỏ hàng</span>
            </div>
            <span className="p7-step-line is-done" />
            <div className="p7-step is-done">
              <span className="p7-step-dot">✓</span>
              <span>Thông tin &amp; Thanh toán</span>
            </div>
            <span className="p7-step-line is-done" />
            <div className="p7-step is-active">
              <span className="p7-step-dot">3</span>
              <strong>Hoàn tất đơn hàng</strong>
            </div>
          </div>

          <section className="p7-success-card">
            <div className="p7-success-tick" aria-hidden="true">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>

            <h1>{apiEnabled ? "Đặt hàng thành công!" : "Đã lưu đơn hàng demo"}</h1>
            <p className="p7-success-code">
              Mã đơn hàng: <strong>{displayOrder.orderCode || displayOrder.id}</strong>
            </p>
            <span className="p7-success-status">
              Trạng thái: {displayOrder.status || "Chờ xác nhận"}
            </span>

            {/* Order Info Summary */}
            <div className="p7-success-info-box">
              <div>
                <span>Người nhận:</span>
                <strong>
                  {displayOrder.customer?.fullName || "Khách hàng"} — {displayOrder.customer?.phone || ""}
                </strong>
              </div>
              <div>
                <span>Địa chỉ:</span>
                <strong>{displayOrder.customer?.address || "Nhận tại showroom PCSTORE"}</strong>
              </div>
              <div>
                <span>Tổng thanh toán:</span>
                <strong className="p7-success-total">{formatPrice(displayOrder.total || 0)}</strong>
              </div>
            </div>

            <div className="p7-success-actions">
              <Link to={apiEnabled ? `/orders/${displayOrder.id}` : "/orders"} className="p7-btn-primary">
                {apiEnabled ? "Xem chi tiết đơn hàng" : "Xem đơn hàng"}
              </Link>
              <Link to="/" className="p7-btn-neutral">
                Về trang chủ
              </Link>
            </div>
          </section>
        </div>
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="p7-page">
        <div className="p1-container">
          <section className="p7-success-card">
            <h1>Giỏ hàng đang trống</h1>
            <Link to="/products" className="p7-btn-primary">Xem sản phẩm</Link>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="p7-page">
      <div className="p1-container">
        {/* Breadcrumb */}
        <nav className="p4-breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Trang chủ</Link>
          <span>/</span>
          <Link to="/cart">Giỏ hàng</Link>
          <span>/</span>
          <span className="is-current">Thanh toán</span>
        </nav>

        {/* 3-Step Checkout Stepper */}
        <div className="p7-stepper" aria-label="Tiến trình đặt hàng">
          <Link to="/cart" className="p7-step is-done">
            <span className="p7-step-dot">✓</span>
            <span>Giỏ hàng</span>
          </Link>
          <span className="p7-step-line is-done" />
          <div className="p7-step is-active">
            <span className="p7-step-dot">2</span>
            <strong>Thông tin &amp; Thanh toán</strong>
          </div>
          <span className="p7-step-line" />
          <div className="p7-step">
            <span className="p7-step-dot">3</span>
            <span>Hoàn tất đơn hàng</span>
          </div>
        </div>

        {/* 12-Column Checkout Grid (8 cols Left / 4 cols Right Sticky) */}
        <form className="p7-main-grid" onSubmit={handleConfirmOrder} noValidate>
          {/* Left Column (8 Cols) */}
          <div className="p7-left-col">
            {/* Card 1: Thông tin giao hàng */}
            <section className="p7-form-card">
              <div className="p7-card-head">
                <div className="p7-card-title">
                  <span className="p1-title-bar" />
                  <h2>THÔNG TIN GIAO HÀNG</h2>
                </div>
                <button
                  type="button"
                  className="p7-change-addr-btn"
                  onClick={() => setAddressModalOpen(true)}
                >
                  📍 Chọn địa chỉ đã lưu
                </button>
              </div>

              <div className="p7-form-grid-2">
                <div className={`p7-field ${formErrors.fullName ? "is-invalid" : ""}`}>
                  <label htmlFor="chk-fullname">Họ và tên người nhận *</label>
                  <input
                    id="chk-fullname"
                    name="fullName"
                    maxLength={150}
                    autoComplete="name"
                    type="text"
                    placeholder="Nguyễn Văn A"
                    value={fullName}
                    onChange={(e) => {
                      editedRecipient.current = true;
                      setFullName(e.target.value);
                      if (formErrors.fullName) setFormErrors((prev) => ({ ...prev, fullName: "" }));
                    }}
                  />
                  {formErrors.fullName && <small className="p2-field-error">{formErrors.fullName}</small>}
                </div>

                <div className={`p7-field ${formErrors.phone ? "is-invalid" : ""}`}>
                  <label htmlFor="chk-phone">Số điện thoại *</label>
                  <input
                    id="chk-phone"
                    name="phone"
                    maxLength={30}
                    autoComplete="tel"
                    type="tel"
                    placeholder="09xx xxx xxx"
                    value={phone}
                    onChange={(e) => {
                      editedRecipient.current = true;
                      setPhone(e.target.value);
                      if (formErrors.phone) setFormErrors((prev) => ({ ...prev, phone: "" }));
                    }}
                  />
                  {formErrors.phone && <small className="p2-field-error">{formErrors.phone}</small>}
                </div>

                {deliveryType === "home" && <div className={`p7-field is-full ${formErrors.addressDetail ? "is-invalid" : ""}`}>
                  <label htmlFor="chk-address">Địa chỉ nhận hàng chi tiết *</label>
                  <input
                    id="chk-address"
                    name="address"
                    maxLength={500}
                    autoComplete="street-address"
                    type="text"
                    placeholder="Số nhà, tên đường, Phường/Xã, Quận/Huyện, Tỉnh/Thành phố"
                    value={addressDetail}
                    onChange={(e) => {
                      editedRecipient.current = true;
                      setAddressDetail(e.target.value);
                      if (formErrors.addressDetail) setFormErrors((prev) => ({ ...prev, addressDetail: "" }));
                    }}
                  />
                  {formErrors.addressDetail && <small className="p2-field-error">{formErrors.addressDetail}</small>}
                </div>}

                <div className="p7-field is-full">
                  <label htmlFor="chk-note">Ghi chú đơn hàng (tùy chọn)</label>
                  <input
                    id="chk-note"
                    name="note"
                    maxLength={1000}
                    type="text"
                    placeholder="VD: Giao giờ hành chính, xuất hóa đơn VAT công ty..."
                    value={orderNote}
                    onChange={(e) => setOrderNote(e.target.value)}
                  />
                </div>
              </div>
            </section>

            {/* Card 2: Phương thức giao hàng */}
            <section className="p7-form-card">
              <div className="p7-card-head">
                <div className="p7-card-title">
                  <span className="p1-title-bar" />
                  <h2>PHƯƠNG THỨC GIAO HÀNG</h2>
                </div>
              </div>

              <div className="p7-radio-grid-2">
                <label className={`p7-radio-card ${deliveryType === "home" ? "is-selected" : ""}`}>
                  <input
                    type="radio"
                    name="deliveryType"
                    value="home"
                    checked={deliveryType === "home"}
                    onChange={() => setDeliveryType("home")}
                  />
                  <div>
                    <strong>🚚 Giao hàng tận nơi</strong>
                    <small>Chuyển phát nhanh hoặc giao hỏa tốc nội thành</small>
                  </div>
                </label>

                <label className={`p7-radio-card ${deliveryType === "showroom" ? "is-selected" : ""}`}>
                  <input
                    type="radio"
                    name="deliveryType"
                    value="showroom"
                    checked={deliveryType === "showroom"}
                    onChange={() => setDeliveryType("showroom")}
                  />
                  <div>
                    <strong>🏪 Nhận tại showroom PCSTORE</strong>
                    <small>Miễn phí · Kiểm tra &amp; test máy trực tiếp</small>
                  </div>
                </label>
              </div>

              {deliveryType === "home" && (
                <div className="p7-radio-stack" style={{ marginTop: "12px" }}>
                  <label className={`p7-radio-card ${shippingMethod === "standard" ? "is-selected" : ""}`}>
                    <input
                      type="radio"
                      name="shippingMethod"
                      value="standard"
                      checked={shippingMethod === "standard"}
                      onChange={() => setShippingMethod("standard")}
                    />
                    <div className="p7-radio-grow">
                      <strong>Giao hàng tiêu chuẩn</strong>
                      <small>Dự kiến giao trong 2–3 ngày làm việc</small>
                    </div>
                    <strong className="p7-radio-fee">45.000đ</strong>
                  </label>

                  <label className={`p7-radio-card ${shippingMethod === "express" ? "is-selected" : ""}`}>
                    <input
                      type="radio"
                      name="shippingMethod"
                      value="express"
                      checked={shippingMethod === "express"}
                      onChange={() => setShippingMethod("express")}
                    />
                    <div className="p7-radio-grow">
                      <strong>Giao hàng hỏa tốc</strong>
                      <small>Nhân viên sẽ xác nhận thời gian giao hàng</small>
                    </div>
                    <strong className="p7-radio-fee">90.000đ</strong>
                  </label>
                </div>
              )}
            </section>

            {/* Card 3: Phương thức thanh toán */}
            <section className="p7-form-card">
              <div className="p7-card-head">
                <div className="p7-card-title">
                  <span className="p1-title-bar" />
                  <h2>PHƯƠNG THỨC THANH TOÁN</h2>
                </div>
              </div>

              <div className="p7-radio-card is-selected">
                <span className="p7-pay-icon" aria-hidden="true">💵</span>
                <div className="p7-radio-grow">
                  <strong>{deliveryType === "showroom" ? "Thanh toán tại showroom" : "Thanh toán khi nhận hàng (COD)"}</strong>
                </div>
              </div>
            </section>
          </div>

          {/* Right Column (4 Cols Sticky Summary) */}
          <aside className="p7-right-col">
            <div className="p7-summary-card">
              <div className="p7-summary-top-row">
                <h2>ĐƠN HÀNG CỦA BẠN ({totalCount})</h2>
                <Link to="/cart" className="p7-edit-cart-link">Sửa</Link>
              </div>

              {/* Compact Items List */}
              <div className="p7-mini-items">
                {items.map(({ product, quantity }) => (
                  <div key={product.id} className="p7-mini-item">
                    <div className="p7-mini-thumb">
                      <img src={product.image} alt={product.name} />
                      <span className="p7-mini-qty">{quantity}</span>
                    </div>
                    <div className="p7-mini-name">{product.name}</div>
                    <strong className="p7-mini-price">
                      {formatPrice(product.price * quantity)}
                    </strong>
                  </div>
                ))}
              </div>

              <div className="p7-dashed-divider" />

              {/* Voucher Input */}
              <div className="p7-voucher-box">
                <div className="p7-voucher-row">
                  <input
                    id="checkout-voucher-input"
                    type="text"
                    value={voucherCode}
                    placeholder="Nhập mã giảm giá (VD: NOVA500)"
                    aria-label="Mã giảm giá"
                    disabled={checkingVoucher || isSubmitting}
                    onChange={(e) => setVoucherCode(e.target.value)}
                  />
                  <button type="button" disabled={checkingVoucher || isSubmitting} onClick={applyVoucherSubmit}>
                    {checkingVoucher ? "Đang kiểm tra..." : "Áp dụng"}
                  </button>
                </div>
                {activeVoucher && (
                  <div className="p7-voucher-ok">
                    <span>✓ {activeVoucher.code} giảm {formatPrice(voucherDiscount)}</span>
                    <button type="button" onClick={removeVoucher} aria-label="Gỡ mã">×</button>
                  </div>
                )}
                {voucherError && <small className="p2-field-error" role="alert">{voucherError}</small>}
                {appliedVoucher && !activeVoucher && <small>Giỏ hàng đã thay đổi. Vui lòng áp dụng lại mã.</small>}
              </div>

              <div className="p7-dashed-divider" />

              <div className="p7-summary-lines">
                <div className="p7-summary-line">
                  <span>Tạm tính</span>
                  <strong>{formatPrice(subtotal)}</strong>
                </div>
                <div className="p7-summary-line">
                  <span>Phí vận chuyển</span>
                  <strong>{shippingFee === 0 ? "Miễn phí" : `+${formatPrice(shippingFee)}`}</strong>
                </div>
                {voucherDiscount > 0 && (
                  <div className="p7-summary-line">
                    <span>Giảm giá Voucher</span>
                    <strong className="is-green">-{formatPrice(voucherDiscount)}</strong>
                  </div>
                )}
              </div>

              <div className="p7-dashed-divider" />

              <div className="p7-summary-total">
                <div>
                  <strong>Tổng thanh toán</strong>
                  <small>Đã bao gồm VAT</small>
                </div>
                <strong className="p7-total-price">{formatPrice(grandTotal)}</strong>
              </div>

              {orderError && <p className="p2-field-error" role="alert">{orderError}</p>}
              <button
                type="submit"
                className="p7-checkout-cta"
                disabled={isSubmitting || checkingVoucher}
              >
                {isSubmitting ? "ĐANG XỬ LÝ ĐƠN HÀNG..." : "HOÀN TẤT ĐẶT HÀNG"}
              </button>

              <p className="p7-security-note">
                Kiểm tra lại thông tin nhận hàng trước khi đặt đơn.
              </p>
            </div>
          </aside>
        </form>
      </div>

      {/* Address Switcher Modal */}
      {addressModalOpen && (
        <div className="acct-modal-backdrop" onClick={() => setAddressModalOpen(false)}>
          <div className="acct-modal" onClick={(e) => e.stopPropagation()}>
            <div className="acct-modal-header">
              <div>
                <h3>Chọn địa chỉ nhận hàng</h3>
                <p>Chọn một trong các địa chỉ đã lưu hoặc thiết lập địa chỉ mới</p>
              </div>
              <button
                type="button"
                className="acct-modal-close"
                onClick={() => setAddressModalOpen(false)}
              >
                ×
              </button>
            </div>

            <div className="checkout-modal-address-list">
              {addressError && <p role="alert">{addressError}</p>}
              {!addressError && !savedAddresses.length && <p>Bạn chưa có địa chỉ đã lưu.</p>}
              {savedAddresses.map((addr) => (
                <label
                  key={addr.id}
                  className={`checkout-modal-addr-item ${
                    selectedAddressId === addr.id ? "is-active" : ""
                  }`}
                >
                  <input
                    type="radio"
                    name="chooseAddress"
                    checked={selectedAddressId === addr.id}
                    onChange={() => useAddress(addr)}
                  />
                  <div className="modal-addr-info">
                    <div className="modal-addr-head">
                      <strong>
                        {addr.recipientName} - {addr.phone}
                      </strong>
                      {addr.isDefault && <span className="modal-default-badge">Mặc định</span>}
                    </div>
                    <small>
                      {addressText(addr)}
                    </small>
                  </div>
                </label>
              ))}
            </div>

            <div className="checkout-modal-footer">
              <Link to="/account?tab=addresses&modal=add" className="checkout-modal-add-link">
                + Thêm địa chỉ mới
              </Link>
              <button
                type="button"
                className="acct-dark-btn"
                onClick={() => setAddressModalOpen(false)}
              >
                Xác nhận địa chỉ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
