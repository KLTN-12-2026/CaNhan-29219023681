import { useEffect, useRef, useState } from "react";
import { request } from "../../services/http.js";

export function ReturnRequestForm({ order }) {
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");

  useEffect(() => {
    let active = true;
    request(`/me/orders/${order.id}/returns`).then(records => {
      const pending = records?.find(record => record.status === "pending");
      if (active && pending) setCode(pending.rmaCode);
    }).catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, [order.id]);

  async function submit(event) {
    event.preventDefault();
    if (sending.current) return;
    const form = new FormData(event.currentTarget);
    const items = order.items.map(item => ({
      productId: item.productId,
      quantity: Number(form.get("quantity-" + item.productId)),
    })).filter(item => item.quantity > 0);
    if (!items.length) {
      setError("Hãy chọn số lượng cho ít nhất một sản phẩm.");
      return;
    }
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await request(`/me/orders/${order.id}/returns`, {
        method: "POST",
        body: JSON.stringify({ items, reason: form.get("reason").trim() }),
      });
      setCode(result.rmaCode);
    } catch (error) {
      setError(error.message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  if (code) return <p role="status">Đã gửi yêu cầu đổi trả {code}. Bạn có thể theo dõi phản hồi ở mục Hỗ trợ.</p>;
  return <details className="uc6-return">
    <summary>Yêu cầu đổi trả sản phẩm</summary>
    <form onSubmit={submit}>
      <p>Nhập số lượng muốn đổi trả. Giữ số 0 cho sản phẩm bạn muốn giữ lại.</p>
      {order.items.map(item => <label key={item.productId}>
        {item.productName} (đã mua {item.quantity})
        <input type="number" min="0" max={item.quantity} step="1" defaultValue="0" name={"quantity-" + item.productId} />
      </label>)}
      <label>Lý do đổi trả<textarea name="reason" required maxLength={1000} rows={3} /></label>
      {error && <p role="alert">{error}</p>}
      <button className="uc6-btn-primary" disabled={busy}>{busy ? "Đang gửi…" : "Gửi yêu cầu đổi trả"}</button>
    </form>
  </details>;
}
