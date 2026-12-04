import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useCart } from "@store/context/CartContext.jsx";
import {
  addCartItemsBulk,
  consultAiPc,
  consultAiPcStream,
  rateAiConsultLog,
} from "@store/services/api.js";
import { formatPrice, writeStorage } from "@store/utils/format.js";
import "./chat-assistant.css";

const QUICK_PROMPTS = [
  "PC Gaming 15 - 20 triệu",
  "PC Render Đồ họa 3D 30 triệu",
  "PC Văn phòng mượt 10 triệu",
];

const WELCOME_MESSAGE = {
  id: "welcome",
  sender: "ai",
  text: "Bạn muốn hỏi về linh kiện hay lên cấu hình? Bạn có thể nhắn “PC gaming 30 triệu, CPU Intel, RAM 32GB” rồi yêu cầu đổi từng phần.",
};

function mapSlotKey(product) {
  const raw = `${product.type || ""} ${product.category || ""}`.toLowerCase();
  if ((raw.includes("màn hình") || raw.includes("monitor")) && !raw.includes("card màn hình")) {
    return { slot: "Monitor", short: "Màn hình" };
  }
  if (raw.includes("cpu") && !raw.includes("tản")) return { slot: "CPU", short: "CPU" };
  if (raw.includes("main")) return { slot: "Mainboard", short: "Main" };
  if (raw.includes("ram")) return { slot: "RAM", short: "RAM" };
  if (raw.includes("vga") || raw.includes("card")) return { slot: "VGA", short: "VGA" };
  if (raw.includes("ssd") || raw.includes("ổ cứng")) return { slot: "SSD", short: "SSD" };
  if (raw.includes("psu") || raw.includes("nguồn")) return { slot: "PSU", short: "PSU" };
  if (raw.includes("case") || raw.includes("vỏ")) return { slot: "Case", short: "Case" };
  if (raw.includes("tản") || raw.includes("cool")) return { slot: "Cooling", short: "Tản" };
  return { slot: product.category || "Linh kiện", short: product.type || "LK" };
}

export function ChatAssistant() {
  const navigate = useNavigate();
  const location = useLocation();
  const { items: cartItems, addItem, refreshCart } = useCart();

  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [toolStatus, setToolStatus] = useState("");
  const [busyBuildId, setBusyBuildId] = useState(null);
  const [toast, setToast] = useState({ type: "", text: "" });
  const [ratings, setRatings] = useState({});
  const sessionIdRef = useRef(`sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const bodyRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => {
    if (!bodyRef.current) return;
    bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [messages, loading, open]);

  useEffect(() => {
    if (!toast.text) return undefined;
    const timer = setTimeout(() => setToast({ type: "", text: "" }), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  function handleReset() {
    setMessages([WELCOME_MESSAGE]);
    setRatings({});
    setInput("");
    setToolStatus("");
    setToast({ type: "", text: "" });
    sessionIdRef.current = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function handleQuickAddSingle(prod) {
    if (addItem(prod)) {
      setToast({ type: "success", text: `Đã thêm "${prod.name}" vào giỏ hàng!` });
    }
  }

  async function sendPrompt(rawText) {
    const promptText = rawText.trim();
    if (!promptText || loading) return;

    const userMsg = {
      id: `user-${Date.now()}`,
      sender: "user",
      text: promptText,
    };
    const streamMsgId = `ai-stream-${Date.now()}`;
    const recentMessages = messages
      .filter((m) => m.sender === "user")
      .slice(-4)
      .map((m) => m.text);

    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: streamMsgId, sender: "ai", text: "", streaming: true },
    ]);
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    setLoading(true);
    setToolStatus("Đang phân tích nhu cầu...");

    try {
      const lastBuild = [...messages].reverse().find((item) => item.build)?.build;
      const previousProductIds = lastBuild?.products.map((product) => product.id) ?? [];
      const cartProductIds = (cartItems || []).map((ci) => ci.product?.id).filter(Boolean);
      const lastReply = [...messages].reverse().find((item) => item.sender === "ai" && item.id !== "welcome");
      const lastAnswer = [lastReply?.text, lastReply?.build?.analysis].filter(Boolean).join("\n").slice(0, 2400);

      let payload = null;
      try {
        payload = await consultAiPcStream({
          promptText,
          sessionId: sessionIdRef.current,
          recentMessages,
          previousProductIds,
          cartProductIds,
          lastAnswer,
          onStatus: (statusText) => setToolStatus(statusText),
          onDelta: (chunk) => {
            setToolStatus("");
            setMessages((prev) =>
              prev.map((m) => (m.id === streamMsgId ? { ...m, text: `${m.text}${chunk}` } : m)),
            );
          },
        });
      } catch {
        // Fallback to non-streaming endpoint if SSE is unavailable
        const data = await consultAiPc({ promptText, recentMessages, previousProductIds, lastAnswer });
        payload = {
          consultLogId: data.consultLogId,
          reply: data.reply,
          products: [],
          build:
            Array.isArray(data.recommendedProducts) && data.recommendedProducts.length > 0
              ? {
                  title: data.buildTitle || "Cấu hình PC AI đề xuất",
                  totalPrice: data.totalPrice,
                  totalTdp: data.totalTdp,
                  recommendedPsuWatt: data.recommendedPsuWatt,
                  isCompatible: data.isCompatible,
                  compatibilitySummary: data.compatibilitySummary,
                  analysis: data.analysis,
                  products: data.recommendedProducts,
                }
              : null,
          cartAdded: [],
          orderStatus: null,
        };
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === streamMsgId
            ? {
                ...m,
                id: payload?.consultLogId || streamMsgId,
                consultLogId: payload?.consultLogId,
                text: payload?.reply || m.text || "Mình đã kiểm tra thông tin cho bạn.",
                streaming: false,
                products: Array.isArray(payload?.products) && payload.products.length > 0 ? payload.products : null,
                build: payload?.build || null,
                orderStatus: payload?.orderStatus || null,
              }
            : m,
        ),
      );

      if (payload?.cartAdded?.length && sessionStorage.getItem("nova-access-token")) {
        await refreshCart();
        setToast({
          type: "success",
          text: `AI đã thêm ${payload.cartAdded.length} linh kiện vào giỏ hàng!`,
        });
      }
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === streamMsgId
            ? {
                ...m,
                streaming: false,
                text:
                  err?.message ||
                  "Hiện không thể kết nối tới dịch vụ AI tư vấn. Vui lòng kiểm tra Backend API và thử lại.",
              }
            : m,
        ),
      );
    } finally {
      setLoading(false);
      setToolStatus("");
    }
  }

  function handleKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      sendPrompt(input);
    }
  }

  function handleTextareaInput(event) {
    setInput(event.target.value);
    event.target.style.height = "auto";
    event.target.style.height = `${Math.min(event.target.scrollHeight, 110)}px`;
  }

  async function handleAddBuildToCart(messageId, build) {
    const token = sessionStorage.getItem("nova-access-token");
    const role = (sessionStorage.getItem("nova-role") || "").toLowerCase();

    if (!token || !role) {
      setToast({ type: "error", text: "Vui lòng đăng nhập tài khoản Khách hàng để thêm cấu hình vào giỏ hàng." });
      const returnUrl = encodeURIComponent(`${location.pathname}${location.search}`);
      setTimeout(() => {
        setOpen(false);
        navigate(`/login?returnUrl=${returnUrl}`);
      }, 650);
      return;
    }

    if (role !== "customer") {
      setToast({
        type: "error",
        text: "Chỉ tài khoản Khách hàng (Customer) mới được phép thêm sản phẩm vào giỏ hàng.",
      });
      return;
    }

    setBusyBuildId(messageId);
    try {
      const productIds = build.products.map((p) => p.id);
      const result = await addCartItemsBulk(productIds);
      const added = result?.addedItems || [];
      const skipped = result?.skippedItems || [];
      await refreshCart();

      if (skipped.length > 0) {
        setToast({
          type: "success",
          text: `Đã thêm ${added.length} linh kiện vào giỏ (${skipped.length} món đã hết hàng).`,
        });
      } else {
        setToast({
          type: "success",
          text: `Đã thêm toàn bộ ${added.length} linh kiện vào giỏ hàng thành công!`,
        });
      }
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể thêm cấu hình vào giỏ hàng." });
    } finally {
      setBusyBuildId(null);
    }
  }

  function handleSendToBuilder(build) {
    const mappedParts = {};
    for (const product of build.products) {
      const { slot } = mapSlotKey(product);
      mappedParts[slot] = {
        id: product.id,
        sku: product.sku || product.id,
        name: product.name,
        socket: product.socket || undefined,
        ramType: product.ramType || undefined,
        ramSupport: product.ramType || undefined,
        tdp: product.wattage || undefined,
        wattage: product.wattage || undefined,
        specs: Array.isArray(product.specs) ? product.specs : [],
        warranty: "36 Tháng",
        price: product.price,
        quantity: 1,
        image: product.image || "/images/catalog-placeholder.svg",
        inStock: product.inStock,
      };
    }

    writeStorage("pcstore-builder-parts", mappedParts);
    window.dispatchEvent(new Event("pcstore-builder-sync"));
    setOpen(false);
    navigate("/build-pc");
  }

  async function handleRate(consultLogId, value) {
    if (!consultLogId) return;
    setRatings((prev) => ({ ...prev, [consultLogId]: value }));
    try {
      await rateAiConsultLog(consultLogId, value);
    } catch {
      // keep optimistic UI rating
    }
  }

  return (
    <>
      {/* Floating Trigger Button (z-40) */}
      {(!open || minimized) && (
        <button
          type="button"
          className="uc7-fab"
          onClick={() => {
            setOpen(true);
            setMinimized(false);
          }}
          aria-label="Mở trợ lý AI tư vấn cấu hình PC"
        >
          <span className="uc7-fab-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="22" height="22">
              <rect x="3" y="8" width="18" height="11" rx="3" />
              <path d="M12 2v4M8 13h.01M16 13h.01M9 16c1.5 1 4.5 1 6 0" />
            </svg>
          </span>
          <span className="uc7-fab-label">Tư vấn cấu hình PC bằng AI</span>
        </button>
      )}

      {/* Side Drawer (z-50) */}
      {open && !minimized && (
        <aside className="uc7-drawer" role="dialog" aria-label="PCSTORE AI Consultant">
          <header className="uc7-header">
            <div className="uc7-header-left">
              <div className="uc7-ai-avatar" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                  <rect x="3" y="8" width="18" height="11" rx="3" />
                  <path d="M12 2v4M8 13h.01M16 13h.01" />
                </svg>
              </div>
              <div>
                <h2 className="uc7-title">PCSTORE AI Consultant</h2>
                <div className="uc7-status">
                  <span className="uc7-online-dot" />
                  <span>Trực tuyến · Tư vấn linh kiện &amp; Build PC</span>
                </div>
              </div>
            </div>

            <div className="uc7-header-actions">
              <button
                type="button"
                title="Làm mới hội thoại"
                aria-label="Làm mới hội thoại"
                onClick={handleReset} disabled={loading}
              >
                ↻
              </button>
              <button
                type="button"
                title="Thu nhỏ"
                aria-label="Thu nhỏ cửa sổ chat"
                onClick={() => setMinimized(true)}
              >
                −
              </button>
              <button
                type="button"
                title="Đóng"
                aria-label="Đóng cửa sổ chat"
                onClick={() => setOpen(false)}
              >
                ×
              </button>
            </div>
          </header>

          {toast.text && (
            <div className={`uc7-toast ${toast.type === "error" ? "is-error" : "is-success"}`} role="status">
              {toast.text}
            </div>
          )}

          <div className="uc7-body" ref={bodyRef}>
            {messages.map((msg) => (
              <div key={msg.id} className={`uc7-msg-row ${msg.sender === "user" ? "is-user" : "is-ai"}`}>
                <div className={`uc7-bubble ${msg.sender === "user" ? "is-user" : "is-ai"}`}>
                  <p className="uc7-bubble-text">{msg.text}</p>

                  {/* Tool Activity Indicator during Streaming */}
                  {msg.streaming && toolStatus && (
                    <div className="uc7-tool-status">
                      <span className="uc7-tool-dot" />
                      <span>{toolStatus}</span>
                    </div>
                  )}

                  {/* Rich Product Cards returned by search_products / get_product_detail */}
                  {msg.products && !msg.build && (
                    <div className="uc7-product-cards">
                      {msg.products.map((prod) => (
                        <div key={prod.id} className="uc7-product-card">
                          <Link
                            to={`/products/${encodeURIComponent(prod.id)}`}
                            className="uc7-pcard-thumb"
                            onClick={() => setOpen(false)}
                          >
                            <img
                              src={prod.image || "/images/catalog-placeholder.svg"}
                              alt={prod.name}
                              loading="lazy"
                            />
                          </Link>
                          <div className="uc7-pcard-body">
                            <Link
                              to={`/products/${encodeURIComponent(prod.id)}`}
                              className="uc7-pcard-name"
                              onClick={() => setOpen(false)}
                              title={prod.name}
                            >
                              {prod.name}
                            </Link>
                            <div className="uc7-pcard-meta">
                              <strong className="uc7-pcard-price">{formatPrice(prod.price)}</strong>
                              <span className="uc7-pcard-stock">Còn {prod.inStock}</span>
                            </div>
                            <button
                              type="button"
                              className="uc7-pcard-add"
                              onClick={() => handleQuickAddSingle(prod)}
                            >
                              + Thêm vào giỏ
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Order Status Card returned by check_order_status */}
                  {msg.orderStatus && (
                    <div className="uc7-order-card">
                      <div className="uc7-order-head">
                        <strong>{msg.orderStatus.shortCode}</strong>
                        <span className="uc7-order-badge">{msg.orderStatus.statusLabel}</span>
                      </div>
                      <div className="uc7-order-meta">
                        <span>Tổng tiền: <strong>{formatPrice(msg.orderStatus.totalAmount)}</strong></span>
                        <span>{msg.orderStatus.itemCount} sản phẩm · {msg.orderStatus.paymentMethod}</span>
                        <span>Ngày đặt: {msg.orderStatus.createdAt}</span>
                      </div>
                      <Link
                        to={`/orders/${encodeURIComponent(msg.orderStatus.orderId)}`}
                        className="uc7-order-link"
                        onClick={() => setOpen(false)}
                      >
                        Xem chi tiết đơn hàng →
                      </Link>
                    </div>
                  )}

                  {/* Interactive PC Build Widget */}
                  {msg.build && (
                    <div className="uc7-build-card">
                      <div className="uc7-build-head">
                        <strong>{msg.build.title}</strong>
                        <span className="uc7-build-price">{formatPrice(msg.build.totalPrice)}</span>
                      </div>

                      {msg.build.compatibilitySummary && (
                        <div className={`uc7-compat-badge ${msg.build.isCompatible ? "is-ok" : "is-warn"}`}>
                          {msg.build.compatibilitySummary}
                        </div>
                      )}

                      <ul className="uc7-parts-list">
                        {msg.build.products.map((prod) => {
                          const { short } = mapSlotKey(prod);
                          return (
                            <li key={prod.id} className="uc7-part-row">
                              <span className="uc7-part-tag">{short}</span>
                              <img
                                className="uc7-part-image"
                                src={prod.image || "/images/catalog-placeholder.svg"}
                                alt=""
                                loading="lazy"
                              />
                              <div className="uc7-part-info">
                                <Link
                                  to={`/products/${encodeURIComponent(prod.id)}`}
                                  className="uc7-part-name"
                                  onClick={() => setOpen(false)}
                                >
                                  {prod.name}
                                </Link>
                                <small className="uc7-part-spec">
                                  {(prod.specs && prod.specs[0]) || prod.sku}
                                </small>
                              </div>
                              <span className="uc7-part-price">{formatPrice(prod.price)}</span>
                            </li>
                          );
                        })}
                      </ul>

                      {msg.build.analysis && (
                        <div className="uc7-analysis-box">
                          <strong>Phân tích kỹ thuật:</strong> {msg.build.analysis}
                        </div>
                      )}

                      <div className="uc7-build-ctas">
                        <button
                          type="button"
                          className="uc7-cta-primary"
                          disabled={busyBuildId === msg.id}
                          onClick={() => handleAddBuildToCart(msg.id, msg.build)}
                        >
                          <span aria-hidden="true">🛒</span>
                          <span>
                            {busyBuildId === msg.id
                              ? "Đang thêm vào giỏ…"
                              : "Thêm toàn bộ cấu hình vào giỏ hàng"}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="uc7-cta-secondary"
                          onClick={() => handleSendToBuilder(msg.build)}
                        >
                          Chuyển cấu hình sang công cụ PC Builder (Tùy chỉnh thêm)
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Feedback Bar on AI replies with consultLogId */}
                  {msg.sender === "ai" && msg.consultLogId && (
                    <div className="uc7-feedback-bar">
                      <span>Phản hồi này có hữu ích?</span>
                      <div className="uc7-feedback-btns">
                        <button
                          type="button"
                          className={ratings[msg.consultLogId] === 1 ? "is-selected" : ""}
                          onClick={() => handleRate(msg.consultLogId, 1)}
                          aria-label="Hữu ích"
                        >
                          👍
                        </button>
                        <button
                          type="button"
                          className={ratings[msg.consultLogId] === -1 ? "is-selected" : ""}
                          onClick={() => handleRate(msg.consultLogId, -1)}
                          aria-label="Chưa hữu ích"
                        >
                          👎
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {/* Quick Prompts when conversation just started */}
            {messages.length === 1 && !loading && (
              <div className="uc7-quick-prompts">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="uc7-quick-pill"
                    onClick={() => sendPrompt(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {/* Typing Indicator */}
            {loading && (
              <div className="uc7-msg-row is-ai">
                <div className="uc7-bubble is-ai uc7-typing">
                  <span />
                  <span />
                  <span />
                  <em>Đang soạn câu trả lời…</em>
                </div>
              </div>
            )}
          </div>

          <form
            className="uc7-footer"
            onSubmit={(event) => {
              event.preventDefault();
              sendPrompt(input);
            }}
          >
            <textarea
              ref={textareaRef}
              rows="1"
              maxLength={1000}
              value={input}
              onChange={handleTextareaInput}
              onKeyDown={handleKeyDown}
              disabled={loading}
              placeholder="Nhập ngân sách, phần mềm sử dụng hoặc câu hỏi của bạn..."
              aria-label="Nhập câu hỏi tư vấn cấu hình PC"
            />
            <button type="submit" className="uc7-send-btn" disabled={loading || !input.trim()}>
              {loading ? "…" : "Gửi"}
            </button>
          </form>
        </aside>
      )}
    </>
  );
}
