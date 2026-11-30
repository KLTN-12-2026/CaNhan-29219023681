const priceFormatter = new Intl.NumberFormat("vi-VN");

export function formatPrice(price) {
  return priceFormatter.format(price) + "₫";
}

export function readStorage(key, fallback) {
  try {
    const stored = window.localStorage.getItem(key);
    return stored ? JSON.parse(stored) : fallback;
  } catch (error) {
    console.error(`Không thể đọc dữ liệu ${key} từ localStorage.`, error);
    return fallback;
  }
}

export function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error(`Không thể lưu dữ liệu ${key} vào localStorage.`, error);
    throw new Error("Không thể lưu dữ liệu trên trình duyệt. Hãy kiểm tra dung lượng hoặc quyền lưu trữ.");
  }
}
