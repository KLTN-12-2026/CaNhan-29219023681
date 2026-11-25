import { Link } from "react-router-dom";

export function NotFoundPage() {
  return <div className="container page-wrap"><div className="empty-cart"><span>404</span><h1>Không tìm thấy trang</h1><p>Đường dẫn này không tồn tại hoặc đã được thay đổi.</p><Link to="/" className="button-primary">Về trang chủ</Link></div></div>;
}
