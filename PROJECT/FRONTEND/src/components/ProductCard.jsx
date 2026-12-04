import { Link } from "react-router-dom";
import { useCart } from "../context/CartContext.jsx";
import { formatPrice } from "../utils/format.js";
import "./product-gallery.css";

function computeDiscount(product) {
  if (!product?.oldPrice || product.oldPrice <= product.price) return 0;
  return Math.round((1 - product.price / product.oldPrice) * 100);
}

function extractSpecPills(product) {
  if (Array.isArray(product?.specs) && product.specs.length > 0) {
    return product.specs
      .filter((item) => item && !/bảo hành/i.test(item))
      .slice(0, 4)
      .map((item) => item.replace(/^(Intel|AMD|NVIDIA|GeForce|Socket|SSD|RAM)\s+/i, "").trim())
      .map((item) => (item.length > 18 ? `${item.slice(0, 17)}…` : item));
  }
  const fallback = [product?.brand, product?.category, product?.socket, product?.ramType].filter(Boolean);
  return fallback.slice(0, 3);
}

export function ProductCard({ product, onAdded, showAddButton = true }) {
  const { addItem } = useCart();
  const discount = computeDiscount(product);
  const specPills = extractSpecPills(product);

  function addToCart(event) {
    event.preventDefault();
    if (addItem(product)) onAdded?.(`Đã thêm "${product.name}" vào giỏ hàng`);
  }

  return (
    <article className="p1-product-card">
      <Link to={`/products/${product.id}`} className="p1-card-media">
        <div className="p1-card-badges">
          {discount > 0 ? (
            <span className="p1-badge-discount">-{discount}%</span>
          ) : product.badge ? (
            <span className="p1-badge-discount">{product.badge}</span>
          ) : null}
        </div>
        <img
          src={product.image}
          alt={product.name}
          loading="lazy"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = "/images/catalog-placeholder.svg";
          }}
        />
      </Link>

      <div className="p1-card-body">
        {specPills.length > 0 && (
          <div className="p1-spec-pills" aria-label="Thông số nổi bật">
            {specPills.map((spec, idx) => (
              <span key={`${product.id}-spec-${idx}`} className="p1-spec-pill">
                {spec}
              </span>
            ))}
          </div>
        )}

        <h3 className="p1-card-title">
          <Link to={`/products/${product.id}`} title={product.name}>
            {product.name}
          </Link>
        </h3>

        <div className="p1-card-price-block">
          <strong className="p1-price-now">{formatPrice(product.price)}</strong>
          {product.oldPrice > product.price && (
            <del className="p1-price-old">{formatPrice(product.oldPrice)}</del>
          )}
        </div>

        {showAddButton && (
          <button
            className="p1-card-add-btn"
            type="button"
            onClick={addToCart}
            disabled={product.inStock === 0}
          >
            {product.inStock === 0 ? "Hết hàng" : "+ Thêm vào giỏ"}
          </button>
        )}
      </div>
    </article>
  );
}
