import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  closeStaffTicketV1,
  createStaffRma,
  downloadSupportAttachment,
  fetchAdminProductSpecs,
  updateSupportPresence,
  fetchStaffTicketDetails,
  replyStaffTicketV1,
  saveStaffTicketNotes,
} from "../../services/api.js";
import { useStaffWorkspace } from "./StaffLayout.jsx";

const CANNED_RESPONSES = [
  "Chào anh/chị, PCSTORE đã tiếp nhận yêu cầu và đang kiểm tra thông tin cho mình ngay ạ.",
  "Dạ sản phẩm này hiện còn sẵn hàng chính hãng, bảo hành 36 tháng và hỗ trợ 1 đổi 1 trong 30 ngày đầu ạ.",
  `Shop gửi anh/chị link tự tùy chỉnh cấu hình PC chuẩn tương thích: ${window.location.origin}/pc-builder`,
  "Dạ shop đã kiểm tra đơn hàng và gửi thông tin hướng dẫn đổi trả RMA. Anh/chị kiểm tra giúp shop nhé!",
];

function formatDateTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  });
}

function formatVnd(amount) {
  return `${new Intl.NumberFormat("vi-VN").format(Number(amount) || 0)}₫`;
}

function formatTicketCode(id) {
  return `#TK-${String(id || "").replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

function getTicketBucket(status) {
  const st = String(status || "").toLowerCase();
  if (st === "open") return "open";
  if (st === "pending") return "pending";
  return "resolved";
}

export function StaffSupportPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { tickets, loading, refreshData, updateTicketLocal } = useStaffWorkspace();

  // Col 1 state
  const [onlineActive, setOnlineActive] = useState(true);
  const [statusFilter, setStatusFilter] = useState("open");
  const [search, setSearch] = useState("");
  const [selectedTicketId, setSelectedTicketId] = useState(searchParams.get("ticket") || null);

  // Mobile pane switcher ("list" | "chat" | "info")
  const [mobilePane, setMobilePane] = useState("chat");

  // Col 2 state
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [showCanned, setShowCanned] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  // Col 3 state (Customer 360° & Product Specs JSONB)
  const [rightTab, setRightTab] = useState("customer"); // "customer" | "specs"
  const [details360, setDetails360] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [internalNotes, setInternalNotes] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);

  // Specs Lookup state
  const [specCategory, setSpecCategory] = useState("CPU");
  const [specSocket, setSpecSocket] = useState("");
  const [specRamType, setSpecRamType] = useState("");
  const [specSearch, setSpecSearch] = useState("");
  const [specResults, setSpecResults] = useState([]);
  const [specLoading, setSpecLoading] = useState(false);

  // Modals: Close Ticket & RMA Creation
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [closeNotes, setCloseNotes] = useState("");
  const [rmaModalOpen, setRmaModalOpen] = useState(false);
  const [rmaForm, setRmaForm] = useState({
    orderId: "",
    selectedItems: [],
    reason: "",
    assessmentResult: "Đủ điều kiện 1 đổi 1",
    resolutionOption: "Tạo đơn đổi mới 1-1",
    internalNotes: "",
  });
  const [rmaResult, setRmaResult] = useState(null);
  const [modalBusy, setModalBusy] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem("nova-role")?.toLowerCase() !== "staff") return;
    let active = true;
    const update = () => updateSupportPresence(onlineActive).catch(error => {
      if (active) setFeedback({ type: "error", text: error.message });
    });
    update();
    const timer = onlineActive ? setInterval(update, 30000) : null;
    return () => { active = false; clearInterval(timer); };
  }, [onlineActive]);

  // Poll new tickets/messages every 6s when online
  useEffect(() => {
    if (!onlineActive) return undefined;
    const timer = setInterval(() => {
      refreshData({ silent: true });
    }, 6000);
    return () => clearInterval(timer);
  }, [onlineActive, refreshData]);

  useEffect(() => {
    const paramId = searchParams.get("ticket");
    if (paramId) {
      setSelectedTicketId(paramId);
      const found = tickets.find((t) => t.id === paramId);
      if (found) setStatusFilter(getTicketBucket(found.status));
    }
  }, [searchParams, tickets]);

  const counts = useMemo(() => {
    let open = 0, pending = 0, resolved = 0;
    for (const t of tickets) {
      const b = getTicketBucket(t.status);
      if (b === "open") open += 1;
      else if (b === "pending") pending += 1;
      else resolved += 1;
    }
    return { open, pending, resolved };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return tickets.filter((ticket) => {
      if (getTicketBucket(ticket.status) !== statusFilter) return false;
      if (needle) {
        const hay = `${formatTicketCode(ticket.id)} ${ticket.customerName} ${ticket.customerPhone || ""} ${ticket.issueType}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [tickets, statusFilter, search]);

  const selectedTicket = useMemo(() => {
    if (selectedTicketId) {
      const direct = tickets.find((t) => t.id === selectedTicketId);
      if (direct) return direct;
    }
    return filteredTickets[0] || tickets[0] || null;
  }, [tickets, filteredTickets, selectedTicketId]);

  const loadTicketDetails = useCallback(async (ticketId) => {
    if (!ticketId) {
      setDetails360(null);
      return;
    }
    setDetailsLoading(true);
    try {
      const data = await fetchStaffTicketDetails(ticketId);
      setDetails360(data);
      setInternalNotes(data?.ticket?.resolutionNotes || "");
    } catch {
      setDetails360(null);
    } finally {
      setDetailsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedTicket?.id) {
      loadTicketDetails(selectedTicket.id);
    }
  }, [selectedTicket?.id, loadTicketDetails]);

  const loadSpecs = useCallback(async () => {
    setSpecLoading(true);
    try {
      const data = await fetchAdminProductSpecs({
        category: specCategory,
        socket: specSocket,
        ramType: specRamType,
        search: specSearch,
      });
      setSpecResults(Array.isArray(data) ? data : []);
    } catch {
      setSpecResults([]);
    } finally {
      setSpecLoading(false);
    }
  }, [specCategory, specSocket, specRamType, specSearch]);

  useEffect(() => {
    if (rightTab === "specs") {
      loadSpecs();
    }
  }, [rightTab, loadSpecs]);

  async function handleSendReply(event) {
    event.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;
    setSending(true);
    setFeedback({ type: "", text: "" });
    try {
      const updated = await replyStaffTicketV1(selectedTicket.id, replyText.trim());
      updateTicketLocal(updated);
      setReplyText("");
      setFeedback({ type: "success", text: "Đã gửi phản hồi tới khách hàng." });
    } catch (err) {
      setFeedback({ type: "error", text: err?.message || "Không thể gửi phản hồi." });
    } finally {
      setSending(false);
    }
  }

  async function handleSaveNotes() {
    if (!selectedTicket) return;
    setSavingNotes(true);
    try {
      await saveStaffTicketNotes(selectedTicket.id, internalNotes);
      setFeedback({ type: "success", text: "Đã lưu ghi chú nội bộ." });
    } catch (err) {
      setFeedback({ type: "error", text: err?.message || "Không thể lưu ghi chú." });
    } finally {
      setSavingNotes(false);
    }
  }

  async function handleCloseTicketSubmit(event) {
    event.preventDefault();
    if (!selectedTicket || !closeNotes.trim()) return;
    setModalBusy(true);
    try {
      const updated = await closeStaffTicketV1(selectedTicket.id, closeNotes.trim());
      updateTicketLocal(updated);
      setCloseModalOpen(false);
      setCloseNotes("");
      setInternalNotes(updated.resolutionNotes || "");
      setFeedback({ type: "success", text: `Đã hoàn tất phiếu ${formatTicketCode(selectedTicket.id)}.` });
    } catch (err) {
      setFeedback({ type: "error", text: err?.message || "Không thể hoàn tất phiếu hỗ trợ." });
    } finally {
      setModalBusy(false);
    }
  }

  function openRmaModal() {
    const linked = details360?.linkedOrder;
    const defaultItems = linked?.items?.map((i) => `${i.productName} (SKU: ${i.sku})`) || [];
    setRmaForm({
      orderId: linked?.id || selectedTicket?.orderId || "",
      selectedItems: defaultItems.slice(0, 1),
      reason: selectedTicket?.issueType || "",
      assessmentResult: "Đủ điều kiện 1 đổi 1",
      resolutionOption: "Tạo đơn đổi mới 1-1",
      internalNotes: internalNotes || "",
    });
    setRmaResult(null);
    setRmaModalOpen(true);
  }

  async function handleCreateRmaSubmit(event) {
    event.preventDefault();
    if (!rmaForm.orderId || rmaForm.selectedItems.length === 0 || !rmaForm.reason.trim()) return;
    setModalBusy(true);
    try {
      const created = await createStaffRma({
        orderId: rmaForm.orderId,
        ticketId: selectedTicket?.id || null,
        returnItems: rmaForm.selectedItems,
        reason: rmaForm.reason.trim(),
        assessmentResult: rmaForm.assessmentResult,
        resolutionOption: rmaForm.resolutionOption,
        internalNotes: rmaForm.internalNotes.trim() || null,
      });
      setRmaResult(created);
      if (selectedTicket?.id) loadTicketDetails(selectedTicket.id);
      refreshData({ silent: true });
    } catch (err) {
      setFeedback({ type: "error", text: err?.message || "Không thể tạo phiếu RMA." });
    } finally {
      setModalBusy(false);
    }
  }

  const linkedOrder = details360?.linkedOrder || null;

  return (
    <div className="uc10-wrap">
      {/* Mobile/Tablet 3-pane switcher */}
      <div className="uc10-mobile-tabs">
        <button type="button" className={mobilePane === "list" ? "is-active" : ""} onClick={() => setMobilePane("list")}>
          Ticket ({counts.open + counts.pending})
        </button>
        <button type="button" className={mobilePane === "chat" ? "is-active" : ""} onClick={() => setMobilePane("chat")}>
          Hội thoại
        </button>
        <button type="button" className={mobilePane === "info" ? "is-active" : ""} onClick={() => setMobilePane("info")}>
          Khách 360° &amp; Thông số
        </button>
      </div>

      <div className="uc10-helpdesk-3col">
        {/* ================= COL 1 (25%): TICKET LIST ================= */}
        <section className={`uc10-col uc10-col-list ${mobilePane === "list" ? "is-mobile-show" : ""}`}>
          <div className="uc10-col-top">
            <label className="uc10-online-toggle">
              <input
                type="checkbox"
                checked={onlineActive}
                onChange={(e) => setOnlineActive(e.target.checked)}
              />
              <span className={`uc10-dot ${onlineActive ? "is-on" : ""}`} />
              <strong>{onlineActive ? "Đang trực tuyến (Active)" : "Tạm ngưng nhận chat"}</strong>
            </label>

            <div className="uc10-status-tabs">
              <button type="button" className={statusFilter === "open" ? "is-active" : ""} onClick={() => setStatusFilter("open")}>
                Chờ tiếp nhận <em>{counts.open}</em>
              </button>
              <button type="button" className={statusFilter === "pending" ? "is-active" : ""} onClick={() => setStatusFilter("pending")}>
                Đang xử lý <em>{counts.pending}</em>
              </button>
              <button type="button" className={statusFilter === "resolved" ? "is-active" : ""} onClick={() => setStatusFilter("resolved")}>
                Đã giải quyết <em>{counts.resolved}</em>
              </button>
            </div>

            <input
              type="search"
              className="stf-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên khách, SĐT, #TK-..."
            />
          </div>

          <div className="uc10-scroll">
            {loading ? (
              <div className="stf-empty">Đang tải danh sách Ticket…</div>
            ) : filteredTickets.length === 0 ? (
              <div className="stf-empty">Không có Ticket nào trong mục này.</div>
            ) : (
              filteredTickets.map((ticket) => {
                const active = selectedTicket?.id === ticket.id;
                const isComplaint = /khiếu nại|đổi trả|bảo hành|rma/i.test(ticket.issueType);
                const isUnread = getTicketBucket(ticket.status) === "open";
                const lastMsg = ticket.messages?.[ticket.messages.length - 1];
                return (
                  <button
                    key={ticket.id}
                    type="button"
                    className={`uc10-tk-card ${active ? "is-active" : ""}`}
                    onClick={() => {
                      setSelectedTicketId(ticket.id);
                      setMobilePane("chat");
                      setFeedback({ type: "", text: "" });
                    }}
                  >
                    <div className="uc10-tk-top">
                      <span className={`uc10-issue-pill ${isComplaint ? "is-red" : "is-info"}`}>
                        {isComplaint ? `! ${ticket.issueType}` : ticket.issueType}
                      </span>
                      {isUnread && <span className="uc10-unread-dot" title="Chưa tiếp nhận" />}
                    </div>
                    <div className="uc10-tk-name">
                      <strong>{ticket.customerName}</strong>
                      <small>{ticket.assignedStaffName || "Chưa phân công"}</small>
                      <span>{formatTicketCode(ticket.id)}</span>
                    </div>
                    {lastMsg && <div className="uc10-tk-preview">{lastMsg.message}</div>}
                    <div className="uc10-tk-foot">
                      <span>{ticket.customerPhone || ticket.customerEmail}</span>
                      <span>{formatDateTime(ticket.updatedAt)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* ================= COL 2 (45%): CHAT & QUICK ACTIONS ================= */}
        <section className={`uc10-col uc10-col-chat ${mobilePane === "chat" ? "is-mobile-show" : ""}`}>
          {!selectedTicket ? (
            <div className="stf-empty">Chọn một Ticket ở cột trái để bắt đầu hỗ trợ.</div>
          ) : (
            <>
              <header className="uc10-chat-head">
                <div>
                  <div className="uc10-chat-title-row">
                    <h2>{selectedTicket.customerName}</h2>
                    <span className="stf-code">{formatTicketCode(selectedTicket.id)}</span>
                    <span className={`stf-pill ${getTicketBucket(selectedTicket.status) === "resolved" ? "is-green" : "is-amber"}`}>
                      {selectedTicket.status}
                    </span>
                  </div>
                  <small>{selectedTicket.issueType}</small>
                </div>

                <div className="uc10-chat-actions">
                  <button
                    type="button"
                    className="uc10-btn-rma"
                    disabled={!linkedOrder && !selectedTicket.orderId}
                    title={linkedOrder || selectedTicket.orderId ? "Tạo phiếu đổi trả RMA" : "Ticket này chưa gắn đơn hàng"}
                    onClick={openRmaModal}
                  >
                    Tạo phiếu RMA
                  </button>
                  {getTicketBucket(selectedTicket.status) !== "resolved" && (
                    <button
                      type="button"
                      className="uc10-btn-dark"
                      onClick={() => {
                        setCloseNotes(internalNotes || "");
                        setCloseModalOpen(true);
                      }}
                    >
                      Hoàn tất hỗ trợ
                    </button>
                  )}
                </div>
              </header>

              {feedback.text && (
                <div className={feedback.type === "error" ? "stf-toast-error" : "stf-toast-success"}>
                  {feedback.text}
                </div>
              )}

              {selectedTicket.attachmentName && (
                <button type="button" className="stf-btn-outline" onClick={() =>
                  downloadSupportAttachment(selectedTicket.id, selectedTicket.attachmentName)
                    .catch((error) => setFeedback({ type: "error", text: error.message }))}>
                  Tải tệp {selectedTicket.attachmentName}
                </button>
              )}
              <div className="uc10-messages">
                {(selectedTicket.messages || []).map((msg) => {
                  const isStaff = (msg.senderRole || "").toLowerCase() !== "customer";
                  return (
                    <div key={msg.id} className={`stf-chat-bubble-wrap ${isStaff ? "is-staff" : "is-customer"}`}>
                      <div className="stf-chat-meta">
                        <strong>{msg.senderName}</strong>
                        <span>{formatDateTime(msg.sentAt)}</span>
                      </div>
                      <div className="stf-chat-bubble">{msg.message}</div>
                    </div>
                  );
                })}
              </div>

              {/* Quick Actions Bar */}
              <div className="uc10-quick-bar">
                <button
                  type="button"
                  onClick={() =>
                    setReplyText((prev) =>
                      `${prev ? `${prev}\n` : ""}Link công cụ Build PC tương thích 4 lớp của PCSTORE: ${window.location.origin}/build-pc`,
                    )
                  }
                >
                  + Gửi liên kết cấu hình PC
                </button>
                <div className="uc10-canned-wrap">
                  <button type="button" onClick={() => setShowCanned((v) => !v)}>
                    + Mẫu trả lời nhanh
                  </button>
                  {showCanned && (
                    <div className="uc10-canned-menu">
                      {CANNED_RESPONSES.map((text, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setReplyText(text);
                            setShowCanned(false);
                          }}
                        >
                          {text}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRightTab("specs");
                    setMobilePane("info");
                  }}
                >
                  + Tra cứu thông số kỹ thuật
                </button>
              </div>

              <form className="stf-chat-composer" onSubmit={handleSendReply}>
                <textarea
                  rows="2"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Nhập tin nhắn tư vấn hoặc hướng dẫn bảo hành cho khách hàng..."
                  disabled={sending}
                />
                <div className="stf-chat-composer-foot">
                  <span className="stf-cell-sub">Tin nhắn đẩy trực tiếp về khung chat khách hàng.</span>
                  <button type="submit" className="stf-btn-primary" disabled={sending || !replyText.trim()}>
                    {sending ? "Đang gửi…" : "Gửi phản hồi"}
                  </button>
                </div>
              </form>
            </>
          )}
        </section>

        {/* ================= COL 3 (30%): CUSTOMER 360° & JSONB SPECS ================= */}
        <section className={`uc10-col uc10-col-right ${mobilePane === "info" ? "is-mobile-show" : ""}`}>
          <div className="uc10-right-tabs">
            <button type="button" className={rightTab === "customer" ? "is-active" : ""} onClick={() => setRightTab("customer")}>
              Hồ sơ &amp; Đơn hàng
            </button>
            <button type="button" className={rightTab === "specs" ? "is-active" : ""} onClick={() => setRightTab("specs")}>
              Tra cứu Thông số (JSONB)
            </button>
          </div>

          <div className="uc10-scroll uc10-right-body">
            {rightTab === "customer" ? (
              detailsLoading ? (
                <div className="stf-empty">Đang tải hồ sơ 360°…</div>
              ) : !selectedTicket ? (
                <div className="stf-empty">Chưa chọn Ticket.</div>
              ) : (
                <>
                  <div className="uc10-info-card">
                    <h3>Hồ sơ khách hàng</h3>
                    <p><strong>Họ tên:</strong> {selectedTicket.customerName}</p>
                    <p><strong>SĐT:</strong> {selectedTicket.customerPhone || "—"}</p>
                    <p><strong>Email:</strong> {selectedTicket.customerEmail}</p>
                    <p><strong>Địa chỉ:</strong> {details360?.customerAddress || "Chưa cập nhật"}</p>
                  </div>

                  {linkedOrder ? (
                    <div className="uc10-info-card">
                      <div className="uc10-card-inline-head">
                        <h3>Đơn hàng liên quan</h3>
                        <button
                          type="button"
                          className="stf-link-btn"
                          onClick={() => navigate(`/staff/orders?order=${linkedOrder.id}`)}
                        >
                          Mở đơn ›
                        </button>
                      </div>
                      <p>
                        <strong>{linkedOrder.orderCode}</strong> ·{" "}
                        <span className="stf-pill is-blue">{linkedOrder.status}</span>
                      </p>
                      <ul className="uc10-mini-items">
                        {(linkedOrder.items || []).map((item, idx) => (
                          <li key={idx}>
                            <span>{item.productName} ×{item.quantity}</span>
                            <strong>{formatVnd(item.unitPrice)}</strong>
                          </li>
                        ))}
                      </ul>
                      <div className="uc10-mini-total">
                        <span>Tổng đơn:</span>
                        <strong>{formatVnd(linkedOrder.total)}</strong>
                      </div>
                      {details360?.linkedRmas?.length > 0 && (
                        <div className="uc10-rma-tags">
                          {details360.linkedRmas.map((r) => (
                            <span key={r.id} className="stf-pill is-red">
                              {r.rmaCode} ({r.status})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="uc10-info-card">
                      <h3>Đơn hàng liên quan</h3>
                      <p className="stf-cell-sub">Ticket tư vấn mua mới / chưa gắn đơn hàng.</p>
                    </div>
                  )}

                  <div className="uc10-info-card">
                    <h3>Ghi chú nội bộ (Staff Notes)</h3>
                    <textarea
                      rows="3"
                      className="uc10-notes-area"
                      value={internalNotes}
                      onChange={(e) => setInternalNotes(e.target.value)}
                      placeholder="Ghi chú thẩm định kỹ thuật, hẹn gọi lại..."
                    />
                    <button
                      type="button"
                      className="stf-btn-outline stf-btn-sm"
                      disabled={savingNotes}
                      onClick={handleSaveNotes}
                    >
                      {savingNotes ? "Đang lưu…" : "Lưu ghi chú"}
                    </button>
                  </div>

                  {details360?.pastTickets?.length > 0 && (
                    <div className="uc10-info-card">
                      <h3>Lịch sử hỗ trợ ({details360.pastTickets.length})</h3>
                      <ul className="uc10-past-list">
                        {details360.pastTickets.map((pt) => (
                          <li key={pt.id}>
                            <button type="button" onClick={() => setSelectedTicketId(pt.id)}>
                              <strong>{pt.ticketCode}</strong> — {pt.issueType}
                              <small>{pt.status} · {formatDateTime(pt.createdAt)}</small>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )
            ) : (
              /* TAB B: JSONB PRODUCT SPECS LOOKUP */
              <div className="uc10-specs-pane">
                <div className="uc10-specs-filters">
                  <select value={specCategory} onChange={(e) => setSpecCategory(e.target.value)}>
                    <option value="all">Tất cả danh mục</option>
                    <option value="CPU">CPU</option>
                    <option value="Mainboard">Mainboard</option>
                    <option value="RAM">RAM</option>
                    <option value="Card màn hình">VGA - Card màn hình</option>
                    <option value="Nguồn">PSU - Nguồn</option>
                    <option value="SSD">SSD</option>
                    <option value="Case">Case</option>
                  </select>
                  <div className="uc10-specs-row2">
                    <input
                      value={specSocket}
                      onChange={(e) => setSpecSocket(e.target.value)}
                      placeholder="Socket (LGA1700, AM5...)"
                    />
                    <input
                      value={specRamType}
                      onChange={(e) => setSpecRamType(e.target.value)}
                      placeholder="RAM (DDR4, DDR5)"
                    />
                  </div>
                  <input
                    value={specSearch}
                    onChange={(e) => setSpecSearch(e.target.value)}
                    placeholder="Tìm tên sản phẩm, SKU, thông số..."
                  />
                </div>

                {specLoading ? (
                  <div className="stf-empty">Đang tra cứu thông số…</div>
                ) : specResults.length === 0 ? (
                  <div className="stf-empty">Không tìm thấy linh kiện khớp bộ lọc.</div>
                ) : (
                  <ul className="uc10-specs-list">
                    {specResults.map((prod) => (
                      <li key={prod.id} className="uc10-spec-item">
                        <div className="uc10-spec-top">
                          <strong>{prod.name}</strong>
                          <span className="stf-price">{formatVnd(prod.price)}</span>
                        </div>
                        <div className="uc10-spec-tags">
                          <span>SKU: {prod.sku}</span>
                          {prod.socket && <span>Socket: {prod.socket}</span>}
                          {prod.ramType && <span>{prod.ramType}</span>}
                          {prod.wattage && <span>{prod.wattage}W</span>}
                          <span>Kho: {prod.inStock}</span>
                        </div>
                        <button
                          type="button"
                          className="stf-btn-ghost stf-btn-sm"
                          onClick={() => {
                            setReplyText((prev) =>
                              `${prev ? `${prev}\n` : ""}Gợi ý linh kiện: ${prod.name} (Giá ${formatVnd(prod.price)}, ${prod.socket ? `Socket ${prod.socket}, ` : ""}${prod.ramType ? `${prod.ramType}, ` : ""}tồn kho: ${prod.inStock}).`,
                            );
                            setMobilePane("chat");
                          }}
                        >
                          + Chèn vào khung chat
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* ================= MODAL: CLOSE TICKET ================= */}
      {closeModalOpen && selectedTicket && (
        <div className="stf-modal-overlay" role="dialog" aria-modal="true">
          <div className="stf-modal" style={{ maxWidth: "480px" }}>
            <div className="stf-modal-head">
              <div>
                <h2>Hoàn tất hỗ trợ {formatTicketCode(selectedTicket.id)}</h2>
                <p>Nhập biên bản / tóm tắt kết quả xử lý trước khi đóng phiếu</p>
              </div>
              <button type="button" className="stf-modal-close" onClick={() => setCloseModalOpen(false)}>✕</button>
            </div>
            <form onSubmit={handleCloseTicketSubmit} className="stf-modal-body">
              <label className="stf-form-field">
                <span>Kết quả xử lý (resolution_notes) *</span>
                <textarea
                  rows="4"
                  required
                  value={closeNotes}
                  onChange={(e) => setCloseNotes(e.target.value)}
                  placeholder="VD: Đã tư vấn cấu hình phù hợp / Đã lập phiếu RMA đổi mới 1-1 cho khách..."
                />
              </label>
              <div className="stf-modal-foot" style={{ padding: "12px 0 0", background: "transparent" }}>
                <button type="button" className="stf-btn-ghost" onClick={() => setCloseModalOpen(false)}>Hủy</button>
                <button type="submit" className="stf-btn-primary" disabled={modalBusy || !closeNotes.trim()}>
                  {modalBusy ? "Đang lưu…" : "Xác nhận hoàn tất (RESOLVED)"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: 2-COLUMN RMA CREATION ================= */}
      {rmaModalOpen && (
        <div className="stf-modal-overlay" role="dialog" aria-modal="true">
          <div className="stf-modal" style={{ maxWidth: "820px" }}>
            <div className="stf-modal-head">
              <div>
                <h2>Xử lý Khiếu nại &amp; Lập phiếu Đổi trả (RMA)</h2>
                <p>Đơn hàng: <strong>{linkedOrder?.orderCode || rmaForm.orderId}</strong> — Tự động chuyển đơn sang RETURN_PROCESSING</p>
              </div>
              <button type="button" className="stf-modal-close" onClick={() => setRmaModalOpen(false)}>✕</button>
            </div>

            {rmaResult ? (
              <div className="stf-modal-body">
                <div className="stf-toast-success">
                  Đã lập phiếu <strong>{rmaResult.rmaCode}</strong> thành công! Đơn hàng đã chuyển sang trạng thái <strong>{rmaResult.orderStatus}</strong>.
                </div>
                <div className="uc10-info-card">
                  <h3>Hướng dẫn gửi linh kiện lỗi (Sẵn sàng gửi cho khách)</h3>
                  <p>{rmaResult.returnInstructions}</p>
                </div>
                <div className="stf-modal-foot" style={{ padding: "12px 0 0", background: "transparent" }}>
                  <button type="button" className="stf-btn-ghost" onClick={() => setRmaModalOpen(false)}>Đóng</button>
                  <button
                    type="button"
                    className="stf-btn-primary"
                    onClick={() => {
                      setReplyText(rmaResult.returnInstructions);
                      setRmaModalOpen(false);
                      setMobilePane("chat");
                    }}
                  >
                    Chèn hướng dẫn RMA vào khung chat
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateRmaSubmit} className="stf-modal-body">
                <div className="stf-order-info-grid">
                  {/* Left: Order info & defective items */}
                  <div className="uc10-rma-col">
                    <h3>1. Thông tin &amp; Sản phẩm lỗi</h3>
                    <p className="stf-cell-sub">
                      Khách hàng: <strong>{selectedTicket?.customerName}</strong> ({selectedTicket?.customerPhone || selectedTicket?.customerEmail})
                    </p>
                    <div className="uc10-rma-items">
                      {(linkedOrder?.items || []).map((item, idx) => {
                        const label = `${item.productName} (SKU: ${item.sku})`;
                        const checked = rmaForm.selectedItems.includes(label);
                        return (
                          <label key={idx} className="uc10-check-item">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                setRmaForm((prev) => ({
                                  ...prev,
                                  selectedItems: checked
                                    ? prev.selectedItems.filter((x) => x !== label)
                                    : [...prev.selectedItems, label],
                                }));
                              }}
                            />
                            <span>{label}</span>
                          </label>
                        );
                      })}
                    </div>
                    <label className="stf-form-field">
                      <span>Lý do khiếu nại / mô tả lỗi *</span>
                      <textarea
                        rows="3"
                        required
                        value={rmaForm.reason}
                        onChange={(e) => setRmaForm({ ...rmaForm, reason: e.target.value })}
                        placeholder="VD: Quạt VGA kêu lớn / lỗi xuất hình ngay sau khi mở hộp..."
                      />
                    </label>
                  </div>

                  {/* Right: Assessment & Resolution */}
                  <div className="uc10-rma-col">
                    <h3>2. Thẩm định &amp; Hướng giải quyết</h3>
                    <div className="uc10-radio-group">
                      {["Đủ điều kiện 1 đổi 1", "Chuyển kỹ thuật kiểm tra", "Từ chối do lỗi người dùng"].map((opt) => (
                        <label key={opt} className="uc10-check-item">
                          <input
                            type="radio"
                            name="rmaAssessment"
                            checked={rmaForm.assessmentResult === opt}
                            onChange={() => setRmaForm({ ...rmaForm, assessmentResult: opt })}
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>

                    <label className="stf-form-field">
                      <span>Phương án xử lý</span>
                      <select
                        value={rmaForm.resolutionOption}
                        onChange={(e) => setRmaForm({ ...rmaForm, resolutionOption: e.target.value })}
                      >
                        <option value="Tạo đơn đổi mới 1-1">Tạo đơn đổi mới 1-1</option>
                        <option value="Hoàn tiền 100%">Hoàn tiền 100%</option>
                        <option value="Gửi bảo hành hãng">Gửi bảo hành hãng</option>
                      </select>
                    </label>

                    <label className="stf-form-field">
                      <span>Ghi chú nội bộ</span>
                      <textarea
                        rows="2"
                        value={rmaForm.internalNotes}
                        onChange={(e) => setRmaForm({ ...rmaForm, internalNotes: e.target.value })}
                        placeholder="Ghi chú cho kho / trung tâm bảo hành..."
                      />
                    </label>
                  </div>
                </div>

                <div className="stf-modal-foot" style={{ padding: "12px 0 0", background: "transparent" }}>
                  <button type="button" className="stf-btn-ghost" onClick={() => setRmaModalOpen(false)}>Hủy</button>
                  <button
                    type="submit"
                    className="stf-btn-primary"
                    disabled={modalBusy || rmaForm.selectedItems.length === 0 || !rmaForm.reason.trim()}
                  >
                    {modalBusy ? "Đang tạo phiếu…" : "Xác nhận lập phiếu RMA"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
