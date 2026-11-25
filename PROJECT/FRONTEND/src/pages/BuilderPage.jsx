import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { buildParts, products } from "../data/products.js";
import { useCart } from "../context/CartContext.jsx";
import { formatPrice, readStorage, writeStorage } from "../utils/format.js";

export function BuilderPage() {
  const [build, setBuild] = useState(() => readStorage("nova-build", {}));
  const [activeStep, setActiveStep] = useState(0);
  const [compatibilityMessage, setCompatibilityMessage] = useState("");
  const { addItem } = useCart();
  const currentPart = buildParts[activeStep];
  const options = products.filter((product) => product.type === currentPart.type);
  const selectedProducts = Object.values(build);
  const total = selectedProducts.reduce((sum, product) => sum + product.price, 0);

  useEffect(() => writeStorage("nova-build", build), [build]);

  const completion = useMemo(() => Math.round((selectedProducts.length / buildParts.length) * 100), [selectedProducts.length]);

  function selectProduct(product) {
    setCompatibilityMessage("");
    const cpu = product.type === "CPU" ? product : build.CPU;
    const board = product.type === "Mainboard" ? product : build.Mainboard;
    if (cpu && board && cpu.socket !== board.socket) {
      setCompatibilityMessage(`Không tương thích: CPU dùng socket ${cpu.socket}, còn mainboard dùng socket ${board.socket}.`);
      return;
    }
    setBuild((current) => ({ ...current, [product.type]: product }));
  }

  function addBuildToCart() {
    for (const part of buildParts) {
      if (build[part.type]) addItem(build[part.type]);
    }
  }

  return (
    <div className="container page-wrap">
      <div className="breadcrumbs"><Link to="/">Trang chủ</Link><span>/</span><span>PC Builder</span></div>
      <section className="builder-page-hero"><div><span className="builder-label">NOVA PC BUILDER</span><h1>Tự build PC<br /><span>chuẩn gu của bạn</span></h1><p>Chọn từng linh kiện và kiểm tra tương thích ngay trong quá trình build.</p></div><div className="builder-page-art">⚙<small>BUILD<br />YOUR PC</small></div></section>
      <div className="build-progress"><div><span>Tiến độ cấu hình</span><strong>{selectedProducts.length} / {buildParts.length} linh kiện</strong></div><div className="progress-track"><i style={{ width: `${completion}%` }} /></div></div>
      <div className="builder-workspace">
        <section className="builder-selector">
          <div className="builder-step-tabs">{buildParts.map((part, index) => <button type="button" key={part.type} className={`${index === activeStep ? "active" : ""} ${build[part.type] ? "complete" : ""}`} onClick={() => { setActiveStep(index); setCompatibilityMessage(""); }}><span>{build[part.type] ? "✓" : `0${index + 1}`}</span>{part.label}</button>)}</div>
          <div className="builder-select-head"><div><span className="section-kicker">BƯỚC 0{activeStep + 1} / 0{buildParts.length}</span><h2>Chọn {currentPart.label.toLocaleLowerCase("vi")}</h2></div><span>{options.length} sản phẩm</span></div>
          {compatibilityMessage && <div className="compatibility-alert" role="alert">⚠ {compatibilityMessage}</div>}
          <div className="builder-options">{options.map((product) => {
            const isSelected = build[product.type]?.id === product.id;
            const cpu = product.type === "CPU" ? product : build.CPU;
            const board = product.type === "Mainboard" ? product : build.Mainboard;
            const incompatible = cpu && board && cpu.socket !== board.socket;
            return <article className={`builder-option ${isSelected ? "selected" : ""}`} key={product.id}><img src={product.image} alt="" /><div className="builder-option-copy"><strong>{product.name}</strong><small>{product.specs[0]} · {product.inStock} sản phẩm</small><b>{formatPrice(product.price)}</b></div><button type="button" disabled={Boolean(incompatible)} onClick={() => selectProduct(product)}>{isSelected ? "Đã chọn ✓" : incompatible ? "Không tương thích" : "Chọn linh kiện"}</button></article>;
          })}</div>
          <div className="builder-step-actions"><button type="button" className="button-outline" disabled={activeStep === 0} onClick={() => setActiveStep((step) => step - 1)}>← Quay lại</button><button type="button" className="button-primary" disabled={activeStep === buildParts.length - 1} onClick={() => setActiveStep((step) => step + 1)}>Bước tiếp theo →</button></div>
        </section>
        <aside className="build-summary"><h2>Cấu hình của bạn</h2><p>Những linh kiện đã chọn</p>{buildParts.map((part) => <div className={`summary-part ${build[part.type] ? "filled" : ""}`} key={part.type}><span className="summary-part-icon">{part.icon}</span><span><small>{part.label}</small><strong>{build[part.type]?.name || "Chưa chọn linh kiện"}</strong></span>{build[part.type] && <button type="button" aria-label={`Xóa ${part.label}`} onClick={() => setBuild((current) => { const next = { ...current }; delete next[part.type]; return next; })}>×</button>}</div>)}<div className="summary-total"><span>Tổng cấu hình</span><strong>{formatPrice(total)}</strong></div><button type="button" className="button-primary summary-checkout" disabled={!selectedProducts.length} onClick={addBuildToCart}>Thêm linh kiện vào giỏ</button><Link className="ai-build-link" to="/ai-builder">✦ Để AI gợi ý cấu hình phù hợp</Link></aside>
      </div>
    </div>
  );
}
