import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { formatPrice, readStorage, writeStorage } from "../utils/format.js";
import { products } from "../data/products.js";
import { useCart } from "../context/CartContext.jsx";
import {
  cancelCustomerOrder,
  changeAccountPassword,
  fetchCustomerOrders,
  fetchAccountProfile,
  fetchProduct,
  isApiConfigured,
  loginAccount,
  registerAccount,
  updateAccountProfile,
} from "../services/api.js";

export function AccountPage() {
  const apiEnabled = isApiConfigured();
  const hasSavedToken = apiEnabled && Boolean(sessionStorage.getItem("nova-access-token"));
  const [profile, setProfile] = useState(() => apiEnabled ? null : readStorage("nova-profile", null));
  const [message, setMessage] = useState("");
  const [mode, setMode] = useState("login");
  const [isLoading, setIsLoading] = useState(false);
  const [isProfileLoading, setIsProfileLoading] = useState(hasSavedToken);
  const [showPassword, setShowPassword] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [passwordInvalid, setPasswordInvalid] = useState(false);
  const [authBanner, setAuthBanner] = useState("");
  const [failCount, setFailCount] = useState(() => Number(sessionStorage.getItem("nova-login-fails") || 0));
  const [humanChecked, setHumanChecked] = useState(false);

  useEffect(() => {
    if (!apiEnabled || !sessionStorage.getItem("nova-access-token")) return;
    let active = true;
    fetchAccountProfile()
      .then((user) => {
        if (!active) return;
        const nextProfile = { name: user.fullName, email: user.email, phone: user.phone || "" };
        writeStorage("nova-profile", nextProfile);
        setProfile(nextProfile);
      })
      .catch((error) => {
        console.error("Không thể tải thông tin tài khoản.", error);
        if (active) setMessage(error.message || "Không thể tải thông tin tài khoản.");
      })
      .finally(() => {
        if (active) setIsProfileLoading(false);
      });
    return () => { active = false; };
  }, [apiEnabled]);

  function clearAuthErrors() {
    setEmailError("");
    setPasswordInvalid(false);
    setAuthBanner("");
  }

  async function submitAuth(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") || "").trim();
    const password = String(formData.get("password") || "");
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    setEmailError(emailOk ? "" : "Định dạng email không hợp lệ (ví dụ: name@domain.com)");
    setPasswordInvalid(!password);
    if (!emailOk || !password) {
      setAuthBanner("Email hoặc mật khẩu không chính xác. Vui lòng thử lại!");
      return;
    }
    if (mode === "login" && failCount >= 5 && !humanChecked) {
      setAuthBanner("Bạn đã thử đăng nhập sai nhiều lần. Vui lòng xác nhận mã bảo vệ.");
      return;
    }
    try {
      if (apiEnabled) {
        setIsLoading(true);
        const authResult = mode === "register"
          ? await registerAccount({
            fullName: formData.get("fullName"),
            email,
            password,
          })
          : await loginAccount({
            email,
            password,
          });
        sessionStorage.setItem("nova-access-token", authResult.accessToken);
        const nextProfile = {
          name: authResult.user.fullName,
          email: authResult.user.email,
          phone: authResult.user.phone || "",
        };
        writeStorage("nova-profile", nextProfile);
        setProfile(nextProfile);
        sessionStorage.removeItem("nova-login-fails");
        setFailCount(0);
        if (formData.get("remember")) localStorage.setItem("nova-access-token", authResult.accessToken);
        else localStorage.removeItem("nova-access-token");
        setMessage(mode === "register" ? "Tạo tài khoản thành công." : "Đăng nhập thành công.");
        clearAuthErrors();
        return;
      }

      const nextProfile = {
        name: formData.get("fullName") || "Khách hàng NOVA",
        email: formData.get("email"),
        phone: "",
      };
      writeStorage("nova-profile", nextProfile);
      setProfile(nextProfile);
      if (formData.get("remember")) localStorage.setItem("nova-demo-profile", "1");
      setMessage("Đã tạo phiên tài khoản demo trên thiết bị này.");
      clearAuthErrors();
    } catch (error) {
      console.error("Không thể xác thực tài khoản.", error);
      const nextFails = mode === "login" ? failCount + 1 : failCount;
      if (mode === "login") {
        sessionStorage.setItem("nova-login-fails", String(nextFails));
        setFailCount(nextFails);
        setHumanChecked(false);
        setPasswordInvalid(true);
      }
      setAuthBanner(error.message || "Email hoặc mật khẩu không chính xác. Vui lòng thử lại!");
      setMessage("");
    } finally {
      setIsLoading(false);
    }
  }

  function submitForgot(event) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setEmailError("Định dạng email không hợp lệ (ví dụ: name@domain.com)");
      return;
    }
    setEmailError("");
    setAuthBanner("Máy chủ chưa gửi được email đặt lại mật khẩu. Vui lòng thử lại sau hoặc liên hệ 1900 6868.");
  }

  async function saveProfile(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    try {
      setIsLoading(true);
      const updated = await updateAccountProfile({
        fullName: formData.get("fullName"),
        email: formData.get("email"),
        phone: formData.get("phone") || null,
      });
      const nextProfile = { name: updated.fullName, email: updated.email, phone: updated.phone || "" };
      writeStorage("nova-profile", nextProfile);
      setProfile(nextProfile);
      setMessage("Đã cập nhật thông tin tài khoản.");
    } catch (error) {
      console.error("Không thể cập nhật hồ sơ khách hàng.", error);
      setMessage(error.message || "Không thể cập nhật thông tin.");
    } finally {
      setIsLoading(false);
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    if (formData.get("newPassword") !== formData.get("confirmPassword")) {
      setMessage("Mật khẩu mới và xác nhận mật khẩu chưa trùng khớp.");
      return;
    }
    try {
      setIsLoading(true);
      await changeAccountPassword({
        currentPassword: formData.get("currentPassword"),
        newPassword: formData.get("newPassword"),
      });
      event.currentTarget.reset();
      setMessage("Đã đổi mật khẩu thành công.");
    } catch (error) {
      console.error("Không thể đổi mật khẩu.", error);
      setMessage(error.message || "Không thể đổi mật khẩu.");
    } finally {
      setIsLoading(false);
    }
  }

  function signOut() {
    window.localStorage.removeItem("nova-profile");
    window.localStorage.removeItem("nova-access-token");
    sessionStorage.removeItem("nova-access-token");
    setProfile(null);
    setMode("login");
    setMessage("");
  }

  const needsHumanCheck = mode === "login" && failCount >= 5;
  const submitLocked = isLoading || (needsHumanCheck && !humanChecked);

  return (
    <div className={`page-wrap account-wrap ${profile ? "container" : "auth-screen"}`}>
      {profile && <div className="breadcrumbs"><Link to="/">Trang chủ</Link><span>/</span><span>Tài khoản</span></div>}
      {isProfileLoading ? <section className="auth-card"><p>Đang tải thông tin tài khoản...</p></section> : !profile ? <section className="auth-card">
        <Link className="auth-logo" to="/">NOVA PC</Link>
        <h1>{mode === "register" ? "Đăng ký tài khoản" : "Đăng nhập tài khoản"}</h1>
        <p>{mode === "register" ? "Tạo tài khoản để theo dõi đơn hàng và cấu hình PC." : "Chào mừng bạn quay trở lại với NOVA PC"}</p>
        {mode === "login" && !showForgot && (
          <>
            <button className="auth-google" type="button" onClick={() => setAuthBanner("Đăng nhập bằng Google chưa được kết nối.")}>
              <span>G</span> Đăng nhập bằng Google
            </button>
            <div className="auth-or"><span>HOẶC</span></div>
          </>
        )}
        {authBanner && <div className="auth-banner" role="alert"><strong>Lỗi đăng nhập</strong>{authBanner}</div>}
        {showForgot ? (
          <form className="auth-form" onSubmit={submitForgot} noValidate>
            <label className={emailError ? "is-invalid" : ""}>
              Email
              <input name="email" type="text" inputMode="email" autoComplete="email" placeholder="Nhập email của bạn..." />
              {emailError && <small>{emailError}</small>}
            </label>
            <button className="auth-submit" type="submit">Gửi hướng dẫn</button>
            <button className="auth-text-button" type="button" onClick={() => { setShowForgot(false); clearAuthErrors(); }}>Quay lại đăng nhập</button>
          </form>
        ) : (
          <form className="auth-form" onSubmit={submitAuth} noValidate>
            {mode === "register" && <label>Họ và tên<input name="fullName" maxLength="150" autoComplete="name" placeholder="Nguyễn Văn A" /></label>}
            <label className={emailError ? "is-invalid" : ""}>
              {mode === "register" ? "Email" : "Email / Tên đăng nhập"}
              <input name="email" type="text" inputMode="email" autoComplete="username" placeholder="Nhập email của bạn..." />
              {emailError && <small>{emailError}</small>}
            </label>
            <label className={passwordInvalid ? "is-invalid" : ""}>
              Mật khẩu
              <span className="auth-password">
                <input name="password" type={showPassword ? "text" : "password"} maxLength="128" autoComplete={mode === "register" ? "new-password" : "current-password"} placeholder="Nhập mật khẩu" />
                <button type="button" aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"} onClick={() => setShowPassword((value) => !value)}>{showPassword ? "Ẩn" : "Hiện"}</button>
              </span>
            </label>
            {mode === "register" && <small className="auth-hint">Mật khẩu cần ít nhất 10 ký tự, gồm chữ hoa, chữ thường và số.</small>}
            {mode === "login" && (
              <div className="auth-row">
                <label className="auth-check"><input name="remember" type="checkbox" /> Ghi nhớ đăng nhập</label>
                <button type="button" onClick={() => { setShowForgot(true); clearAuthErrors(); }}>Quên mật khẩu?</button>
              </div>
            )}
            {needsHumanCheck && (
              <div className="auth-captcha">
                <label><input type="checkbox" checked={humanChecked} onChange={(event) => setHumanChecked(event.target.checked)} /> Tôi không phải là người máy</label>
                <span>NOVA</span>
              </div>
            )}
            {needsHumanCheck && <p className="auth-hint">Bạn đã thử đăng nhập sai nhiều lần. Vui lòng xác nhận mã bảo vệ.</p>}
            <button className="auth-submit" type="submit" disabled={submitLocked}>{isLoading ? "Đang xử lý..." : mode === "register" ? "ĐĂNG KÝ" : "ĐĂNG NHẬP"}</button>
          </form>
        )}
        <p className="auth-switch">
          {mode === "register" ? "Đã có tài khoản? " : "Chưa có tài khoản? "}
          <button type="button" onClick={() => { setMode(mode === "register" ? "login" : "register"); setShowForgot(false); clearAuthErrors(); }}>
            {mode === "register" ? "Đăng nhập" : "Đăng ký ngay"}
          </button>
        </p>
        {!apiEnabled && <small className="auth-hint">Chế độ demo: hồ sơ chỉ lưu trên trình duyệt, chưa xác thực với máy chủ.</small>}
      </section> : <section className="account-dashboard">
        <span className="section-kicker">TÀI KHOẢN CỦA BẠN</span>
        <h1>Xin chào, {profile.name}</h1>
        <p>{profile.email}</p>
        <div className="account-quick-links">
          <Link to="/orders"><span>▤</span><strong>Đơn hàng của tôi</strong><small>Xem trạng thái và lịch sử đơn hàng →</small></Link>
          <Link to="/pc-builder"><span>⚙</span><strong>Cấu hình đã build</strong><small>Tiếp tục hoàn thiện cấu hình →</small></Link>
        </div>
        {apiEnabled && <>
          <form className="profile-edit-form" onSubmit={saveProfile}>
            <h2>Thông tin cá nhân</h2>
            <label>Họ và tên<input name="fullName" defaultValue={profile.name} required maxLength="150" autoComplete="name" /></label>
            <label>Email<input name="email" type="email" defaultValue={profile.email} required maxLength="254" autoComplete="email" /></label>
            <label>Số điện thoại<input name="phone" type="tel" defaultValue={profile.phone} maxLength="30" autoComplete="tel" /></label>
            <button className="button-primary" type="submit" disabled={isLoading}>Lưu thông tin</button>
          </form>
          <form className="profile-edit-form" onSubmit={savePassword}>
            <h2>Đổi mật khẩu</h2>
            <label>Mật khẩu hiện tại<input name="currentPassword" type="password" required autoComplete="current-password" /></label>
            <label>Mật khẩu mới<input name="newPassword" type="password" required minLength="10" maxLength="128" autoComplete="new-password" /></label>
            <label>Xác nhận mật khẩu mới<input name="confirmPassword" type="password" required minLength="10" maxLength="128" autoComplete="new-password" /></label>
            <button className="button-outline" type="submit" disabled={isLoading}>Cập nhật mật khẩu</button>
          </form>
        </>}
        {message && <div className="account-feedback" role="status">{message}</div>}
        <button className="button-outline" type="button" onClick={signOut}>Đăng xuất</button>
      </section>}
    </div>
  );
}

export function OrdersPage() {
  const [orders, setOrders] = useState(() => readStorage("nova-orders", []));
  const [apiMessage, setApiMessage] = useState("");
  const [isLoading, setIsLoading] = useState(Boolean(isApiConfigured() && sessionStorage.getItem("nova-access-token")));
  const [openPanel, setOpenPanel] = useState(null);
  const [cancelOrderId, setCancelOrderId] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [isSubmittingCancel, setIsSubmittingCancel] = useState(false);
  const [isReordering, setIsReordering] = useState("");
  const [actionFeedback, setActionFeedback] = useState(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { items: cartItems, addItem } = useCart();
  const placedId = new URLSearchParams(location.search).get("placed");

  useEffect(() => {
    if (!isApiConfigured() || !sessionStorage.getItem("nova-access-token")) return;
    let active = true;
    fetchCustomerOrders()
      .then((result) => {
        if (!active) return;
        setOrders(result.map((order) => ({
          ...order,
          customer: { fullName: order.customerName, phone: order.phone },
          items: order.items.map((item) => ({
            quantity: item.quantity,
            product: {
              id: item.productId,
              name: item.productName,
              price: item.unitPrice,
              image: products.find((candidate) => candidate.id === item.productId)?.image || "",
            },
          })),
        })));
        setApiMessage("");
      })
      .catch((error) => {
        console.error("Không thể tải đơn hàng từ tài khoản.", error);
        if (active) setApiMessage(error.message || "Không thể tải đơn hàng từ máy chủ.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function submitCancellation(event, order) {
    event.preventDefault();
    const reason = cancelReason.trim();
    if (!reason) {
      setActionFeedback({ orderId: order.id, message: "Vui lòng nhập lý do hủy đơn.", error: true });
      return;
    }

    setIsSubmittingCancel(true);
    setActionFeedback(null);
    try {
      if (isApiConfigured()) {
        await cancelCustomerOrder(order.id, reason);
      }

      const updatedOrders = orders.map((item) => item.id === order.id
        ? { ...item, status: "Đã hủy", cancellationReason: reason }
        : item);
      if (!isApiConfigured()) writeStorage("nova-orders", updatedOrders);
      setOrders(updatedOrders);
      setCancelOrderId("");
      setCancelReason("");
      setActionFeedback({
        orderId: order.id,
        message: isApiConfigured()
          ? "Đơn hàng đã được hủy và tồn kho đã được hoàn lại."
          : "Đã hủy đơn demo trên trình duyệt. Tồn kho demo không được quản lý.",
      });
    } catch (error) {
      console.error("Không thể hủy đơn hàng.", error);
      setActionFeedback({ orderId: order.id, message: error.message || "Không thể hủy đơn hàng.", error: true });
    } finally {
      setIsSubmittingCancel(false);
    }
  }

  async function reorder(order) {
    setIsReordering(order.id);
    setActionFeedback(null);
    try {
      const currentProducts = await Promise.all(order.items.map(async ({ product, quantity }) => {
        const latestProduct = isApiConfigured()
          ? await fetchProduct(product.id)
          : products.find((candidate) => candidate.id === product.id);
        if (!latestProduct) throw new Error(`${product.name} không còn trong danh mục.`);
        const alreadyInCart = cartItems.find((item) => item.product.id === product.id)?.quantity || 0;
        if (latestProduct.inStock < quantity + alreadyInCart) {
          throw new Error(`${latestProduct.name} hiện không đủ tồn kho để thêm số lượng yêu cầu.`);
        }
        return { product: latestProduct, quantity };
      }));

      currentProducts.forEach(({ product, quantity }) => addItem(product, quantity));
      navigate("/cart");
    } catch (error) {
      console.error("Không thể mua lại đơn hàng.", error);
      setActionFeedback({ orderId: order.id, message: error.message || "Không thể mua lại đơn hàng.", error: true });
    } finally {
      setIsReordering("");
    }
  }

  return (
    <div className="container page-wrap">
      <div className="breadcrumbs"><Link to="/">Trang chủ</Link><span>/</span><span>Đơn hàng của tôi</span></div>
      {placedId && <div className="order-success"><span>✓</span><div><strong>Đặt hàng thành công!</strong><small>Mã đơn hàng {placedId}. NOVA PC sẽ liên hệ xác nhận sớm.</small></div><Link to="/products">Tiếp tục mua sắm →</Link></div>}
      <div className="page-title"><div><span className="section-kicker">THEO DÕI ĐƠN HÀNG</span><h1>Đơn hàng của tôi</h1></div></div>
      {apiMessage && <div className="api-notice" role="alert">{apiMessage}</div>}
      {isLoading ? <div className="empty-cart"><p>Đang tải đơn hàng...</p></div> : !orders.length ? <div className="empty-cart"><span>▤</span><h2>Bạn chưa có đơn hàng nào</h2><p>Các đơn hàng đã đặt sẽ hiển thị tại đây.</p><Link className="button-primary" to="/products">Khám phá sản phẩm</Link></div> : <div className="orders-list">{orders.map((order) => {
        const canCancel = order.status === "Chờ xác nhận";
        const panel = openPanel?.orderId === order.id ? openPanel.type : "";
        return <article className="order-card" key={order.id}>
          <div className="order-card-head"><span><small>MÃ ĐƠN HÀNG</small><strong>{order.id}</strong></span><span><small>NGÀY ĐẶT</small><strong>{new Date(order.createdAt).toLocaleDateString("vi-VN")}</strong></span><span className="order-status">{order.status}</span></div>
          <div className="order-card-items">{order.items.map(({ product, quantity }) => <div key={product.id}><img src={product.image} alt="" /><span>{product.name}<small>Số lượng: {quantity}</small></span><strong>{formatPrice(product.price * quantity)}</strong></div>)}</div>
          <div className="order-card-foot"><span>Người nhận: {order.customer?.fullName || "Khách hàng"}{order.customer?.phone && ` · ${order.customer.phone}`}</span><strong>Tổng thanh toán: {formatPrice(order.total)}</strong></div>
          <div className="order-actions">
            <button type="button" className="button-outline" onClick={() => setOpenPanel(panel === "details" ? null : { orderId: order.id, type: "details" })}>{panel === "details" ? "Ẩn chi tiết" : "Chi tiết đơn hàng"}</button>
            <button type="button" className="button-outline" onClick={() => setOpenPanel(panel === "tracking" ? null : { orderId: order.id, type: "tracking" })}>{panel === "tracking" ? "Ẩn tiến độ" : "Theo dõi tiến độ"}</button>
            {canCancel && <button type="button" className="order-cancel-button" onClick={() => { setCancelOrderId(cancelOrderId === order.id ? "" : order.id); setCancelReason(""); setActionFeedback(null); }}>Hủy đơn hàng</button>}
            <button type="button" className="button-primary" disabled={isReordering === order.id} onClick={() => reorder(order)}>{isReordering === order.id ? "Đang kiểm tra tồn kho..." : "Mua lại"}</button>
          </div>
          {panel === "details" && <section className="order-expanded-panel"><h3>Thông tin đơn hàng</h3><div className="order-detail-grid"><span>Người nhận<strong>{order.customer?.fullName || "Khách hàng"}</strong></span><span>Số điện thoại<strong>{order.customer?.phone || "—"}</strong></span><span>Địa chỉ giao hàng<strong>{order.address || order.customer?.address || "Chưa có thông tin địa chỉ"}</strong></span><span>Thanh toán<strong>{order.payment === "bank" || order.paymentMethod === "bank" ? "Chuyển khoản ngân hàng" : "Thanh toán khi nhận hàng (COD)"}</strong></span><span>Mã ưu đãi<strong>{order.promotionCode || "Không áp dụng"}</strong></span><span>Giảm giá<strong>{formatPrice(order.discountAmount || 0)}</strong></span></div>{order.note && <p className="order-detail-note">Ghi chú: {order.note}</p>}{order.cancellationReason && <p className="order-detail-note">Lý do hủy: {order.cancellationReason}</p>}</section>}
          {panel === "tracking" && <OrderProgress status={order.status} />}
          {cancelOrderId === order.id && canCancel && <form className="order-cancel-form" onSubmit={(event) => submitCancellation(event, order)}><label htmlFor={`cancel-reason-${order.id}`}>Lý do hủy đơn hàng</label><textarea id={`cancel-reason-${order.id}`} value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} maxLength="500" required placeholder="Chia sẻ lý do để NOVA PC hỗ trợ bạn tốt hơn" /><button type="submit" className="order-cancel-button" disabled={isSubmittingCancel}>{isSubmittingCancel ? "Đang hủy..." : "Xác nhận hủy đơn"}</button></form>}
          {actionFeedback?.orderId === order.id && <p className={`order-action-feedback ${actionFeedback.error ? "has-error" : ""}`} role={actionFeedback.error ? "alert" : "status"}>{actionFeedback.message}</p>}
        </article>;
      })}</div>}
    </div>
  );
}

function OrderProgress({ status }) {
  const steps = ["Chờ xác nhận", "Đang xử lý", "Đang giao", "Hoàn thành"];
  const currentStep = steps.indexOf(status);

  if (status === "Đã hủy") {
    return <section className="order-expanded-panel order-tracking-panel"><h3>Tiến độ đơn hàng</h3><p className="order-cancelled-state">Đơn hàng đã được hủy.</p><small>Thông tin này phản ánh trạng thái trong NOVA PC; chưa kết nối hệ thống vận chuyển bên ngoài.</small></section>;
  }

  return <section className="order-expanded-panel order-tracking-panel"><h3>Tiến độ đơn hàng</h3><ol className="order-timeline">{steps.map((step, index) => <li className={index < currentStep ? "is-complete" : index === currentStep ? "is-current" : ""} key={step}><span>{index < currentStep ? "✓" : index + 1}</span><strong>{step}</strong></li>)}</ol><small>Tiến độ xử lý theo trạng thái đơn hàng. Chưa tích hợp dữ liệu vận chuyển theo thời gian thực.</small></section>;
}

export function AssemblyRequestsPage() {
  const requests = readStorage("nova-assembly-requests", []);
  const serviceFees = { standard: 499000, "stress-test": 899000 };

  return (
    <div className="container page-wrap">
      <div className="breadcrumbs"><Link to="/">Trang chủ</Link><span>/</span><Link to="/pc-assembly">Lắp ráp PC</Link><span>/</span><span>Yêu cầu của tôi</span></div>
      <div className="page-title"><div><span className="section-kicker">NOVA BUILD CARE</span><h1>Yêu cầu lắp ráp của tôi</h1></div><Link to="/pc-assembly" className="text-link">Gửi yêu cầu mới →</Link></div>
      {!requests.length ? <div className="empty-cart"><span>⚙</span><h2>Bạn chưa gửi yêu cầu lắp ráp nào</h2><p>Gửi cấu hình cho kỹ thuật viên NOVA để được tư vấn quy trình và báo phí.</p><Link className="button-primary" to="/pc-assembly">Tìm hiểu dịch vụ lắp ráp</Link></div> : <div className="assembly-request-list">{requests.map((request) => <article className="assembly-request-card" key={request.id}><div className="assembly-request-head"><div><small>MÃ YÊU CẦU</small><strong>{request.id}</strong></div><span>{request.status}</span></div><div className="assembly-request-info"><span>Người liên hệ<strong>{request.customerName}</strong></span><span>Điện thoại<strong>{request.phone}</strong></span><span>Gói dịch vụ<strong>{request.serviceLevel === "stress-test" ? "Lắp ráp & kiểm tra chuyên sâu" : "Lắp ráp tiêu chuẩn"}</strong></span><span>Ngày gửi<strong>{new Date(request.createdAt).toLocaleDateString("vi-VN")}</strong></span></div><div className="assembly-request-total"><span>{request.productIds.length} linh kiện · Dự toán {formatPrice(request.partsEstimate)}</span><strong>Phí dịch vụ {request.serviceFee ? formatPrice(request.serviceFee) : request.productIds.length ? "Miễn phí" : `${formatPrice(serviceFees[request.serviceLevel] || 499000)} · chờ xác nhận`}</strong></div>{request.notes && <p className="assembly-request-notes">Ghi chú: {request.notes}</p>}</article>)}</div>}
    </div>
  );
}
