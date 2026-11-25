import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { buildParts, products } from "../data/products.js";
import { useCart } from "../context/CartContext.jsx";
import { formatPrice, writeStorage } from "../utils/format.js";
import { isApiConfigured, requestBuildSuggestion } from "../services/api.js";

const budgets = [20000000, 30000000, 45000000, 60000000];
const useCases = [
  { value: "gaming", title: "Gaming", detail: "Ưu tiên card đồ họa, FPS cao", icon: "◈" },
  { value: "creator", title: "Đồ họa & Render", detail: "CPU đa nhân, RAM dư dả", icon: "✧" },
  { value: "office", title: "Văn phòng", detail: "Êm ái, đa nhiệm, tiết kiệm", icon: "▤" },
];

export function AiBuilderPage() {
  const [budget, setBudget] = useState(30000000);
  const [purpose, setPurpose] = useState("gaming");
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { addItem } = useCart();
  const currentTotal = useMemo(
    () => result ? Object.values(result.build).reduce((sum, item) => sum + item.price, 0) : 0,
    [result],
  );

  async function generateBuild(event) {
    event.preventDefault();
    setMessage("");
    setIsLoading(true);
    if (isApiConfigured()) {
      try {
        const suggestion = await requestBuildSuggestion({ budget, purpose });
        const selected = Object.fromEntries(suggestion.items.map((item) => {
          const product = products.find((candidate) => candidate.id === item.id);
          if (!product) throw new Error(`Sản phẩm ${item.id} không có trong danh mục hiện tại.`);
          return [item.type, { ...product, selectionReason: item.selectionReason }];
        }));
        setResult({ build: selected });
        return;
      } catch (error) {
        console.error("Không thể tải gợi ý cấu hình từ AI service.", error);
        setResult(null);
        setMessage(error.message);
        return;
      } finally {
        setIsLoading(false);
      }
    }

    const cpus = products.filter((item) => item.type === "CPU");
    const boards = products.filter((item) => item.type === "Mainboard");
    const memory = products.find((item) => item.type === "RAM");
    const graphics = products.filter((item) => item.type === "VGA");
    const storage = products.find((item) => item.type === "SSD");

    const candidates = cpus.flatMap((cpu) => boards
      .filter((board) => board.socket === cpu.socket)
      .flatMap((board) => graphics.map((gpu) => ({
        CPU: cpu, Mainboard: board, RAM: memory, VGA: gpu, SSD: storage,
      }))))
      .map((build) => ({
        build,
        total: Object.values(build).reduce((sum, item) => sum + item.price, 0),
        score: purpose === "gaming" ? build.VGA.price * 1.4 + build.CPU.price : build.CPU.price * 1.5 + build.VGA.price,
      }))
      .filter((candidate) => candidate.total <= budget)
      .sort((a, b) => b.score - a.score);

    if (!candidates.length) {
      setResult(null);
      setMessage(`Với danh mục demo hiện tại, cấu hình 5 linh kiện tương thích có giá từ ${formatPrice(20750000)}. Hãy tăng ngân sách để nhận gợi ý đầy đủ.`);
      setIsLoading(false);
      return;
    }
    const build = Object.fromEntries(Object.entries(candidates[0].build).map(([type, product]) => [
      type,
      { ...product, selectionReason: getSelectionReason(type, purpose) },
    ]));
    setResult({ build });
    setIsLoading(false);
  }

  function replacePart(type, productId) {
    const replacement = products.find((item) => item.id === productId && item.type === type);
    if (!replacement || !result) return;

    const nextBuild = {
      ...result.build,
      [type]: { ...replacement, selectionReason: getSelectionReason(type, purpose) },
    };
    const cpu = nextBuild.CPU;
    const board = nextBuild.Mainboard;
    if (cpu && board && cpu.socket !== board.socket) {
      setMessage(`Không thể chọn linh kiện: CPU socket ${cpu.socket} không tương thích mainboard ${board.socket}.`);
      return;
    }

    const total = Object.values(nextBuild).reduce((sum, item) => sum + item.price, 0);
    if (total > budget && total >= currentTotal) {
      setMessage(`Linh kiện này làm tổng cấu hình vượt ngân sách ${formatPrice(budget)}.`);
      return;
    }

    setResult({ build: nextBuild });
    setMessage(`Đã thay ${buildParts.find((part) => part.type === type)?.label.toLowerCase()} trong cấu hình.`);
  }

  function addSuggestedBuild() {
    if (!result) return;
    if (currentTotal > budget) {
      setMessage(`Hãy chọn linh kiện phù hợp ngân sách ${formatPrice(budget)} trước khi thêm cấu hình.`);
      return;
    }
    for (const part of buildParts) addItem(result.build[part.type]);
    setMessage("Đã thêm cấu hình gợi ý vào giỏ hàng.");
  }

  function continueInBuilder() {
    if (result) writeStorage("nova-build", result.build);
  }

  return (
    <div className="container page-wrap">
      <div className="breadcrumbs"><Link to="/">Trang chủ</Link><span>/</span><span>PC AI Builder</span></div>
      <section className="ai-hero"><div className="ai-orb">✦<small>AI</small></div><div><span className="builder-label">NOVA AI BUILDER</span><h1>Build PC thông minh<br /><span>đúng ngân sách, đúng nhu cầu</span></h1><p>Chọn mức đầu tư và mục đích sử dụng. NOVA AI sẽ gợi ý bộ linh kiện tương thích tối ưu.</p></div></section>
      <div className="ai-layout">
        <form className="ai-form checkout-card" onSubmit={generateBuild}>
          <div className="ai-form-title"><span>01</span><div><h2>Ngân sách dự kiến</h2><p>Chọn tổng số tiền bạn muốn đầu tư</p></div></div>
          <div className="budget-options">{budgets.map((amount) => <button key={amount} className={budget === amount ? "active" : ""} type="button" onClick={() => setBudget(amount)}>{amount / 1000000} triệu</button>)}</div>
          <label className="budget-range">Ngân sách của bạn <strong>{formatPrice(budget)}</strong><input type="range" min="15000000" max="80000000" step="1000000" value={budget} onChange={(event) => setBudget(Number(event.target.value))} /><span><small>15 triệu</small><small>80 triệu</small></span></label>
          <div className="ai-form-title"><span>02</span><div><h2>Mục đích sử dụng</h2><p>Để AI cân đối linh kiện hợp lý hơn</p></div></div>
          <div className="purpose-options">{useCases.map((item) => <button key={item.value} type="button" className={purpose === item.value ? "active" : ""} onClick={() => setPurpose(item.value)}><span>{item.icon}</span><strong>{item.title}</strong><small>{item.detail}</small></button>)}</div>
          <button type="submit" className="button-primary ai-submit" disabled={isLoading}>{isLoading ? "Đang phân tích..." : "✦ Gợi ý cấu hình cho tôi"}</button>
          <div className="ai-disclaimer">Gợi ý dựa trên ngân sách, mục đích sử dụng, danh mục và tồn kho hiện tại; hệ thống kiểm tra socket CPU/mainboard cơ bản.</div>
        </form>
        <section className="ai-results">
          {!result ? <div className="ai-placeholder"><span>✦</span><h2>Cấu hình phù hợp đang chờ bạn</h2><p>Chọn ngân sách và nhu cầu sử dụng, sau đó nhấn gợi ý để xem bộ linh kiện.</p>{message && <div className="compatibility-alert">{message}</div>}</div> : <div className="ai-result-card"><div className="ai-result-heading"><span className="recommend-badge">✦ AI MATCH</span><h2>Cấu hình đề xuất</h2><p>Đã kiểm tra tương thích socket · Phù hợp cho {useCases.find((item) => item.value === purpose)?.title.toLowerCase()}</p></div><div className="ai-parts">{buildParts.map((part) => { const product = result.build[part.type]; const options = products.filter((item) => item.type === part.type && (part.type !== "CPU" || !result.build.Mainboard || item.socket === result.build.Mainboard.socket) && (part.type !== "Mainboard" || !result.build.CPU || item.socket === result.build.CPU.socket)); return <div key={part.type}><img src={product.image} alt="" /><span><small>{part.label}</small><strong>{product.name}</strong><small className="ai-reason">{product.selectionReason || getSelectionReason(part.type, purpose)}</small><select aria-label={`Thay ${part.label}`} value={product.id} onChange={(event) => replacePart(part.type, event.target.value)}>{options.map((option) => <option value={option.id} key={option.id}>{option.name}</option>)}</select></span><b>{formatPrice(product.price)}</b></div>; })}</div><div className="ai-total"><span>Tổng cấu hình</span><strong>{formatPrice(currentTotal)}</strong></div><div className={`ai-fit ${currentTotal > budget ? "ai-fit-warning" : ""}`}><span>{currentTotal <= budget ? "✓" : "!"}</span> {currentTotal <= budget ? `Trong ngân sách ${formatPrice(budget)} · Linh kiện tương thích` : `Vượt ngân sách ${formatPrice(budget)}`}</div>{message && <div className="ai-message" role="status">{message}</div>}<button className="button-primary summary-checkout" type="button" disabled={currentTotal > budget} onClick={addSuggestedBuild}>Thêm cấu hình vào giỏ hàng</button><Link className="ai-build-link" to="/pc-builder" onClick={continueInBuilder}>Tùy chỉnh cấu hình này →</Link></div>}
        </section>
      </div>
    </div>
  );
}

function getSelectionReason(type, purpose) {
  const reasons = {
    CPU: {
      gaming: "Cân bằng hiệu năng xử lý và ngân sách để phối hợp với card đồ họa.",
      creator: "Ưu tiên khả năng xử lý đa nhiệm và công việc sáng tạo.",
      office: "Đủ hiệu năng cho công việc thường ngày với mức chi phí hợp lý.",
    },
    Mainboard: {
      gaming: "Socket khớp với CPU đã chọn, đáp ứng nền tảng của cấu hình.",
      creator: "Socket khớp với CPU đã chọn, hỗ trợ hệ thống hoạt động ổn định.",
      office: "Socket khớp với CPU đã chọn, giữ cấu hình cân bằng chi phí.",
    },
    RAM: {
      gaming: "Dung lượng 32GB DDR5 tạo dư địa cho game và đa nhiệm.",
      creator: "Dung lượng 32GB DDR5 hỗ trợ tác vụ sáng tạo và làm việc đồng thời.",
      office: "Dung lượng 32GB DDR5 giúp đa nhiệm mượt và có dư địa nâng cấp.",
    },
    VGA: {
      gaming: "Ưu tiên ngân sách cho GPU vì đây là linh kiện ảnh hưởng lớn đến FPS.",
      creator: "GPU hỗ trợ tăng tốc đồ họa và một số quy trình dựng hình.",
      office: "Chọn card trong mức giá phù hợp để cấu hình không vượt ngân sách.",
    },
    SSD: {
      gaming: "SSD NVMe giúp tải hệ điều hành, ứng dụng và game nhanh.",
      creator: "SSD NVMe cung cấp dung lượng và tốc độ truy xuất cho dự án.",
      office: "SSD NVMe giúp máy khởi động nhanh và lưu trữ tài liệu.",
    },
  };
  return reasons[type]?.[purpose] || "Linh kiện được chọn để phù hợp ngân sách và nhu cầu đã nhập.";
}
