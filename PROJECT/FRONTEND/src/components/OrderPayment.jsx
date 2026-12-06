import { useState } from "react";
import { startOrderPayment } from "../services/api.js";
import { formatPrice } from "../utils/format.js";

export const onlinePayments = {
  vietqr: "Chuyển khoản VietQR",
};

export function OrderPayment({ orderId, method }) {
  const [loading, setLoading] = useState(false);
  const [transfer, setTransfer] = useState(null);
  const [qrImageFailed, setQrImageFailed] = useState(false);
  const [error, setError] = useState("");
  if (!onlinePayments[method]) return null;

  async function openPayment() {
    setLoading(true);
    setError("");
    try {
      const data = await startOrderPayment(orderId);
      setTransfer(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return <section aria-label="Thanh toán đơn hàng">
    {!transfer && <button type="button" className="p7-btn-primary" onClick={openPayment} disabled={loading}>
      {loading ? "Đang mở thanh toán…" : "Xem mã chuyển khoản VietQR"}
    </button>}
    {transfer && <div>
      {qrImageFailed ? <p role="status">Chưa tải được ảnh VietQR. Bạn có thể chuyển khoản theo thông tin bên dưới hoặc{" "}
        <button type="button" onClick={() => setQrImageFailed(false)}>tải lại mã QR</button>.
      </p> : <img onError={() => setQrImageFailed(true)} width="240" style={{maxWidth:"100%",height:"auto"}} src={transfer.qrUrl} referrerPolicy="no-referrer" alt="Mã VietQR chuyển khoản cho đơn hàng" />}
      <p><strong>{transfer.bankName || `Ngân hàng BIN ${transfer.bank}`}</strong><br/>Số tài khoản {transfer.account}{transfer.name && <><br/>Chủ tài khoản {transfer.name}</>}</p>
      <p>Số tiền <strong>{formatPrice(transfer.amount)}</strong><br/>Nội dung <strong>{transfer.memo}</strong></p>
      <p>Giữ nguyên nội dung chuyển khoản. Cửa hàng sẽ xác nhận sau khi kiểm tra tiền vào tài khoản.</p>
    </div>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
