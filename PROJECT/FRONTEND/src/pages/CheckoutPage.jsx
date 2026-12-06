import { GhnAddress } from "../components/GhnAddress.jsx";
import { OrderPayment, onlinePayments } from "../components/OrderPayment.jsx";
import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { useCart } from "../context/CartContext.jsx";
import { formatPrice, readStorage, writeStorage } from "../utils/format.js";
import { quoteGhn, shippingQuote, createOrder, fetchUserAddresses, isApiConfigured, validatePromotion } from "../services/api.js";
import { calculateDiscount, promotions } from "@catalog/promotions.js";

function addressText(address) {
  return [address.addressDetail || [address.street, address.ward].filter(Boolean).join(", "), address.district, address.province]
    .filter(Boolean).join(", ");
}

export function CheckoutPage() {
  const { items: cartItems, subtractItems, removePromotion, flushCart, refreshCart } = useCart();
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
    setGhnDestination({provinceId:0,wardId:0});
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

  const [paymentMethod, setPaymentMethod] = useState("cod");
  const [rate, setRate] = useState(null);
  const [quoteError, setQuoteError] = useState("");
  const [retry, setRetry] = useState(0);
  const destination = deliveryType === "showroom" ? "" : addressDetail.trim();
  useEffect(() => {
    if (!apiEnabled) return;
    const controller = new AbortController();
    setQuoteError("");
    const timer = setTimeout(() => shippingQuote(destination, controller.signal)
      .then(data => { if (!controller.signal.aborted) setRate({...data, destination}); })
      .catch(error => { if (!controller.signal.aborted) setQuoteError(error.message); }), 200);
    return () => {clearTimeout(timer); controller.abort();};
  }, [destination, apiEnabled, retry]);
  const quote = apiEnabled ? (rate?.destination === destination ? rate : null) : {standard:45000, express:90000};
  const [ghnDestination,setGhnDestination] = useState({provinceId:0,wardId:0});
  const [carrierQuote,setCarrierQuote] = useState(null);
  const [carrierRetry,setCarrierRetry] = useState(0);
  const useGhn = deliveryType === "home" && shippingMethod === "ghn";
  const activeVoucher = appliedVoucher?.subtotal === subtotal ? appliedVoucher : null;
  const voucherDiscount = activeVoucher?.discountAmount || 0;
  const quoteBody = useGhn && destination && ghnDestination.wardId && items.length
    ? JSON.stringify({address:destination,destination:ghnDestination,cod:paymentMethod === "cod",discount:voucherDiscount,items:items.map(({product,quantity}) => ({productId:product.id,quantity}))})
    : "";
  useEffect(() => {
    if (!quoteBody) return;
    const controller = new AbortController();
    const timer = setTimeout(() => quoteGhn(JSON.parse(quoteBody),controller.signal)
      .then(data => { if (!controller.signal.aborted) setCarrierQuote({key:quoteBody, fee:data.fee}); })
      .catch(error => { if (!controller.signal.aborted) setCarrierQuote({key:quoteBody,error:error.message}); }),250);
    return () => {clearTimeout(timer); controller.abort();};
  }, [quoteBody,carrierRetry]);
  const liveFee = carrierQuote?.key === quoteBody ? carrierQuote.fee : null;
  const shippingFee = deliveryType === "showroom" ? 0 : useGhn ? liveFee ?? 0 : quote?.[shippingMethod] ?? 0;
  const quoted = deliveryType === "showroom" || (quote && destination && (!useGhn || (rate?.ghn && Number.isFinite(liveFee))));
  const grandTotal = subtotal + shippingFee - voucherDiscount;
  useEffect(() => {
    if (paymentMethod !== "cod" && (!rate?.[paymentMethod] || grandTotal <= 0)) setPaymentMethod("cod");
  }, [rate, grandTotal, paymentMethod]);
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
    if (!/^0\d{9}$/.test(normalizedPhone)) errors.phone = "Vui lòng nhập số điện thoại hợp lệ (10 số).";
    if (deliveryType === "home" && !addressDetail.trim()) {
      errors.addressDetail = "Vui lòng nhập địa chỉ giao hàng chi tiết.";
    }
    setFormErrors(errors);
    setOrderError("");
    if (Object.keys(errors).length || !quoted) return;

    const request = {
      customerName: fullName.trim(),
      phone: normalizedPhone,
      address: deliveryType === "showroom" ? "Nhận tại showroom PCSTORE" : addressDetail.trim(),
      note: orderNote.trim(),
      shippingMethod: deliveryType === "showroom" ? "showroom" : shippingMethod,
      ghnDestination:useGhn ? ghnDestination : null,
      paymentMethod, expectedShippingFee: shippingFee,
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
        await flushCart();
        const result = await createOrder({ ...request, requestId: lastRequest.current.id });
        setPlacedOrder({ ...result, paymentMethod, customer: { fullName: request.customerName, phone: request.phone, address: request.address } });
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
      if (apiEnabled) refreshCart();
      else subtractItems(request.items);
      removePromotion();
    } catch (error) {
      setOrderError(error.message || "Không thể đặt hàng. Vui lòng thử lại.");
      if (useGhn) {setCarrierQuote(null); setCarrierRetry(n=>n+1);}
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

            {displayOrder.total > 0 && <OrderPayment key={displayOrder.id} orderId={displayOrder.id} method={displayOrder.paymentMethod} />}
            {orderError && <p role="alert">{orderError}</p>}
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
                  <label htmlFor="chk-address">{useGhn ? "Số nhà và tên đường *" : "Địa chỉ nhận hàng (ghi tỉnh/thành phố ở cuối) *"}</label>
                  <input
                    id="chk-address"
                    name="address"
                    maxLength={500}
                    autoComplete="street-address"
                    type="text"
                    placeholder={useGhn ? "Số nhà, tên đường" : "Số nhà, tên đường, phường/xã, tỉnh/thành phố"}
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
                  <label className={`p7-radio-card ${useGhn ? "is-selected" : ""}`}>
                    <input type="radio" name="shippingMethod" value="ghn" disabled={!rate?.ghn} checked={useGhn} onChange={() => setShippingMethod("ghn")} />
                    <div className="p7-radio-grow"><strong>Giao Hàng Nhanh (GHN)</strong>
                      <small>{rate?.ghn ? "Tính phí theo địa chỉ và kiện hàng" : "Chưa mở tại cửa hàng"}</small>
                    </div>
                    {useGhn && Number.isFinite(liveFee) && <strong>{formatPrice(liveFee)}</strong>}
                  </label>
                  {useGhn && <><GhnAddress destination={ghnDestination} onChange={setGhnDestination}/>
                    {carrierQuote?.key === quoteBody && carrierQuote.error && <p role="alert">{carrierQuote.error} <button type="button" onClick={() => {setCarrierQuote(null);setCarrierRetry(n=>n+1);}}>Báo phí lại</button></p>}
                  </>}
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
                    <strong className="p7-radio-fee">{quote && destination ? formatPrice(quote.standard) : "—"}</strong>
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
                    <strong className="p7-radio-fee">{quote && destination ? formatPrice(quote.express) : "—"}</strong>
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

              <label className="p7-radio-card"><input type="radio" name="payment" checked={paymentMethod === "cod"} onChange={() => setPaymentMethod("cod")} />
                <span className="p7-pay-icon" aria-hidden="true">💵</span>
                <div className="p7-radio-grow">
                  <strong>{deliveryType === "showroom" ? "Thanh toán tại showroom" : "Thanh toán khi nhận hàng (COD)"}</strong>
                </div>
              </label>
              {Object.entries(onlinePayments).map(([method,label]) => {
                const allowed = quote?.[method] && grandTotal > 0;
                let unavailable = "Chưa mở tại cửa hàng";
                if (apiEnabled && !quote) {
                  unavailable = quoteError ? "Không tải được phương thức thanh toán. Vui lòng thử lại báo phí." : "Đang kiểm tra phương thức thanh toán…";
                } else if (quote?.[method]) {
                  unavailable = "Không áp dụng cho số tiền này";
                }
                return <label key={method} className={`p7-radio-card ${paymentMethod === method ? "is-selected" : ""}`}>
                  <input type="radio" name="payment" checked={paymentMethod === method} disabled={!allowed} onChange={() => setPaymentMethod(method)}/>
                  <div><strong>{label}</strong>{!allowed && <small>{unavailable}</small>}</div>
                </label>;
              })}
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
                    placeholder="Nhập mã giảm giá (VD: PCSTORE500)"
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
                  <strong>{!quoted ? "Chờ địa chỉ" : shippingFee === 0 ? "Miễn phí" : `+${formatPrice(shippingFee)}`}</strong>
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
                <strong className="p7-total-price">{quoted ? formatPrice(grandTotal) : "Chờ báo phí"}</strong>
              </div>

              {quoteError && <p role="alert">{quoteError} <button type="button" onClick={() => setRetry(x => x+1)}>Thử lại báo phí</button></p>}
              {!useGhn && quote?.zone && destination && <p>Phí cửa hàng áp dụng cho khu vực {quote.zone}.</p>}
              {orderError && <p className="p2-field-error" role="alert">{orderError}</p>}
              <button
                type="submit"
                className="p7-checkout-cta"
                disabled={isSubmitting || checkingVoucher || !quoted}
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
