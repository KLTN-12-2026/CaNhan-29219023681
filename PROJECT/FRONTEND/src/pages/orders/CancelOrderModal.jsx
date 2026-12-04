import { useDialogFocus } from "../../components/useDialogFocus.js";
import { useState } from "react";

const QUICK_REASONS = [
  "Đổi ý không muốn mua nữa",
  "Muốn thay đổi cấu hình / linh kiện khác",
  "Đặt nhầm địa chỉ hoặc số điện thoại nhận hàng",
  "Tìm thấy chương trình ưu đãi tốt hơn",
  "Khác",
];

export function CancelOrderModal({ order, busy, onClose, onConfirm }) {
  const [selected, setSelected] = useState(QUICK_REASONS[0]);
  const [customReason, setCustomReason] = useState("");
  const [error, setError] = useState("");

  const dialog = useDialogFocus(Boolean(order), () => { if (!busy) onClose(); });
  if (!order) return null;

  function handleSubmit(event) {
    event.preventDefault();
    const finalReason =
      selected === "Khác"
        ? customReason.trim()
        : customReason.trim()
          ? `${selected} — ${customReason.trim()}`
          : selected;

    if (!finalReason) {
      setError("Vui lòng chọn hoặc nhập lý do hủy đơn hàng.");
      return;
    }
    setError("");
    onConfirm(order, finalReason);
  }

  return (
    <div className="uc6-modal-backdrop" ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="uc6-cancel-title">
      <div className="uc6-modal">
        <div className="uc6-modal-head">
          <div>
            <h2 id="uc6-cancel-title">Xác nhận hủy đơn hàng</h2>
            <p>
              Mã đơn: <strong>{order.orderCode || `#ORD-${String(order.id).slice(0, 8).toUpperCase()}`}</strong>
            </p>
          </div>
          <button type="button" className="uc6-modal-close" disabled={busy} onClick={onClose} aria-label="Đóng">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="uc6-modal-body">
          <p className="uc6-modal-note">
            Vui lòng chọn lý do hủy đơn. Tồn kho sản phẩm sẽ được hoàn trả tự động ngay sau khi xác nhận.
          </p>

          <div className="uc6-reason-list">
            {QUICK_REASONS.map((item) => (
              <label key={item} className={`uc6-reason-item ${selected === item ? "is-selected" : ""}`}>
                <input
                  type="radio"
                  name="cancelReason"
                  value={item}
                  checked={selected === item}
                  onChange={() => {
                    setSelected(item);
                    setError("");
                  }}
                />
                <span>{item}</span>
              </label>
            ))}
          </div>

          <textarea
            rows="3"
            className="uc6-textarea"
            value={customReason}
            onChange={(e) => {
              setCustomReason(e.target.value);
              if (error) setError("");
            }}
            placeholder={
              selected === "Khác"
                ? "Nhập lý do hủy đơn chi tiết (bắt buộc)..."
                : "Ghi chú thêm (không bắt buộc)..."
            }
          />

          {error && <div className="uc6-inline-error">{error}</div>}

          <div className="uc6-modal-foot">
            <button type="button" className="uc6-btn-ghost" disabled={busy} onClick={onClose}>
              Giữ lại đơn hàng
            </button>
            <button type="submit" className="uc6-btn-primary" disabled={busy}>
              {busy ? "Đang hủy đơn…" : "Xác nhận hủy đơn"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
