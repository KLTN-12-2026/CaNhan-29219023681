import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { products } from "@catalog/products.js";
import { ProductCard } from "../components/ProductCard.jsx";
import "../components/product-gallery.css";
import { useCart } from "../context/CartContext.jsx";
import { formatPrice } from "../utils/format.js";
import { fetchProduct, fetchProducts, isApiConfigured } from "../services/api.js";

const TRUST_POLICIES = [
  { icon: "▤", text: "Chọn giao tận nơi hoặc nhận tại showroom khi đặt hàng." },
  { icon: "↻", text: "Gửi yêu cầu bảo hành, đổi trả từ lịch sử mua hàng." },
];

export function ProductPage() {
  const { productId } = useParams();
  const navigate = useNavigate();
  const [remoteProduct, setRemoteProduct] = useState(null);
  const [apiError, setApiError] = useState("");
  const [loading, setLoading] = useState(isApiConfigured);
  const [related, setRelated] = useState([]);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [specsModalOpen, setSpecsModalOpen] = useState(false);

  const { addItem } = useCart();
  const product = isApiConfigured() ? (remoteProduct?.id === productId ? remoteProduct : null) : products.find(item => item.id === productId);

  useEffect(() => {
    setRemoteProduct(null);
    setApiError("");
    setQuantity(1);
    setActiveImageIdx(0);
    setDescExpanded(false);
    setSpecsModalOpen(false);

    if (!isApiConfigured()) return;
    let active = true;
    setLoading(true);
    fetchProduct(productId)
      .then((result) => {
        if (active) setRemoteProduct(result);
      })
      .catch((error) => {
        if (active) {
          setApiError(error.message);
          console.error("Không thể tải chi tiết sản phẩm từ API.", error);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [productId]);

  useEffect(() => {
    if (!toastMsg) return undefined;
    const timer = setTimeout(() => setToastMsg(""), 2200);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  const gallery = useMemo(() => {
    if (!product) return [];
    if (Array.isArray(product.images) && product.images.length > 0) {
      return product.images;
    }
    return product.image ? [product.image] : [];
  }, [product]);

  const specRows = useMemo(() => {
    if (!product) return [];
    const rows = [];
    if (product.sku) rows.push(["Mã sản phẩm (SKU)", product.sku]);
    if (product.brand) rows.push(["Thương hiệu", product.brand]);
    if (product.category) rows.push(["Danh mục", product.category]);
    if (product.warranty) rows.push(["Bảo hành", product.warranty]);
    if (product.socket) rows.push(["Socket hỗ trợ", product.socket]);
    if (product.coresThreads) rows.push(["Số nhân / Số luồng", product.coresThreads]);
    if (product.ramType) rows.push(["Loại bộ nhớ RAM", product.ramType]);
    if (product.tdp) rows.push(["Công suất tiêu thụ (TDP)", product.tdp]);
    if (Array.isArray(product.specs)) {
      product.specs.forEach((spec, idx) => {
        if (!rows.some(([, val]) => val === spec)) {
          rows.push([`Thông số nổi bật ${idx + 1}`, spec]);
        }
      });
    }
    return rows;
  }, [product]);

  useEffect(() => {
    if (!isApiConfigured() || !product) return;
    let active = true;
    setRelated([]);
    fetchProducts({ category: product.category }).then(({ items }) => {
      if (active) setRelated(items.filter(item => item.id !== product.id).slice(0, 5));
    }).catch(() => {});
    return () => { active = false; };
  }, [product]);
  const relatedProducts = isApiConfigured() ? related : products.filter(item => item.id !== product?.id && item.category === product?.category).slice(0, 5);

  if (!product && loading) {
    return (
      <div className="p4-page">
        <div className="p1-container">
          <div className="empty-products" role="status">
            <strong>Đang tải sản phẩm…</strong>
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="p4-page">
        <div className="p1-container">
          <div className="empty-products">
            <strong>{apiError || "Không tìm thấy sản phẩm"}</strong>
            <Link to="/products" className="button-primary">
              Quay lại cửa hàng
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const maxStock = Math.max(1, product.inStock || 1);
  const inStock = (product.inStock ?? 1) > 0;
  const discountPercent =
    product.oldPrice && product.oldPrice > product.price
      ? Math.round((1 - product.price / product.oldPrice) * 100)
      : 0;
  const visibleSpecs = specRows.slice(0, 8);

  function addToCart() {
    if (!addItem(product, quantity)) return;
    setAdded(true);
    setToastMsg(`Đã thêm ${quantity} × "${product.name}" vào giỏ hàng`);
    window.setTimeout(() => setAdded(false), 1800);
  }

  function buyNow() {
    if (addItem(product, quantity)) navigate("/checkout", { state: { selectedIds: [product.id] } });
  }

  return (
    <div className="p4-page">
      <div className="p1-container">
        {/* 1. Breadcrumb */}
        <nav className="p4-breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Trang chủ</Link>
          <span>/</span>
          <Link to={`/category/${encodeURIComponent(product.category)}`}>
            {product.category}
          </Link>
          <span>/</span>
          <span className="is-current">{product.name}</span>
        </nav>

        {/* 2. Product Overview Card */}
        <section className="p4-overview-card">
          {/* Product Header */}
          <div className="p4-overview-header">
            <h1>{product.name}</h1>
            <div className="p4-meta-row">
              <span>
                Mã SP: <strong>{product.sku || product.id.toUpperCase()}</strong>
              </span>
              <span className="p4-meta-sep">|</span>
              <span className="p4-meta-rating">
                <i className="p4-stars">{"★".repeat(Math.min(5, Math.max(0, Math.round(product.rating || 0))))}</i> {product.reviews ? product.rating : "—"}{" "}
                <small>({product.reviews || 0} đánh giá)</small>
              </span>
              <span className="p4-meta-sep">|</span>
              <span className={`p4-stock-status ${inStock ? "is-in" : "is-out"}`}>
                Tình trạng: <strong>{inStock ? `Còn hàng (${product.inStock})` : "Hết hàng"}</strong>
              </span>
              <span className="p4-meta-sep">|</span>
              <span>
                Bảo hành: <strong>{product.warranty || "Xem chính sách bảo hành"}</strong>
              </span>
            </div>
          </div>

          {/* Overview Body: 12-Column Grid */}
          <div className="p4-overview-grid">
            {/* Left Column (5 cols): Gallery */}
            <div className="p4-gallery-col">
              <div
                className="p4-main-image-box"
                onClick={() => setLightboxOpen(true)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setLightboxOpen(true);
                  }
                }}
                title="Bấm để phóng to ảnh"
              >
                {discountPercent > 0 ? (
                  <span className="p4-img-badge">-{discountPercent}%</span>
                ) : product.badge ? (
                  <span className="p4-img-badge">{product.badge}</span>
                ) : null}

                {gallery.length > 1 && (
                  <>
                    <button
                      type="button"
                      className="p4-gallery-nav is-prev"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveImageIdx((i) => (i - 1 + gallery.length) % gallery.length);
                      }}
                      aria-label="Ảnh trước"
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      className="p4-gallery-nav is-next"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveImageIdx((i) => (i + 1) % gallery.length);
                      }}
                      aria-label="Ảnh tiếp theo"
                    >
                      ›
                    </button>
                    <span className="p4-gallery-counter">
                      {activeImageIdx + 1} / {gallery.length}
                    </span>
                  </>
                )}

                <img
                  src={gallery[activeImageIdx] || product.image}
                  alt={product.name}
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = "/images/catalog-placeholder.svg";
                  }}
                />
              </div>

              {gallery.length > 1 && (
                <div className="p4-thumb-row">
                  {gallery.slice(0, 5).map((imgUrl, idx) => (
                    <button
                      key={`${product.id}-thumb-${idx}`}
                      type="button"
                      className={`p4-thumb-btn ${idx === activeImageIdx ? "is-active" : ""}`}
                      onClick={() => setActiveImageIdx(idx)}
                      aria-label={`Xem ảnh ${idx + 1}`}
                    >
                      <img src={imgUrl} alt={`${product.name} - ${idx + 1}`} />
                    </button>
                  ))}
                </div>
              )}

              {lightboxOpen && (
                <div
                  className="p4-lightbox-backdrop"
                  onClick={() => setLightboxOpen(false)}
                  role="dialog"
                  aria-modal="true"
                  aria-label="Phóng to hình ảnh sản phẩm"
                >
                  <div className="p4-lightbox-dialog" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="p4-lightbox-close"
                      onClick={() => setLightboxOpen(false)}
                      aria-label="Đóng phóng to"
                    >
                      ✕
                    </button>
                    <div className="p4-lightbox-stage">
                      {gallery.length > 1 && (
                        <>
                          <button
                            type="button"
                            className="p4-gallery-nav is-prev"
                            onClick={() => setActiveImageIdx((i) => (i - 1 + gallery.length) % gallery.length)}
                            aria-label="Ảnh trước"
                          >
                            ‹
                          </button>
                          <button
                            type="button"
                            className="p4-gallery-nav is-next"
                            onClick={() => setActiveImageIdx((i) => (i + 1) % gallery.length)}
                            aria-label="Ảnh tiếp theo"
                          >
                            ›
                          </button>
                        </>
                      )}
                      <img
                        src={gallery[activeImageIdx] || product.image}
                        alt={product.name}
                      />
                    </div>
                    <div className="p4-lightbox-caption">
                      {product.name} ({activeImageIdx + 1}/{Math.min(gallery.length, 5)})
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Middle Column (4 cols): Price, Promo Box, Quantity, CTAs */}
            <div className="p4-buy-col">
              {/* Price Box */}
              <div className="p4-price-box">
                <div className="p4-price-main-row">
                  <strong className="p4-price-current">
                    {formatPrice(product.price)}
                  </strong>
                  {product.oldPrice && product.oldPrice > product.price && (
                    <del className="p4-price-old">{formatPrice(product.oldPrice)}</del>
                  )}
                  {discountPercent > 0 && (
                    <span className="p4-price-discount">-{discountPercent}%</span>
                  )}
                </div>
                <div className="p4-price-sub-row">
                  <span className="p4-vat-tag">Đã bao gồm VAT</span>
                  {product.oldPrice && product.oldPrice > product.price && (
                    <span className="p4-save-text">
                      Tiết kiệm {formatPrice(product.oldPrice - product.price)}
                    </span>
                  )}
                </div>
              </div>

              {/* Quantity Selector */}
              <div className="p4-qty-row">
                <span className="p4-qty-label">Số lượng:</span>
                <div className="p4-qty-control">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    aria-label="Giảm số lượng"
                  >
                    −
                  </button>
                  <span className="p4-qty-val">{quantity}</span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(maxStock, q + 1))}
                    aria-label="Tăng số lượng"
                  >
                    +
                  </button>
                </div>
                <small className="p4-qty-stock">
                  {inStock ? `${product.inStock} sản phẩm có sẵn` : "Tạm hết hàng"}
                </small>
              </div>

              {/* Action CTAs */}
              <div className="p4-cta-stack">
                <button
                  type="button"
                  className="p4-btn-buy-now"
                  onClick={buyNow}
                  disabled={!inStock || Boolean(apiError)}
                >
                  <strong>MUA NGAY</strong>
                  <small>Giao hàng tận nơi hoặc nhận tại cửa hàng</small>
                </button>

                <div className="p4-cta-sub-grid">
                  <button
                    type="button"
                    className="p4-btn-add-cart"
                    onClick={addToCart}
                    disabled={!inStock || Boolean(apiError)}
                  >
                    <span>🛒</span>
                    <span>{added ? "ĐÃ THÊM VÀO GIỎ ✓" : "THÊM VÀO GIỎ HÀNG"}</span>
                  </button>

                  <Link to="/pc-builder" className="p4-btn-consult">
                    <span>⚙</span>
                    <span>TƯ VẤN CẤU HÌNH</span>
                  </Link>
                </div>
              </div>
            </div>

            {/* Right Column (3 cols): Trust / Yên tâm mua hàng */}
            <aside className="p4-trust-col">
              <div className="p4-trust-box">
                <h3>Yên tâm mua hàng</h3>
                <ul className="p4-trust-list">
                  {TRUST_POLICIES.map((item) => (
                    <li key={item.text}>
                      <span className="p4-trust-icon">{item.icon}</span>
                      <span>{item.text}</span>
                    </li>
                  ))}
                </ul>
                <div className="p4-trust-hotline">
                  <small>Gọi đặt mua nhanh (08:30 – 21:00)</small>
                  <a href="tel:19006868">📞 1900 6868</a>
                </div>
              </div>
            </aside>
          </div>
        </section>

        {/* 3. Details & Specs (8 cols / 4 cols) */}
        <section className="p4-details-grid">
          {/* Left 8 Cols: Highlights Description + Rating Overview */}
          <div className="p4-details-left">
            <div className="p4-content-card">
              <div className="p4-card-head">
                <span className="p1-title-bar" />
                <h2>ĐẶC ĐIỂM NỔI BẬT</h2>
              </div>

              <div className={`p4-desc-body ${descExpanded ? "is-expanded" : ""}`}>
                <p className="p4-desc-lead">{product.description}</p>

                {Array.isArray(product.specs) && product.specs.length > 0 && (
                  <>
                    <h3>Điểm mạnh cấu hình nổi bật</h3>
                    <ul className="p4-desc-bullets">
                      {product.specs.map((spec) => (
                        <li key={spec}>{spec}</li>
                      ))}
                    </ul>
                  </>
                )}

                <Link to="/warranty">Xem chính sách và hướng dẫn bảo hành</Link>

                {!descExpanded && <div className="p4-desc-fade" aria-hidden="true" />}
              </div>

              <div className="p4-desc-toggle-wrap">
                <button
                  type="button"
                  className="p4-desc-toggle-btn"
                  onClick={() => setDescExpanded((prev) => !prev)}
                >
                  {descExpanded ? "Thu gọn nội dung ▴" : "Xem thêm nội dung ▾"}
                </button>
              </div>
            </div>

            {/* Rating & Review Card */}
            <div className="p4-content-card">
              <div className="p4-card-head">
                <span className="p1-title-bar" />
                <h2>ĐÁNH GIÁ &amp; NHẬN XÉT</h2>
              </div>
              <div className="p4-review-summary">
                <div className="p4-review-score">
                  <strong>{product.reviews ? product.rating : "—"}/5</strong>
                  <span className="p4-stars">{"★".repeat(Math.min(5, Math.max(0, Math.round(product.rating || 0))))}</span>
                  <small>{product.reviews || 0} lượt đánh giá</small>
                </div>
                <div className="p4-review-note">
                  <Link to={`/compare?ids=${encodeURIComponent(product.id)}`} className="p4-compare-link">
                    ⚖ So sánh thông số với sản phẩm khác →
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* Right 4 Cols: Sticky Technical Specs */}
          <aside className="p4-details-right">
            <div className="p4-specs-card">
              <div className="p4-card-head">
                <span className="p1-title-bar" />
                <h2>THÔNG SỐ KỸ THUẬT</h2>
              </div>

              <div className="p4-specs-table-wrap">
                <table className="p4-specs-table">
                  <tbody>
                    {visibleSpecs.map(([label, value]) => (
                      <tr key={label}>
                        <th>{label}</th>
                        <td>{value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <button
                type="button"
                className="p4-specs-more-btn"
                onClick={() => setSpecsModalOpen(true)}
              >
                Xem cấu hình chi tiết
              </button>
            </div>
          </aside>
        </section>

        {/* 4. Similar Products (5-col ProductCard Grid) */}
        {relatedProducts.length > 0 && (
          <section className="p4-related-card">
            <div className="p1-block-head">
              <div className="p1-block-title">
                <span className="p1-title-bar" />
                <h2>SẢN PHẨM TƯƠNG TỰ</h2>
              </div>
              <Link
                to={`/category/${encodeURIComponent(product.category)}`}
                className="p1-view-all"
              >
                Xem tất cả &gt;
              </Link>
            </div>

            <div className="p1-product-grid">
              {relatedProducts.map((item) => (
                <ProductCard key={item.id} product={item} onAdded={setToastMsg} />
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Full Specs Modal */}
      {specsModalOpen && (
        <div
          className="p4-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setSpecsModalOpen(false)}
        >
          <div className="p4-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="p4-modal-head">
              <h3>Thông số kỹ thuật chi tiết</h3>
              <button
                type="button"
                className="p4-modal-close"
                onClick={() => setSpecsModalOpen(false)}
                aria-label="Đóng"
              >
                ✕
              </button>
            </div>
            <div className="p4-modal-body">
              <p className="p4-modal-product-name">{product.name}</p>
              <table className="p4-specs-table">
                <tbody>
                  {specRows.map(([label, value]) => (
                    <tr key={`modal-${label}`}>
                      <th>{label}</th>
                      <td>{value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="toast" role="status">
          <span>✓</span> {toastMsg}
        </div>
      )}
    </div>
  );
}
