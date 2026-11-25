import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { readStorage, writeStorage } from "../utils/format.js";
import { calculateDiscount } from "../data/promotions.js";

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => readStorage("nova-cart", []));
  const [promotion, setPromotion] = useState(() => readStorage("nova-promotion", null));

  useEffect(() => writeStorage("nova-cart", items), [items]);
  useEffect(() => {
    if (promotion) writeStorage("nova-promotion", promotion);
    else window.localStorage.removeItem("nova-promotion");
  }, [promotion]);

  const addItem = useCallback((product, quantity = 1) => {
    setItems((current) => {
      const existing = current.find((item) => item.product.id === product.id);
      if (existing) {
        return current.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: Math.min(item.quantity + quantity, product.inStock) }
            : item,
        );
      }
      return [...current, { product, quantity: Math.min(quantity, product.inStock) }];
    });
  }, []);

  const updateQuantity = useCallback((productId, quantity) => {
    if (quantity < 1) {
      setItems((current) => current.filter((item) => item.product.id !== productId));
      return;
    }
    setItems((current) => current.map((item) => (
      item.product.id === productId
        ? { ...item, quantity: Math.min(quantity, item.product.inStock) }
        : item
    )));
  }, []);

  const removeItem = useCallback((productId) => {
    setItems((current) => current.filter((item) => item.product.id !== productId));
  }, []);

  const clearCart = useCallback(() => setItems([]), []);
  const itemCount = items.reduce((total, item) => total + item.quantity, 0);
  const subtotal = items.reduce((total, item) => total + item.product.price * item.quantity, 0);
  const discount = calculateDiscount(promotion, subtotal);
  const total = Math.max(subtotal - discount, 0);
  const applyPromotion = useCallback((value) => setPromotion(value), []);
  const removePromotion = useCallback(() => setPromotion(null), []);

  const value = useMemo(() => ({
    items, itemCount, subtotal, discount, total, promotion, applyPromotion,
    removePromotion, addItem, updateQuantity, removeItem, clearCart,
  }), [items, itemCount, subtotal, discount, total, promotion, applyPromotion, removePromotion, addItem, updateQuantity, removeItem, clearCart]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart phải được sử dụng bên trong CartProvider.");
  return context;
}
