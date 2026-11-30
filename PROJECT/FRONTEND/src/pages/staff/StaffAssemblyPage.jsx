import { useEffect, useState } from "react";
import { fetchStaffAssemblyRequests, updateStaffAssemblyStatus } from "../../services/api.js";
import { formatPrice } from "../../utils/format.js";

const statusLabels = {
  pending: "Chờ tư vấn",
  contacted: "Đã liên hệ",
  completed: "Đã hoàn thành",
  cancelled: "Đã hủy",
};
const nextStatuses = { pending: ["contacted", "cancelled"], contacted: ["completed", "cancelled"] };

export function StaffAssemblyPage() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [updating, setUpdating] = useState(null);

  useEffect(() => {
    let active = true;
    fetchStaffAssemblyRequests().then((data) => {
      if (active) setRequests(data || []);
    }).catch((failure) => {
      if (active) setError(failure.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [reload]);

  async function updateStatus(request, status) {
    setError("");
    setUpdating(request.id);
    try {
      const updated = await updateStaffAssemblyStatus(request.id, request.status, status);
      setRequests((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setUpdating(null);
    }
  }

  return (
    <section className="assembly-request-list">
      <div className="section-heading">
        <h1>Yêu cầu lắp ráp</h1>
        <button className="stf-btn-outline" type="button" disabled={loading || Boolean(updating)} onClick={() => {
          setError("");
          setLoading(true);
          setReload((value) => value + 1);
        }}>Tải lại</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <p role="status">Đang tải yêu cầu…</p> : !error && !requests.length && <p>Chưa có yêu cầu lắp ráp.</p>}
      {requests.map((request) => (
        <article className="assembly-request-card" key={request.id}>
          <div className="assembly-request-head">
            <div><strong>{request.customerName}</strong><small>{request.id}</small></div>
            <span>{statusLabels[request.status]}</span>
          </div>
          <div className="assembly-request-info">
            <span>Điện thoại<a href={`tel:${request.phone.replace(/[^+\d]/g, "")}`}>{request.phone}</a></span>
            {request.email && <span>Email<a href={`mailto:${request.email}`}>{request.email}</a></span>}
            <span>Gói dịch vụ<strong>{request.serviceLevel === "stress-test" ? "Kiểm tra chuyên sâu" : "Tiêu chuẩn"}</strong></span>
            <span>Ngày gửi<strong>{new Date(request.createdAt).toLocaleString("vi-VN")}</strong></span>
          </div>
          {request.notes && <p className="assembly-request-notes">{request.notes}</p>}
          {request.needsCompatibilityReview && <p className="assembly-request-notes">Cần kiểm tra tương thích linh kiện.</p>}
          {request.productIds.length > 0 && (
            <ul>
              {request.productIds.map((id) => <li key={id}><a href={`/products/${encodeURIComponent(id)}`}>{id}</a></li>)}
            </ul>
          )}
          <div className="assembly-request-total">
            <span>Dự toán linh kiện {formatPrice(request.partsEstimate)}</span>
            <strong>Phí dịch vụ dự kiến {formatPrice(request.serviceFee)}</strong>
          </div>
          <div className="p7-success-actions">
            {(nextStatuses[request.status] || []).map((status) => (
              <button className="stf-btn-outline" key={status} type="button" disabled={Boolean(updating)}
                onClick={() => updateStatus(request, status)}>
                {{ contacted: "Đánh dấu đã liên hệ", completed: "Hoàn thành", cancelled: "Hủy yêu cầu" }[status]}
              </button>
            ))}
          </div>
        </article>
      ))}
    </section>
  );
}
