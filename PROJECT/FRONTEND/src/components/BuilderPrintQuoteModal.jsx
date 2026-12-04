import { useEffect, useMemo } from "react";
import { formatPrice } from "../utils/format.js";
import "./BuilderPrintQuoteModal.css";

const SLOT_SHORT = {
  CPU: "CPU",
  Mainboard: "Mainboard",
  RAM: "RAM",
  VGA: "VGA",
  SSD: "SSD / HDD",
  PSU: "Nguồn PSU",
  Case: "Vỏ Case",
  Cooling: "Tản nhiệt",
  Monitor: "Màn hình",
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildCompactPrintHtml({ parts, totalCost, report, quoteCode, createdAt }) {
  const statusText =
    report?.overallStatus === "ERROR"
      ? "Cần kiểm tra tương thích"
      : report?.overallStatus === "WARNING"
        ? "Tương thích (có lưu ý nhỏ)"
        : "Đạt chuẩn tương thích 4 lớp";

  const rowsHtml = parts
    .map((item, idx) => {
      const qty = Number(item.quantity) || 1;
      const unit = Number(item.price) || 0;
      const lineTotal = unit * qty;
      return `
        <tr>
          <td class="c">${idx + 1}</td>
          <td class="slot">${escapeHtml(SLOT_SHORT[item.slot] || item.slot)}</td>
          <td>
            <div class="name">${escapeHtml(item.name)}</div>
            <div class="sku">Mã: ${escapeHtml(item.sku || item.id || "—")}</div>
          </td>
          <td class="c">${escapeHtml(item.warranty || "36 Tháng")}</td>
          <td class="c">${qty}</td>
          <td class="r">${escapeHtml(formatPrice(unit))}</td>
          <td class="r b">${escapeHtml(formatPrice(lineTotal))}</td>
        </tr>`;
    })
    .join("");

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Báo giá cấu hình PC - ${escapeHtml(quoteCode)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Be Vietnam Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #111827;
      font-size: 12px;
      line-height: 1.4;
      background: #fff;
    }
    .sheet { max-width: 780px; margin: 0 auto; }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      padding-bottom: 10px;
      border-bottom: 2px solid #d70018;
      margin-bottom: 12px;
    }
    .brand { font-size: 18px; font-weight: 800; color: #111827; letter-spacing: -0.02em; }
    .brand span { color: #d70018; }
    .sub { font-size: 11px; color: #4b5563; margin-top: 2px; }
    .meta { text-align: right; font-size: 11px; color: #374151; }
    .meta strong { display: block; font-size: 13px; color: #111827; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    th {
      background: #f3f4f6;
      color: #111827;
      font-weight: 700;
      font-size: 11px;
      text-transform: uppercase;
      padding: 7px 6px;
      border: 1px solid #d1d5db;
      text-align: left;
    }
    td {
      padding: 6px;
      border: 1px solid #e5e7eb;
      vertical-align: middle;
    }
    .c { text-align: center; white-space: nowrap; }
    .r { text-align: right; white-space: nowrap; }
    .b { font-weight: 700; }
    .slot { font-weight: 700; color: #374151; white-space: nowrap; }
    .name { font-weight: 600; color: #111827; }
    .sku { font-size: 10.5px; color: #6b7280; }
    .summary {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 12px;
      padding: 10px 12px;
      background: #f9fafb;
      border: 1px solid #e5e7eb;
      border-radius: 6px;
    }
    .tech { font-size: 11.5px; color: #374151; }
    .tech strong { color: #111827; }
    .total { text-align: right; }
    .total small { display: block; font-size: 11px; color: #6b7280; }
    .total strong { font-size: 18px; color: #d70018; font-weight: 800; }
    .foot {
      margin-top: 12px;
      padding-top: 8px;
      border-top: 1px dashed #d1d5db;
      display: flex;
      justify-content: space-between;
      font-size: 10.5px;
      color: #6b7280;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="head">
      <div>
        <div class="brand">PCSTORE<span>.VN</span></div>
        <div class="sub">Báo giá cấu hình PC chính hãng · Hotline: 1900 6868</div>
      </div>
      <div class="meta">
        <strong>PHIẾU BÁO GIÁ CẤU HÌNH PC</strong>
        Mã: ${escapeHtml(quoteCode)} · Ngày: ${escapeHtml(createdAt)}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th class="c" style="width:32px">STT</th>
          <th style="width:86px">Nhóm</th>
          <th>Tên linh kiện</th>
          <th class="c" style="width:74px">Bảo hành</th>
          <th class="c" style="width:34px">SL</th>
          <th class="r" style="width:94px">Đơn giá</th>
          <th class="r" style="width:102px">Thành tiền</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="summary">
      <div class="tech">
        <div><strong>Tương thích:</strong> ${escapeHtml(statusText)}</div>
        <div><strong>Công suất ước tính:</strong> ~${Number(report?.estimatedWattage) || 0}W · <strong>Nguồn đề xuất:</strong> ≥ ${Number(report?.recommendedPsuWatt) || 0}W</div>
      </div>
      <div class="total">
        <small>Tổng chi phí dự tính (${parts.length} linh kiện)</small>
        <strong>${escapeHtml(formatPrice(totalCost))}</strong>
      </div>
    </div>

    <div class="foot">
      <span>Giá đã bao gồm VAT · Miễn phí lắp ráp &amp; cài đặt cơ bản tại showroom.</span>
      <span>Báo giá tham khảo theo giá kho tại thời điểm lập.</span>
    </div>
  </div>
</body>
</html>`;
}

function triggerCompactPrint(payload) {
  const html = buildCompactPrintHtml(payload);
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => {
    setTimeout(() => iframe.remove(), 500);
  };
  iframe.contentWindow.onafterprint = cleanup;
  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(cleanup, 3000);
  }, 120);
}

export function BuilderPrintQuoteModal({ open, parts, totalCost, report, onClose }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const quoteMeta = useMemo(() => {
    if (!open) return { quoteCode: "", createdAt: "" };
    const now = new Date();
    return {
      quoteCode: `PC-${now.getTime().toString().slice(-6)}`,
      createdAt: now.toLocaleString("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
  }, [open]);

  if (!open) return null;

  const statusText =
    report?.overallStatus === "ERROR"
      ? "Cần kiểm tra tương thích"
      : report?.overallStatus === "WARNING"
        ? "Tương thích (có lưu ý nhỏ)"
        : "Đạt chuẩn tương thích 4 lớp";

  return (
    <div
      className="bpq-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Xem trước bản in báo giá cấu hình PC"
      onClick={onClose}
    >
      <div className="bpq-modal" onClick={(e) => e.stopPropagation()}>
        <header className="bpq-topbar">
          <div>
            <h3>Bản in báo giá ngắn gọn (1 trang A4)</h3>
            <p>Chỉ hiển thị các linh kiện đã chọn, gọn nhẹ để in hoặc lưu PDF.</p>
          </div>
          <div className="bpq-actions">
            <button
              type="button"
              className="bpq-btn-print"
              disabled={!parts.length}
              onClick={() =>
                triggerCompactPrint({
                  parts,
                  totalCost,
                  report,
                  quoteCode: quoteMeta.quoteCode,
                  createdAt: quoteMeta.createdAt,
                })
              }
            >
              🖨 In ngay
            </button>
            <button type="button" className="bpq-btn-close" onClick={onClose} aria-label="Đóng">
              ×
            </button>
          </div>
        </header>

        <div className="bpq-body">
          {parts.length === 0 ? (
            <div className="bpq-empty">Bạn chưa chọn linh kiện nào để in báo giá.</div>
          ) : (
            <div className="bpq-paper">
              <div className="bpq-paper-head">
                <div>
                  <div className="bpq-brand">
                    PCSTORE<span>.VN</span>
                  </div>
                  <div className="bpq-brand-sub">Báo giá cấu hình PC chính hãng · Hotline: 1900 6868</div>
                </div>
                <div className="bpq-meta">
                  <strong>PHIẾU BÁO GIÁ CẤU HÌNH PC</strong>
                  <span>
                    Mã: {quoteMeta.quoteCode} · {quoteMeta.createdAt}
                  </span>
                </div>
              </div>

              <div className="bpq-table-wrap">
                <table className="bpq-table">
                  <thead>
                    <tr>
                      <th className="is-center">#</th>
                      <th>Nhóm</th>
                      <th>Tên linh kiện</th>
                      <th className="is-center">BH</th>
                      <th className="is-center">SL</th>
                      <th className="is-right">Đơn giá</th>
                      <th className="is-right">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parts.map((item, idx) => {
                      const qty = Number(item.quantity) || 1;
                      const unit = Number(item.price) || 0;
                      return (
                        <tr key={`${item.slot}-${item.id || idx}`}>
                          <td className="is-center">{idx + 1}</td>
                          <td className="bpq-slot">{SLOT_SHORT[item.slot] || item.slot}</td>
                          <td>
                            <div className="bpq-name">{item.name}</div>
                            <div className="bpq-sku">Mã: {item.sku || item.id || "—"}</div>
                          </td>
                          <td className="is-center">{item.warranty || "36 Tháng"}</td>
                          <td className="is-center">{qty}</td>
                          <td className="is-right">{formatPrice(unit)}</td>
                          <td className="is-right is-bold">{formatPrice(unit * qty)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="bpq-summary">
                <div className="bpq-tech">
                  <div>
                    <strong>Tương thích:</strong> {statusText}
                  </div>
                  <div>
                    <strong>Công suất:</strong> ~{Number(report?.estimatedWattage) || 0}W ·{" "}
                    <strong>PSU đề xuất:</strong> ≥ {Number(report?.recommendedPsuWatt) || 0}W
                  </div>
                </div>
                <div className="bpq-total">
                  <small>Tổng chi phí ({parts.length} linh kiện)</small>
                  <strong>{formatPrice(totalCost)}</strong>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
