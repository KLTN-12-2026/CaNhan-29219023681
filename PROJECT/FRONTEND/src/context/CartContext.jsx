import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { readStorage, writeStorage } from "../utils/format.js";
import { calculateDiscount } from "@catalog/promotions.js";

import { request, isApiConfigured } from "../services/http.js";

const CartContext = createContext(null);

function getActiveAuth() {
  const role = (sessionStorage.getItem("nova-role") || "").toLowerCase();
  const hasSession = Boolean(
    sessionStorage.getItem("nova-access-token") || sessionStorage.getItem("nova-auth-user"),
  );
  return { hasSession, role };
}

function customerEmail() {
  return getActiveAuth().role === "customer" ? sessionStorage.getItem("nova-auth-user")?.trim().toLowerCase() || "" : "";
}

function subscribeAuth(listener) {
  window.addEventListener("nova-auth-changed", listener);
  return () => window.removeEventListener("nova-auth-changed", listener);
}

// Only the customer signed in at startup can inherit an earlier unscoped cart.
const legacyOwner = customerEmail();

export function CartProvider({ children }) {
  const owner = useSyncExternalStore(subscribeAuth, customerEmail);
  return <CustomerCart key={owner} owner={owner}>{children}</CustomerCart>;
}

function CustomerCart({ children, owner }) {
  const cartKey = `nova-cart:${owner}`;
  const promotionKey = `nova-promotion:${owner}`;
  const inherit = owner && owner === legacyOwner;
  const [items, setItems] = useState(() => {
    const saved = owner ? readStorage(cartKey, inherit ? readStorage("nova-cart", []) : []) : [];
    return Array.isArray(saved) ? saved : [];
  });
  const queue = useRef(Promise.resolve());
  const generation = useRef(0);
  const [syncError, setSyncError] = useState("");
  const connected = Boolean(owner && isApiConfigured());
  const enqueue = useCallback((mode, lines) => {
    if (!connected) return Promise.resolve();
    const version = ++generation.current;
    const job = queue.current.catch(() => {}).then(async () => {
      if (customerEmail() !== owner) return;
      if (mode) await request("/me/cart/items", { method: "PATCH", body: JSON.stringify({ mode, items: lines }) });
      if (customerEmail() !== owner || version !== generation.current) return;
      const remote = await request("/me/cart");
      if (customerEmail() === owner && version === generation.current) {
        setItems(remote.items.map(({product, quantity}) => ({product, quantity})));
      }
    });
    queue.current = job;
    job.catch(error => { if (customerEmail() === owner) setSyncError(error.message); });
    return job;
  }, [connected, owner]);
  const refreshCart = useCallback(() => enqueue(null), [enqueue]);
  const flushCart = useCallback(() => queue.current, []);
  useEffect(() => {
    if (!connected) return;
    const marker = cartKey + ":imported";
    const legacy = readStorage(cartKey, inherit ? readStorage("nova-cart", []) : []);
    if (!localStorage.getItem(marker) && Array.isArray(legacy) && legacy.length) {
      enqueue("import", legacy.map(i => ({productId:i.product.id, quantity:i.quantity})))
        .then(() => localStorage.setItem(marker,"1")).catch(() => {});
    } else {
      localStorage.setItem(marker, "1");
      refreshCart();
    }
    window.addEventListener("focus", refreshCart);
    window.addEventListener("online", refreshCart);
    return () => { window.removeEventListener("focus", refreshCart); window.removeEventListener("online", refreshCart); };
  }, [cartKey, connected, enqueue, inherit, refreshCart]);
  const [promotion, setPromotion] = useState(() => owner ? readStorage(promotionKey, inherit ? readStorage("nova-promotion", null) : null) : null);

  useEffect(() => {
    if (!owner) return;
    writeStorage(cartKey, items);
    if (inherit) localStorage.removeItem("nova-cart");
  }, [owner, items, cartKey, inherit]);
  useEffect(() => {
    if (!owner) return;
    if (promotion) writeStorage(promotionKey, promotion);
    else localStorage.removeItem(promotionKey);
    if (inherit) localStorage.removeItem("nova-promotion");
  }, [owner, promotion, promotionKey, inherit]);

  const addItem = useCallback((product, quantity = 1) => {
    const { hasSession, role } = getActiveAuth();

    if (!hasSession || !role) {
      const returnUrl = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
      window.location.assign(`/login?returnUrl=${returnUrl}`);
      return false;
    }

    if (role !== "customer") {
      window.alert(
        "Chỉ tài khoản Khách hàng (Customer) mới được phép thêm sản phẩm vào giỏ hàng và mua sắm.",
      );
      return false;
    }

    const maxStock = Math.min(99, Number(product.inStock ?? 99));
    if (maxStock < 1 || !Number.isFinite(maxStock) || !Number.isInteger(quantity) || quantity < 1) return false;
    enqueue("add", [{ productId: product.id, quantity }]);
    setItems((current) => {
      const existing = current.find((item) => item.product.id === product.id);
      if (existing) {
        return current.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: Math.min(item.quantity + quantity, maxStock) }
            : item,
        );
      }
      return [...current, { product, quantity: Math.min(quantity, maxStock) }];
    });
    return true;
  }, [enqueue]);

  const updateQuantity = useCallback((productId, quantity) => {
    enqueue("set", [{productId, quantity: Math.max(0, quantity)}]);
    if (quantity < 1) {
      setItems((current) => current.filter((item) => item.product.id !== productId));
      return;
    }
    setItems((current) =>
      current.map((item) => {
        if (item.product.id !== productId) return item;
        const maxStock = Math.max(1, Math.min(99, Number(item.product.inStock ?? 99)));
        return { ...item, quantity: Math.min(quantity, maxStock) };
      }),
    );
  }, [enqueue]);

  const removeItem = useCallback((productId) => {
    enqueue("set", [{productId, quantity:0}]);
    setItems((current) => current.filter((item) => item.product.id !== productId));
  }, [enqueue]);

  const subtractItems = useCallback((purchasedItems) => {
    const quantities = new Map(purchasedItems.map(({ productId, quantity }) => [productId, quantity]));
    setItems((current) => current.flatMap((item) => {
      const quantity = item.quantity - (quantities.get(item.product.id) || 0);
      return quantity > 0 ? [{ ...item, quantity }] : [];
    }));
  }, []);
  const clearCart = useCallback(() => { enqueue("set", items.map(i => ({productId:i.product.id, quantity:0}))); setItems([]); }, [items, enqueue]);
  const itemCount = items.reduce((total, item) => total + item.quantity, 0);
  const subtotal = items.reduce((total, item) => total + item.product.price * item.quantity, 0);
  const discount = calculateDiscount(promotion, subtotal);
  const total = Math.max(subtotal - discount, 0);
  const applyPromotion = useCallback((value) => setPromotion(value), []);
  const removePromotion = useCallback(() => setPromotion(null), []);

  const value = useMemo(
    () => ({
      items,
      itemCount,
      subtotal,
      discount,
      total,
      promotion,
      applyPromotion,
      removePromotion,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      subtractItems, refreshCart, flushCart,
    }),
    [
      items,
      itemCount,
      subtotal,
      discount,
      total,
      promotion,
      applyPromotion,
      removePromotion,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      subtractItems, refreshCart, flushCart,
    ],
  );

  return <CartContext.Provider value={value}>{syncError && <div role="alert">Chưa đồng bộ được giỏ hàng. {syncError} <button onClick={() => {setSyncError(""); refreshCart();}}>Tải lại giỏ</button></div>}{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart phải được sử dụng bên trong CartProvider.");
  return context;
}
