export const promotions = [
  {
    id: "gaming-season",
    code: "NOVA5",
    type: "percent",
    value: 5,
    minimumOrderAmount: 5000000,
    maximumDiscountAmount: 1000000,
    title: "Lên đời gaming gear",
    eyebrow: "NOVA GAMING WEEK",
    description: "Giảm 5% đơn hàng linh kiện và PC từ 5 triệu, giảm tối đa 1 triệu đồng.",
    label: "GIẢM 5%",
    theme: "campaign-orange",
    href: "/category/PC%20Gaming",
    endsAt: "2026-12-31T23:59:59+07:00",
  },
  {
    id: "pc-upgrade",
    code: "GAME500",
    type: "amount",
    value: 500000,
    minimumOrderAmount: 15000000,
    maximumDiscountAmount: 500000,
    title: "Build PC nhận quà",
    eyebrow: "PC UPGRADE DAYS",
    description: "Tặng ngay voucher 500.000₫ cho cấu hình PC từ 15 triệu.",
    label: "GIẢM 500K",
    theme: "campaign-purple",
    href: "/pc-builder",
    endsAt: "2026-12-31T23:59:59+07:00",
  },
  {
    id: "free-assembly",
    code: "",
    type: "service",
    value: 0,
    minimumOrderAmount: 20000000,
    maximumDiscountAmount: 0,
    title: "Ưu đãi lắp ráp tận tâm",
    eyebrow: "NOVA BUILD CARE",
    description: "Tặng công lắp ráp tiêu chuẩn cho đơn linh kiện từ 20 triệu.",
    label: "TẶNG LẮP RÁP",
    theme: "campaign-blue",
    href: "/pc-assembly",
    endsAt: "2026-12-31T23:59:59+07:00",
  },
];

export function calculateDiscount(promotion, subtotal) {
  if (
    !promotion ||
    subtotal < promotion.minimumOrderAmount ||
    (promotion.endsAt && Date.now() > new Date(promotion.endsAt).getTime())
  ) return 0;
  const discount = promotion.type === "percent"
    ? Math.floor(subtotal * promotion.value / 100)
    : promotion.value;
  return Math.min(discount, promotion.maximumDiscountAmount || discount, subtotal);
}
