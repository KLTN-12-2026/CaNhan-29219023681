import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useCart } from "../context/CartContext.jsx";
import { formatPrice } from "../utils/format.js";

export function CartPage() {
  const { items, updateQuantity, removeItem } = useCart();
  const navigate = useNavigate();

  const [selectedIds, setSelectedIds] = useState(() => items.map((i) => i.product.id));
  const [expandedPartsId, setExpandedPartsId] = useState(null);
  const [cartToast, setCartToast] = useState(() => {
    try {
      const msg = sessionStorage.getItem("nova-cart-toast") || "";
      if (msg) sessionStorage.removeItem("nova-cart-toast");
      return msg;
    } catch {
      return "";
    }
  });

  // Synchronize selection if items change
  const validSelectedIds = useMemo(() => {
    const itemIds = new Set(items.map((i) => i.product.id));
    return selectedIds.filter((id) => itemIds.has(id));
  }, [items, selectedIds]);

  const allSelected = items.length > 0 && validSelectedIds.length === items.length;

  function toggleSelectAll() {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((i) => i.product.id));
    }
  }

  function toggleSelectItem(productId) {
    setSelectedIds((current) =>
      current.includes(productId)
        ? current.filter((id) => id !== productId)
        : [...current, productId],
    );
  }

  function removeSelectedItems() {
    validSelectedIds.forEach((id) => removeItem(id));
    setSelectedIds([]);
  }

  const selectedItems = useMemo(
    () => items.filter((i) => validSelectedIds.includes(i.product.id)),
    [items, validSelectedIds],
  );

  const selectedSubtotal = useMemo(
    () => selectedItems.reduce((acc, i) => acc + i.product.price * i.quantity, 0),
    [selectedItems],
  );

  const totalItemCount = items.reduce((acc, i) => acc + i.quantity, 0);

  return (
    <div className="p7-page">
      <div className="p1-container">
        {/* Breadcrumb */}
        <nav className="p4-breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Trang chủ</Link>
          <span>/</span>
          <span className="is-current">Giỏ hàng</span>
        </nav>

        {/* 3-Step Checkout Stepper */}
        <div className="p7-stepper" aria-label="Tiến trình đặt hàng">
          <div className="p7-step is-active">
            <span className="p7-step-dot">1</span>
            <strong>Giỏ hàng</strong>
          </div>
          <span className="p7-step-line" />
          <div className="p7-step">
            <span className="p7-step-dot">2</span>
            <span>Thông tin &amp; Thanh toán</span>
          </div>
          <span className="p7-step-line" />
          <div className="p7-step">
            <span className="p7-step-dot">3</span>
            <span>Hoàn tất đơn hàng</span>
          </div>
        </div>

        {cartToast && (
          <div
            role="status"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              padding: "12px 16px",
              marginBottom: 16,
              borderRadius: 10,
              background: "#ECFDF5",
              border: "1px solid #A7F3D0",
              color: "#065F46",
              fontSize: 14,
              fontWeight: 500,
            }}
          >
            <span>✓ {cartToast}</span>
            <button
              type="button"
              onClick={() => setCartToast("")}
              style={{
                background: "transparent",
                border: "none",
                color: "#065F46",
                fontWeight: 700,
                cursor: "pointer",
                fontSize: 16,
              }}
              aria-label="Đóng thông báo"
            >
              ✕
            </button>
          </div>
        )}

        {/* Empty Cart State */}
        {!items.length ? (
          <section className="p7-empty-card">
            <div className="p7-empty-icon" aria-hidden="true">🛒</div>
            <h1>Giỏ hàng của bạn đang trống</h1>
            <p>
              Chưa có sản phẩm hoặc cấu hình PC nào trong giỏ hàng. Hãy khám phá linh kiện chính hãng hoặc tự dựng cấu hình ngay!
            </p>
            <div className="p7-empty-actions">
              <Link className="p7-btn-primary" to="/products">
                Tiếp tục mua sắm
              </Link>
              <Link className="p7-btn-outline" to="/pc-builder">
                Xây dựng cấu hình PC
              </Link>
            </div>
          </section>
        ) : (
          /* 12-Column Cart Grid (8 cols Left / 4 cols Right Sticky) */
          <div className="p7-main-grid">
            {/* Left Column (8 Cols) */}
            <div className="p7-left-col">
              {/* Cart Header Card */}
              <div className="p7-cart-head-card">
                <div className="p7-cart-head-left">
                  <label className="p7-check-all">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      aria-label="Chọn tất cả sản phẩm"
                    />
                    <span>Chọn tất cả</span>
                  </label>
                  <span className="p7-cart-count-title">
                    Giỏ hàng của bạn (<strong>{totalItemCount}</strong> sản phẩm)
                  </span>
                </div>

                <button
                  type="button"
                  className="p7-delete-all-btn"
                  disabled={validSelectedIds.length === 0}
                  onClick={removeSelectedItems}
                >
                  🗑 Xóa đã chọn ({validSelectedIds.length})
                </button>
              </div>

              {/* Cart Items List Card */}
              <section className="p7-items-card" aria-label="Danh sách sản phẩm trong giỏ">
                {items.map(({ product, quantity }) => {
                  const isChecked = validSelectedIds.includes(product.id);
                  const isCustomPc = Boolean(product.customParts && product.customParts.length > 0);
                  const isPartsExpanded = expandedPartsId === product.id;

                  return (
                    <article key={product.id} className="p7-cart-row">
                      <label className="p7-row-check">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectItem(product.id)}
                          aria-label={`Chọn ${product.name}`}
                        />
                      </label>

                      <Link to={`/products/${product.id}`} className="p7-row-thumb">
                        <img src={product.image} alt={product.name} />
                      </Link>

                      <div className="p7-row-info">
                        <h3>
                          <Link to={`/products/${product.id}`}>{product.name}</Link>
                        </h3>
                        <div className="p7-row-meta">
                          <span>SKU: {product.sku || product.id.toUpperCase()}</span>
                          <span>•</span>
                          <span>BH: {product.warranty || "36 tháng chính hãng"}</span>
                        </div>

                        {isCustomPc && (
                          <div className="p7-custom-parts">
                            <button
                              type="button"
                              className="p7-expand-btn"
                              onClick={() =>
                                setExpandedPartsId(isPartsExpanded ? null : product.id)
                              }
                            >
                              {isPartsExpanded
                                ? "▾ Thu gọn cấu hình"
                                : `▸ Xem ${product.customParts.length} linh kiện đi kèm`}
                            </button>
                            {isPartsExpanded && (
                              <ul>
                                {product.customParts.map((part, idx) => (
                                  <li key={idx}>• {part}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="p7-row-price-col">
                        <strong>{formatPrice(product.price)}</strong>
                        {product.oldPrice && product.oldPrice > product.price && (
                          <del>{formatPrice(product.oldPrice)}</del>
                        )}
                      </div>

                      <div className="p7-row-qty-col">
                        <div className="p6-qty-ctrl">
                          <button
                            type="button"
                            onClick={() => updateQuantity(product.id, quantity - 1)}
                            aria-label="Giảm số lượng"
                          >
                            −
                          </button>
                          <span>{quantity}</span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(product.id, quantity + 1)}
                            aria-label="Tăng số lượng"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <div className="p7-row-total-col">
                        <strong>{formatPrice(product.price * quantity)}</strong>
                      </div>

                      <button
                        type="button"
                        className="p7-row-trash"
                        title="Xóa sản phẩm"
                        aria-label={`Xóa ${product.name}`}
                        onClick={() => removeItem(product.id)}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3 6h18" />
                          <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                          <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                        </svg>
                      </button>
                    </article>
                  );
                })}
              </section>
            </div>

            {/* Right Column (4 Cols Sticky Order Summary) */}
            <aside className="p7-right-col">
              <div className="p7-summary-card">
                <h2>TÓM TẮT ĐƠN HÀNG</h2>

                <div className="p7-summary-lines">
                  <div className="p7-summary-line">
                    <span>Tạm tính ({selectedItems.reduce((a, b) => a + b.quantity, 0)} sản phẩm)</span>
                    <strong>{formatPrice(selectedSubtotal)}</strong>
                  </div>
                  <div className="p7-summary-line">
                    <span>Giảm giá</span>
                    <strong className="is-green">0đ</strong>
                  </div>
                  <div className="p7-summary-line">
                    <span>Phí vận chuyển</span>
                    <small>Tính ở bước thanh toán</small>
                  </div>
                </div>

                <div className="p7-dashed-divider" />

                <div className="p7-summary-total">
                  <div>
                    <strong>Tổng cộng</strong>
                    <small>Đã bao gồm VAT (nếu có)</small>
                  </div>
                  <strong className="p7-total-price">{formatPrice(selectedSubtotal)}</strong>
                </div>

                <button
                  type="button"
                  className="p7-checkout-cta"
                  disabled={validSelectedIds.length === 0}
                  onClick={() => navigate("/checkout", { state: { selectedIds: validSelectedIds } })}
                >
                  TIẾN HÀNH ĐẶT HÀNG
                </button>

                <Link to="/products" className="p7-continue-link">
                  ← Tiếp tục mua sắm
                </Link>
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
