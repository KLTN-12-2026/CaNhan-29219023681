import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { isApiConfigured, sendChatMessage } from "../services/api.js";
import { formatPrice } from "../utils/format.js";

const quickQuestions = ["Có ưu đãi nào?", "Tư vấn build PC", "Chính sách giao hàng"];

export function ChatAssistant() {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [conversationId, setConversationId] = useState(null);
  const [messages, setMessages] = useState([{
    id: "welcome",
    role: "assistant",
    content: "Xin chào! Mình có thể giúp bạn tìm sản phẩm, xem ưu đãi hoặc tư vấn cấu hình PC.",
    products: [],
  }]);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const endOfMessages = useRef(null);

  useEffect(() => {
    endOfMessages.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, isOpen]);

  async function sendMessage(message = input) {
    const text = message.trim();
    if (!text || isSending) return;
    setInput("");
    setError("");
    setMessages((current) => [...current, {
      id: `user-${Date.now()}`,
      role: "user",
      content: text,
      products: [],
    }]);
    setIsSending(true);

    try {
      const response = isApiConfigured()
        ? await sendChatMessage({ message: text, conversationId })
        : { conversationId: null, reply: getDemoReply(text), suggestedProducts: [] };
      setConversationId(response.conversationId);
      setMessages((current) => [...current, {
        id: `assistant-${Date.now()}`,
        role: "assistant",
        content: response.reply,
        products: response.suggestedProducts || [],
      }]);
    } catch (sendError) {
      console.error("Không thể gửi tin nhắn hỗ trợ.", sendError);
      setError(sendError.message || "Chưa gửi được tin nhắn. Vui lòng thử lại.");
    } finally {
      setIsSending(false);
    }
  }

  function submitMessage(event) {
    event.preventDefault();
    sendMessage();
  }

  return (
    <div className={`chat-assistant ${isOpen ? "chat-open" : ""}`}>
      {isOpen && <section className="chat-panel" aria-label="Trợ lý tư vấn NOVA PC">
        <header className="chat-header">
          <span className="chat-avatar">✦</span>
          <span><strong>Trợ lý NOVA PC</strong><small>{isApiConfigured() ? "Tư vấn sản phẩm · Hỗ trợ tự động" : "Chế độ demo · Câu trả lời mẫu"}</small></span>
          <button type="button" aria-label="Đóng trò chuyện" onClick={() => setIsOpen(false)}>×</button>
        </header>
        <div className="chat-messages" aria-live="polite">
          {messages.map((item) => <article className={`chat-message chat-${item.role}`} key={item.id}>
            <p>{item.content}</p>
            {item.products.length > 0 && <div className="chat-products">{item.products.map((product) => <Link to={`/products/${product.id}`} key={product.id} onClick={() => setIsOpen(false)}>
              <img src={product.image} alt="" /><span><strong>{product.name}</strong><small>{formatPrice(product.price)}</small></span>
            </Link>)}</div>}
          </article>)}
          <div ref={endOfMessages} />
        </div>
        {messages.length === 1 && <>
          <div className="chat-quick-questions">{quickQuestions.map((question) => <button key={question} type="button" onClick={() => sendMessage(question)}>{question}</button>)}</div>
          <div className="chat-shortcuts"><Link to="/promotions" onClick={() => setIsOpen(false)}>Khuyến mãi</Link><Link to="/ai-builder" onClick={() => setIsOpen(false)}>AI Builder</Link><Link to="/pc-builder" onClick={() => setIsOpen(false)}>PC Builder</Link></div>
        </>}
        {error && <div className="chat-error" role="alert">{error}</div>}
        <form className="chat-form" onSubmit={submitMessage}>
          <input value={input} onChange={(event) => setInput(event.target.value)} maxLength="1000" placeholder="Nhập câu hỏi của bạn..." aria-label="Tin nhắn" />
          <button type="submit" disabled={isSending || !input.trim()} aria-label="Gửi tin nhắn">{isSending ? "…" : "➤"}</button>
        </form>
      </section>}
      <button className="chat-launcher" type="button" aria-expanded={isOpen} onClick={() => setIsOpen((open) => !open)}>
        <span>{isOpen ? "×" : "✦"}</span>{!isOpen && <small>Hỏi NOVA</small>}
      </button>
    </div>
  );
}

function getDemoReply(message) {
  const normalized = message.toLocaleLowerCase("vi");
  if (["khuyến", "mã giảm", "ưu đãi", "voucher"].some((term) => normalized.includes(term))) {
    return "Bạn có thể xem các chương trình và điều kiện áp dụng tại trang Khuyến mãi. Mã sẽ được kiểm tra lại trong giỏ hàng.";
  }
  if (["giao", "ship", "vận chuyển"].some((term) => normalized.includes(term))) {
    return "Cửa hàng hỗ trợ giao hàng toàn quốc. Đơn hàng từ 2.000.000₫ được miễn phí vận chuyển theo thông tin hiện tại.";
  }
  if (["build", "cấu hình", "ngân sách", "gaming", "render"].some((term) => normalized.includes(term))) {
    return "Mở AI Builder để nhập ngân sách và mục đích sử dụng; bạn có thể xem lý do chọn từng linh kiện và thay đổi cấu hình.";
  }
  return "Mình có thể giúp bạn tìm sản phẩm, xem khuyến mãi, thông tin giao hàng hoặc tư vấn cấu hình PC. Hãy hỏi cụ thể hơn nhé.";
}
