import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { categories, products as fallbackProducts } from "@catalog/products.js";
import { fetchProducts, isApiConfigured } from "../services/api.js";
import { ProductCard } from "../components/ProductCard.jsx";

const HERO_SLIDES = [
  {
    kicker: "PC GAMING RTX 40 SERIES",
    title: "Chọn cấu hình cho góc chơi game",
    text: "So sánh CPU, card đồ họa và ngân sách của các bộ PC đang bán.",
    cta: "Xem PC Gaming",
    to: "/category/PC%20Gaming",
    image: "https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&w=1200&q=80",
  },
  {
    kicker: "WORKSTATION ĐỒ HỌA & AI",
    title: "PC Render 3D, Lumion, Premiere – Hiệu Năng Đỉnh Cao",
    text: "Trang bị Intel Core Gen 14, AMD Ryzen 7000, RAM DDR5 và VGA RTX dung lượng VRAM lớn.",
    cta: "Build PC ngay",
    to: "/pc-builder",
    image: "https://images.unsplash.com/photo-1591488320449-011701bb6704?auto=format&fit=crop&w=1200&q=80",
  },
  {
    kicker: "SIÊU SALE LINH KIỆN",
    title: "Khám phá ưu đãi linh kiện",
    text: "Xem mã giảm giá và điều kiện áp dụng trước khi đặt hàng.",
    cta: "Săn ưu đãi ngay",
    to: "/promotions",
    image: "https://images.unsplash.com/photo-1547082299-de196ea013d6?auto=format&fit=crop&w=1200&q=80",
  },
];

const HERO_SIDE_BANNERS = [
  {
    tag: "DEAL HOT",
    title: "PC Gaming RTX 4060",
    sub: "Xem giá và thông số trong danh mục",
    to: "/category/PC%20Gaming",
    tone: "is-red",
  },
  {
    tag: "AI BUILDER",
    title: "Tự Dựng PC Thông Minh",
    sub: "Kiểm tra socket, RAM và công suất nguồn",
    to: "/ai-builder",
    tone: "is-dark",
  },
  {
    tag: "KHUYẾN MÃI",
    title: "Mã ưu đãi NOVA PC",
    sub: "Xem điều kiện áp dụng",
    to: "/promotions",
    tone: "is-crimson",
  },
];

const SUB_BANNERS = [
  { icon: "💵", title: "Thanh toán khi nhận hàng", desc: "Chọn giao tận nơi hoặc nhận tại showroom", to: "/showroom" },
  { icon: "🖥", title: "Build PC theo nhu cầu", desc: "Tối ưu Gaming, Đồ họa, AI", to: "/pc-builder" },
  { icon: "🛡", title: "Bảo hành chính hãng", desc: "1 đổi 1 nhanh chóng, uy tín", to: "/terms" },
  { icon: "🚀", title: "Giao hàng siêu tốc", desc: "Theo dõi trạng thái đơn hàng", to: "/orders" },
];

const HERO_SUB_MENUS = {
  "PC Gaming": [
    { label: "PC Gaming dưới 15 triệu", to: "/category/PC%20Gaming" },
    { label: "PC Gaming 15 – 25 triệu (RTX 4060)", to: "/category/PC%20Gaming" },
    { label: "PC Gaming Hi-End 2K / 4K", to: "/category/PC%20Gaming" },
    { label: "Tự cấu hình PC Gaming", to: "/pc-builder" },
  ],
  "PC văn phòng": [
    { label: "PC Đồ họa 3D / Kiến trúc", to: "/category/PC%20v%C4%83n%20ph%C3%B2ng" },
    { label: "PC Văn phòng bền bỉ giá tốt", to: "/category/PC%20v%C4%83n%20ph%C3%B2ng" },
    { label: "PC AI / Deep Learning", to: "/ai-builder" },
  ],
  "Linh kiện PC": [
    { label: "CPU Intel Gen 14 / AMD Ryzen", to: "/category/CPU" },
    { label: "Mainboard B760 / Z790 / B650", to: "/category/Mainboard" },
    { label: "RAM DDR4 / DDR5 RGB", to: "/category/RAM" },
    { label: "Ổ cứng SSD NVMe Gen4", to: "/category/SSD" },
  ],
  "Card màn hình": [
    { label: "VGA NVIDIA RTX 4060 / 4070 / 4080", to: "/category/Card%20m%C3%A0n%20h%C3%ACnh" },
    { label: "VGA AMD Radeon RX Series", to: "/category/Card%20m%C3%A0n%20h%C3%ACnh" },
  ],
  "Màn hình": [
    { label: "Màn hình Gaming 144Hz – 240Hz", to: "/category/M%C3%A0n%20h%C3%ACnh" },
    { label: "Màn hình Đồ họa IPS 2K / 4K", to: "/category/M%C3%A0n%20h%C3%ACnh" },
  ],
  Laptop: [
    { label: "Laptop Gaming hiệu năng cao", to: "/category/Laptop" },
    { label: "Laptop Creator / Văn phòng", to: "/category/Laptop" },
  ],
  "Gaming Gear": [
    { label: "Bàn phím cơ Custom / Gaming", to: "/category/Gaming%20Gear" },
    { label: "Chuột Gaming & Tai nghe", to: "/category/Gaming%20Gear" },
  ],
};

const COMMITMENTS = [
  { icon: "🚚", title: "Giao hàng toàn quốc", desc: "Miễn phí nội thành, kiểm tra hàng trước khi thanh toán" },
  { icon: "💵", title: "Thanh toán khi nhận hàng", desc: "Thanh toán khi nhận hàng hoặc tại showroom" },
  { icon: "🛡", title: "Bảo hành chính hãng", desc: "100% sản phẩm mới nguyên seal, bảo hành tận tâm" },
  { icon: "🎧", title: "Hỗ trợ kỹ thuật tận tâm", desc: "Đội ngũ kỹ thuật viên tư vấn & lắp đặt chuyên sâu 24/7" },
];

function discountOf(product) {
  if (!product?.oldPrice || product.oldPrice <= product.price) return 0;
  return Math.round((1 - product.price / product.oldPrice) * 100);
}

export function HomePage() {
  const [slide, setSlide] = useState(0);
  const [hoveredCat, setHoveredCat] = useState(null);
  const [catalogError, setCatalogError] = useState("");
  const [notice, setNotice] = useState("");
  const [products, setProducts] = useState(isApiConfigured() ? [] : fallbackProducts);

  useEffect(() => {
    if (!isApiConfigured()) return undefined;
    let active = true;
    fetchProducts({ pageSize: 100 })
      .then((res) => {
        if (active && Array.isArray(res?.items)) {
          setProducts(res.items);
        }
      })
      .catch(error => {
        if (active) setCatalogError(error.message);
      });
    return () => {
      active = false;
    };
  }, []);

  // Quick Filter States for Featured Sections
  const [gamingFilter, setGamingFilter] = useState("all");
  const [workstationFilter, setWorkstationFilter] = useState("all");
  const [partsFilter, setPartsFilter] = useState("all");
  const [monitorFilter, setMonitorFilter] = useState("all");

  useEffect(() => {
    const timer = setInterval(() => {
      setSlide((current) => (current + 1) % HERO_SLIDES.length);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(""), 2400);
    return () => clearTimeout(timer);
  }, [notice]);

  const currentSlide = HERO_SLIDES[slide];

  // Flash Sale: top 5 discounted products
  const flashSaleProducts = useMemo(
    () => products.filter(p => p.inStock > 0 && p.price < p.oldPrice).sort((a, b) => discountOf(b) - discountOf(a)).slice(0, 5),
    [products]
  );

  // Section 1: PC Gaming bán chạy
  const gamingProducts = useMemo(() => {
    const base = products.filter(
      (p) => p.category === "PC Gaming" || p.category === "Card màn hình" || p.type === "VGA"
    );
    let filtered = base;
    if (gamingFilter === "under15") filtered = base.filter((p) => p.price < 15000000);
    if (gamingFilter === "rtx") filtered = base.filter((p) => /rtx/i.test(p.name) || (p.specs || []).some((s) => /rtx/i.test(s)));
    if (gamingFilter === "intel") filtered = base.filter((p) => /intel|core/i.test(p.name) || p.brand === "Intel");
    return filtered.sort((a, b) => (b.soldQuantity || 0) - (a.soldQuantity || 0)).slice(0, 5);
  }, [products, gamingFilter]);

  // Section 2: PC Đồ họa - Workstation & Laptop
  const workstationProducts = useMemo(() => {
    const base = products.filter(
      (p) => p.category === "PC văn phòng" || p.category === "Laptop" || p.type === "CPU"
    );
    let filtered = base;
    if (workstationFilter === "laptop") filtered = base.filter((p) => p.category === "Laptop");
    if (workstationFilter === "office") filtered = base.filter((p) => p.category === "PC văn phòng");
    if (workstationFilter === "cpu") filtered = base.filter((p) => p.type === "CPU");
    return filtered.slice(0, 5);
  }, [products, workstationFilter]);

  // Section 3: Linh kiện máy tính
  const componentProducts = useMemo(() => {
    const base = products.filter((p) => ["CPU", "Mainboard", "RAM", "VGA", "SSD"].includes(p.type));
    let filtered = base;
    if (partsFilter !== "all") filtered = base.filter((p) => p.type === partsFilter);
    return filtered.slice(0, 5);
  }, [products, partsFilter]);

  // Section 4: Màn hình & Gaming Gear
  const monitorGearProducts = useMemo(() => {
    const base = products.filter(
      (p) => p.category === "Màn hình" || p.category === "Gaming Gear"
    );
    let filtered = base;
    if (monitorFilter === "monitor") filtered = base.filter((p) => p.category === "Màn hình");
    if (monitorFilter === "gear") filtered = base.filter((p) => p.category === "Gaming Gear");
    return filtered.slice(0, 5);
  }, [products, monitorFilter]);

  function prevSlide() {
    setSlide((current) => (current - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);
  }

  function nextSlide() {
    setSlide((current) => (current + 1) % HERO_SLIDES.length);
  }

  return (
    <div className="p1-home">
      {/* Mobile Quick Category Strip (replaces desktop vertical sidebar on mobile) */}
      <div className="p1-mobile-cat-strip">
        <div className="p1-container p1-mobile-cat-scroll">
          {categories.map((cat) => (
            <Link
              key={cat.slug}
              to={`/category/${encodeURIComponent(cat.slug)}`}
              className="p1-mobile-cat-pill"
            >
              <span>{cat.icon}</span> {cat.name}
            </Link>
          ))}
          <Link to="/pc-builder" className="p1-mobile-cat-pill is-highlight">
            ⚙ Build PC
          </Link>
        </div>
      </div>

      {/* A. HERO SECTION (12-column Desktop Grid) */}
      <section className="p1-container p1-hero-section">
        <div className="p1-hero-grid" onMouseLeave={() => setHoveredCat(null)}>
          {/* Left Column: Vertical Category Menu with Hover Flyout */}
          <aside className="p1-hero-sidebar" aria-label="Danh mục sản phẩm">
            <ul className="p1-cat-list">
              {categories.map((cat) => (
                <li
                  key={cat.slug}
                  className={hoveredCat === cat.slug ? "is-hovered" : ""}
                  onMouseEnter={() => setHoveredCat(cat.slug)}
                >
                  <Link to={`/category/${encodeURIComponent(cat.slug)}`} className="p1-cat-link">
                    <span className="p1-cat-link-icon">{cat.icon}</span>
                    <span className="p1-cat-link-name">{cat.name}</span>
                    <span className="p1-cat-link-arrow">›</span>
                  </Link>
                </li>
              ))}
              <li>
                <Link to="/pc-builder" className="p1-cat-link is-builder-link">
                  <span className="p1-cat-link-icon">⚙</span>
                  <span className="p1-cat-link-name">Xây dựng cấu hình PC</span>
                  <span className="p1-cat-link-arrow">›</span>
                </Link>
              </li>
            </ul>

            {hoveredCat && HERO_SUB_MENUS[hoveredCat] && (
              <div className="p1-hero-flyout">
                <div className="p1-flyout-head">
                  <strong>{hoveredCat}</strong>
                  <Link to={`/category/${encodeURIComponent(hoveredCat)}`}>Xem tất cả →</Link>
                </div>
                <div className="p1-flyout-links">
                  {HERO_SUB_MENUS[hoveredCat].map((item) => (
                    <Link key={item.label} to={item.to}>
                      • {item.label}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </aside>

          {/* Center Column: Main Banner Slider */}
          <div className="p1-hero-slider">
            <article
              className="p1-slide-frame"
              style={{
                backgroundImage: `linear-gradient(100deg, rgba(18, 18, 18, 0.92) 8%, rgba(185, 0, 20, 0.68) 60%, rgba(18, 18, 18, 0.84)), url(${currentSlide.image})`,
              }}
            >
              <span className="p1-slide-kicker">{currentSlide.kicker}</span>
              <h1>{currentSlide.title}</h1>
              <p>{currentSlide.text}</p>
              <div className="p1-slide-actions">
                <Link to={currentSlide.to} className="p1-slide-cta">
                  {currentSlide.cta} →
                </Link>
                <Link to="/pc-builder" className="p1-slide-cta-outline">
                  ⚙ Build PC ngay
                </Link>
              </div>
            </article>

            <button
              type="button"
              className="p1-slider-arrow is-prev"
              onClick={prevSlide}
              aria-label="Banner trước"
            >
              ‹
            </button>
            <button
              type="button"
              className="p1-slider-arrow is-next"
              onClick={nextSlide}
              aria-label="Banner tiếp theo"
            >
              ›
            </button>

            <div className="p1-slider-dots" role="tablist" aria-label="Chọn banner">
              {HERO_SLIDES.map((item, idx) => (
                <button
                  key={item.title}
                  type="button"
                  className={idx === slide ? "is-active" : ""}
                  onClick={() => setSlide(idx)}
                  aria-label={item.title}
                />
              ))}
            </div>
          </div>

          {/* Right Column: 3 Stacked Promo Banners */}
          <div className="p1-hero-right-banners">
            {HERO_SIDE_BANNERS.map((banner) => (
              <Link key={banner.title} to={banner.to} className={`p1-side-promo ${banner.tone}`}>
                <span className="p1-side-promo-tag">{banner.tag}</span>
                <strong>{banner.title}</strong>
                <small>{banner.sub}</small>
              </Link>
            ))}
          </div>
        </div>

        {/* Sub-banner Row (4 equal columns) */}
        <div className="p1-sub-banners">
          {SUB_BANNERS.map((item) => (
            <Link key={item.title} to={item.to} className="p1-sub-banner-card">
              <span className="p1-sub-banner-icon">{item.icon}</span>
              <div>
                <strong>{item.title}</strong>
                <small>{item.desc}</small>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {catalogError && <p className="p1-container api-notice" role="alert">{catalogError} <button type="button" onClick={() => window.location.reload()}>Thử lại</button></p>}
      <section className="p1-container p1-section-gap">
        <div className="p1-flash-box">
          <div className="p1-flash-head">
            <div className="p1-flash-title-wrap">
              <span className="p1-flash-bolt">⚡</span>
              <h2>SẢN PHẨM ĐANG GIẢM GIÁ</h2>

            </div>
            <Link to="/promotions" className="p1-flash-all">
              Xem tất cả →
            </Link>
          </div>

          <div className="p1-product-grid p1-flash-grid">
            {flashSaleProducts.map((product) => (
              <ProductCard key={product.id} product={product} onAdded={setNotice} />
            ))}
          </div>
        </div>
      </section>

      {/* D1. FEATURED SECTION: PC GAMING BÁN CHẠY */}
      <section className="p1-container p1-section-gap">
        <div className="p1-category-block">
          <div className="p1-block-head">
            <div className="p1-block-title">
              <span className="p1-title-bar" />
              <h2>PC GAMING BÁN CHẠY</h2>
            </div>
            <div className="p1-block-controls">
              <div className="p1-quick-filters">
                {[
                  ["all", "Tất cả"],
                  ["under15", "Dưới 15 triệu"],
                  ["rtx", "RTX 40 Series"],
                  ["intel", "Core i5 / i7"],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`p1-filter-pill ${gamingFilter === key ? "is-active" : ""}`}
                    onClick={() => setGamingFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <Link to="/category/PC%20Gaming" className="p1-view-all">
                Xem tất cả &gt;
              </Link>
            </div>
          </div>

          <div className="p1-product-grid">
            {gamingProducts.map((product) => (
              <ProductCard key={`gaming-${product.id}`} product={product} onAdded={setNotice} />
            ))}
          </div>
        </div>
      </section>

      {/* D2. FEATURED SECTION: PC ĐỒ HỌA - WORKSTATION */}
      <section className="p1-container p1-section-gap">
        <div className="p1-category-block">
          <div className="p1-block-head">
            <div className="p1-block-title">
              <span className="p1-title-bar" />
              <h2>PC ĐỒ HỌA - WORKSTATION &amp; LAPTOP</h2>
            </div>
            <div className="p1-block-controls">
              <div className="p1-quick-filters">
                {[
                  ["all", "Tất cả"],
                  ["cpu", "CPU Render"],
                  ["laptop", "Laptop Creator"],
                  ["office", "PC Văn phòng"],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`p1-filter-pill ${workstationFilter === key ? "is-active" : ""}`}
                    onClick={() => setWorkstationFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <Link to="/category/PC%20v%C4%83n%20ph%C3%B2ng" className="p1-view-all">
                Xem tất cả &gt;
              </Link>
            </div>
          </div>

          <div className="p1-product-grid">
            {workstationProducts.map((product) => (
              <ProductCard key={`ws-${product.id}`} product={product} onAdded={setNotice} />
            ))}
          </div>
        </div>
      </section>

      {/* D3. FEATURED SECTION: LINH KIỆN MÁY TÍNH */}
      <section className="p1-container p1-section-gap">
        <div className="p1-category-block">
          <div className="p1-block-head">
            <div className="p1-block-title">
              <span className="p1-title-bar" />
              <h2>LINH KIỆN MÁY TÍNH CHÍNH HÃNG</h2>
            </div>
            <div className="p1-block-controls">
              <div className="p1-quick-filters">
                {[
                  ["all", "Tất cả"],
                  ["CPU", "CPU"],
                  ["VGA", "VGA"],
                  ["Mainboard", "Mainboard"],
                  ["RAM", "RAM"],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`p1-filter-pill ${partsFilter === key ? "is-active" : ""}`}
                    onClick={() => setPartsFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <Link to="/category/Linh%20ki%E1%BB%87n%20PC" className="p1-view-all">
                Xem tất cả &gt;
              </Link>
            </div>
          </div>

          <div className="p1-product-grid">
            {componentProducts.map((product) => (
              <ProductCard key={`parts-${product.id}`} product={product} onAdded={setNotice} />
            ))}
          </div>
        </div>
      </section>

      {/* D4. FEATURED SECTION: MÀN HÌNH & GAMING GEAR */}
      <section className="p1-container p1-section-gap">
        <div className="p1-category-block">
          <div className="p1-block-head">
            <div className="p1-block-title">
              <span className="p1-title-bar" />
              <h2>MÀN HÌNH GAMING &amp; GEAR</h2>
            </div>
            <div className="p1-block-controls">
              <div className="p1-quick-filters">
                {[
                  ["all", "Tất cả"],
                  ["monitor", "Màn hình Gaming"],
                  ["gear", "Gaming Gear"],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`p1-filter-pill ${monitorFilter === key ? "is-active" : ""}`}
                    onClick={() => setMonitorFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <Link to="/category/M%C3%A0n%20h%C3%ACnh" className="p1-view-all">
                Xem tất cả &gt;
              </Link>
            </div>
          </div>

          <div className="p1-product-grid">
            {monitorGearProducts.map((product) => (
              <ProductCard key={`mon-${product.id}`} product={product} onAdded={setNotice} />
            ))}
          </div>
        </div>
      </section>

      {/* E. THANH CAM KẾT (4 Cột ngang) */}
      <section className="p1-container p1-section-gap">
        <div className="p1-commitments-grid">
          {COMMITMENTS.map((item) => (
            <div key={item.title} className="p1-commitment-card">
              <span className="p1-commitment-icon">{item.icon}</span>
              <div>
                <strong>{item.title}</strong>
                <small>{item.desc}</small>
              </div>
            </div>
          ))}
        </div>
      </section>

      {notice && (
        <div className="toast" role="status">
          <span>✓</span> {notice}
        </div>
      )}
    </div>
  );
}
