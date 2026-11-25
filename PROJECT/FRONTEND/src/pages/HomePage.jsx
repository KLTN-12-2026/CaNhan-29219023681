import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { categories, products } from "../data/products.js";
import { useCart } from "../context/CartContext.jsx";
import { formatPrice } from "../utils/format.js";

const features = [
  ["◈", "Chính hãng 100%", "Bảo hành toàn quốc"],
  ["🚚", "Giao nhanh 2 giờ", "Nội thành các thành phố lớn"],
  ["☎", "Tư vấn tận tâm", "Hỗ trợ kỹ thuật 24/7"],
  ["↻", "Đổi trả 15 ngày", "Lỗi do nhà sản xuất"],
];

const componentCats = [
  ["CPU", "CPU", "◉"],
  ["Mainboard", "Mainboard", "▦"],
  ["RAM", "RAM", "▤"],
  ["VGA", "Card màn hình", "▣"],
  ["SSD", "SSD", "▭"],
  ["Case", "Linh kiện PC", "▢"],
  ["PSU", "Linh kiện PC", "⚡"],
  ["Tản nhiệt", "Linh kiện PC", "❄"],
];

const articles = [
  {
    title: "Cách chọn VGA cho máy gaming 2026",
    lines: ["So sánh RTX và RX theo ngân sách", "Gợi ý nguồn và tản nhiệt phù hợp"],
    date: "09/11/2026",
    tone: "news-blue",
    to: "/category/Card%20m%C3%A0n%20h%C3%ACnh",
  },
  {
    title: "Dựng PC văn phòng bền, mát, tiết kiệm điện",
    lines: ["Cấu hình i3/i5 cho làm việc hàng ngày", "SSD NVMe giúp máy khởi động nhanh"],
    date: "02/11/2026",
    tone: "news-mint",
    to: "/category/PC%20v%C4%83n%20ph%C3%B2ng",
  },
  {
    title: "Checklist lắp ráp PC tại nhà an toàn",
    lines: ["Thứ tự lắp CPU, RAM, VGA", "Test nhiệt và ổn định trước khi bàn giao"],
    date: "28/10/2026",
    tone: "news-sand",
    to: "/pc-assembly",
  },
];

const slides = [
  {
    kicker: "PC GAMING MÙA NÀY",
    title: "Chiến game mượt với RTX 40",
    text: "Bộ máy lắp sẵn, test nhiệt và đi dây gọn trước khi giao.",
    cta: "Xem PC Gaming",
    to: "/category/PC%20Gaming",
    image: "https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&w=1200&q=80",
  },
  {
    kicker: "FLASH SALE LINH KIỆN",
    title: "Giảm đến 15% trong hôm nay",
    text: "CPU, RAM, SSD và VGA chính hãng, số lượng có hạn.",
    cta: "Săn giá ngay",
    to: "/promotions",
    image: "https://images.unsplash.com/photo-1591488320449-011701bb6704?auto=format&fit=crop&w=1200&q=80",
  },
];

function discountOf(product) {
  if (!product.oldPrice || product.oldPrice <= product.price) return 0;
  return Math.round((1 - product.price / product.oldPrice) * 100);
}

function fillProducts(list, size) {
  const seen = new Set(list.map((item) => item.id));
  const extras = products.filter((item) => !seen.has(item.id));
  return [...list, ...extras].slice(0, size);
}

export function HomePage() {
  const { addItem } = useCart();
  const [slide, setSlide] = useState(0);
  const [tab, setTab] = useState("gaming");
  const [notice, setNotice] = useState("");
  const [remaining, setRemaining] = useState(timeLeft());

  useEffect(() => {
    const timer = setInterval(() => setSlide((current) => (current + 1) % slides.length), 5000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setRemaining(timeLeft()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(""), 2200);
    return () => clearTimeout(timer);
  }, [notice]);

  const flashItems = useMemo(
    () => [...products].sort((a, b) => discountOf(b) - discountOf(a)).slice(0, 5),
    [],
  );

  const pcTabs = {
    gaming: { label: "PC Gaming", items: fillProducts(products.filter((item) => item.category === "PC Gaming" || item.category === "Card màn hình" || item.category === "Màn hình"), 8) },
    office: { label: "PC văn phòng", items: fillProducts(products.filter((item) => item.category === "PC văn phòng" || item.category === "Laptop"), 8) },
    parts: { label: "Linh kiện hot", items: fillProducts(products.filter((item) => ["CPU", "VGA", "RAM", "SSD", "Mainboard"].includes(item.type)), 8) },
  };

  const currentSlide = slides[slide];

  function addFlash(product) {
    addItem(product);
    setNotice(`Đã thêm “${product.name}” vào giỏ`);
  }

  return (
    <div className="home-page">
      <section className="container home-hero">
        <aside className="home-cats">
          <div className="home-cats-title">Danh mục</div>
          {categories.map((category) => (
            <Link className="home-cat" to={`/category/${encodeURIComponent(category.slug)}`} key={category.slug}>
              <span>{category.icon}</span>
              <strong>{category.name}</strong>
              <i>›</i>
            </Link>
          ))}
        </aside>

        <article className="home-banner" style={{ backgroundImage: `linear-gradient(100deg, #10224f 8%, #10224fcc 48%, #10224f55), url(${currentSlide.image})` }}>
          <p>{currentSlide.kicker}</p>
          <h1>{currentSlide.title}</h1>
          <span>{currentSlide.text}</span>
          <Link to={currentSlide.to}>{currentSlide.cta}</Link>
          <div className="home-dots">
            {slides.map((item, index) => (
              <button key={item.title} type="button" className={index === slide ? "active" : ""} aria-label={item.title} onClick={() => setSlide(index)} />
            ))}
          </div>
        </article>

        <div className="home-side">
          <Link className="home-side-card side-deal" to="/promotions">
            <small>Ưu đãi tuần này</small>
            <strong>Giảm đến 5 triệu</strong>
            <span>Mã NOVA5 cho đơn linh kiện</span>
          </Link>
          <Link className="home-side-card side-ai" to="/ai-builder">
            <small>Dựng máy bằng AI</small>
            <strong>Chọn cấu hình trong 1 phút</strong>
            <span>Theo ngân sách và nhu cầu</span>
          </Link>
        </div>
      </section>

      <section className="container home-features">
        {features.map(([icon, title, detail]) => (
          <article key={title}>
            <span>{icon}</span>
            <div>
              <strong>{title}</strong>
              <small>{detail}</small>
            </div>
          </article>
        ))}
      </section>

      <section className="container home-flash">
        <header className="home-section-head">
          <h2>Flash Sale hôm nay</h2>
          <div className="home-timer" aria-label="Thời gian còn lại">
            <b>{remaining.hours}</b><i>:</i><b>{remaining.minutes}</b><i>:</i><b>{remaining.seconds}</b>
          </div>
          <Link to="/promotions">Xem tất cả</Link>
        </header>
        <div className="home-flash-grid">
          {flashItems.map((product) => (
            <article className="flash-card" key={product.id}>
              <span className="flash-badge">-{discountOf(product) || 5}%</span>
              <Link to={`/products/${product.id}`} className="flash-image">
                <img src={product.image} alt={product.name} />
              </Link>
              <h3><Link to={`/products/${product.id}`}>{product.name}</Link></h3>
              <strong>{formatPrice(product.price)}</strong>
              <del>{formatPrice(product.oldPrice)}</del>
              <button type="button" onClick={() => addFlash(product)}>Thêm vào giỏ</button>
            </article>
          ))}
        </div>
      </section>

      <section className="container home-sets">
        <header className="home-section-head">
          <h2>Bộ PC nổi bật</h2>
          <div className="home-tabs">
            {Object.entries(pcTabs).map(([id, item]) => (
              <button key={id} type="button" className={tab === id ? "active" : ""} onClick={() => setTab(id)}>{item.label}</button>
            ))}
          </div>
          <Link to="/products">Xem tất cả</Link>
        </header>
        <div className="home-pc-grid">
          {pcTabs[tab].items.map((product, index) => (
            <article className="pc-set-card" key={`${product.id}-${index}`}>
              <Link to={`/products/${product.id}`} className="pc-set-image">
                <img src={product.image} alt={product.name} />
              </Link>
              <h3><Link to={`/products/${product.id}`}>{product.name}</Link></h3>
              <ul>
                {(product.specs || []).slice(0, 3).map((spec) => <li key={spec}>{spec}</li>)}
              </ul>
              <div className="pc-set-price">{formatPrice(product.price)}</div>
              <Link className="pc-set-more" to={`/products/${product.id}`}>Xem chi tiết</Link>
            </article>
          ))}
        </div>
      </section>

      <section className="container home-components">
        <header className="home-section-head head-simple">
          <h2>Danh mục linh kiện</h2>
        </header>
        <div className="component-grid">
          {componentCats.map(([label, category, icon]) => (
            <Link key={label} to={`/category/${encodeURIComponent(category)}`}>
              <span>{icon}</span>
              <strong>{label}</strong>
              <small>{category}</small>
            </Link>
          ))}
        </div>
      </section>

      <section className="container home-news">
        <header className="home-section-head head-simple">
          <h2>Tin công nghệ & hướng dẫn</h2>
          <Link to="/pc-assembly">Xem tất cả</Link>
        </header>
        <div className="news-grid">
          {articles.map((article) => (
            <Link className={`news-card ${article.tone}`} to={article.to} key={article.title}>
              <div className="news-cover">{article.date}</div>
              <h3>{article.title}</h3>
              {article.lines.map((line) => <p key={line}>{line}</p>)}
            </Link>
          ))}
        </div>
      </section>

      {notice && <div className="toast" role="status"><span>✓</span>{notice}</div>}
    </div>
  );
}

function timeLeft() {
  const now = new Date();
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  const diff = Math.max(0, end.getTime() - now.getTime());
  const total = Math.floor(diff / 1000);
  return {
    hours: String(Math.floor(total / 3600)).padStart(2, "0"),
    minutes: String(Math.floor((total % 3600) / 60)).padStart(2, "0"),
    seconds: String(total % 60).padStart(2, "0"),
  };
}
