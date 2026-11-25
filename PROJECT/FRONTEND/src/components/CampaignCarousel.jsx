import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

const campaigns = [
  {
    eyebrow: "NOVA PC · GAMING SEASON",
    title: <>NÂNG CẤP<br />CHIẾN GAME</>,
    description: <>Build PC đúng gu — hiệu năng vượt trội<br />Ưu đãi lên đến <strong>5.000.000₫</strong></>,
    image: "https://images.unsplash.com/photo-1587202372634-32705e3bf49c?auto=format&fit=crop&w=950&q=90",
    imageAlt: "Bộ PC gaming hiệu năng cao",
    price: "18.990K",
    href: "/promotions",
    action: "Khám phá ưu đãi",
    theme: "hero-theme-gaming",
  },
  {
    eyebrow: "NOVA PC BUILDER · BUILD WITH CONFIDENCE",
    title: <>LẮP RÁP<br />CHUẨN CHUYÊN GIA</>,
    description: <>Chọn linh kiện, để NOVA hoàn thiện<br />Miễn phí lắp ráp với đơn từ <strong>20 triệu</strong></>,
    image: "https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&w=950&q=90",
    imageAlt: "Máy tính để bàn được lắp ráp gọn gàng",
    price: "TỪ 0₫",
    href: "/pc-assembly",
    action: "Xem dịch vụ lắp ráp",
    theme: "hero-theme-assembly",
  },
  {
    eyebrow: "NOVA AI BUILDER · BUILD SMART",
    title: <>BUILD PC<br />THEO NGÂN SÁCH</>,
    description: <>Đúng nhu cầu, tương thích linh kiện<br />Nhận gợi ý trong vài bước đơn giản</>,
    image: "https://images.unsplash.com/photo-1587202372634-32705e3bf49c?auto=format&fit=crop&w=950&q=90",
    imageAlt: "Cấu hình PC do NOVA AI gợi ý",
    price: "AI READY",
    href: "/ai-builder",
    action: "Thử PC AI Builder",
    theme: "hero-theme-ai",
  },
];

function getTimeLeft(endDate) {
  const remaining = Math.max(0, new Date(endDate).getTime() - Date.now());
  const days = Math.floor(remaining / 86_400_000);
  const hours = Math.floor((remaining % 86_400_000) / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  return { days, hours, minutes };
}

export function CampaignCarousel() {
  const [active, setActive] = useState(0);
  const [timeLeft, setTimeLeft] = useState(() => getTimeLeft("2026-12-31T23:59:59+07:00"));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTimeLeft(getTimeLeft("2026-12-31T23:59:59+07:00"));
    }, 60_000);
    const carousel = window.setInterval(() => {
      setActive((current) => (current + 1) % campaigns.length);
    }, 7_000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(carousel);
    };
  }, []);

  const campaign = campaigns[active];

  function move(direction) {
    setActive((current) => (current + direction + campaigns.length) % campaigns.length);
  }

  return (
    <div className={`hero-banner ${campaign.theme}`}>
      <div className="hero-copy">
        <span className="eyebrow"><span className="eyebrow-dot" /> {campaign.eyebrow}</span>
        <h1>{campaign.title}</h1>
        <p>{campaign.description}</p>
        <Link className="primary-button" to={campaign.href}>{campaign.action} <span>→</span></Link>
        <div className="campaign-countdown">
          <span>KẾT THÚC SAU</span>
          <strong>{String(timeLeft.days).padStart(2, "0")}<small>NGÀY</small></strong>
          <b>:</b>
          <strong>{String(timeLeft.hours).padStart(2, "0")}<small>GIỜ</small></strong>
          <b>:</b>
          <strong>{String(timeLeft.minutes).padStart(2, "0")}<small>PHÚT</small></strong>
        </div>
      </div>
      <div className="hero-product-wrap">
        <div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" />
        <img src={campaign.image} alt={campaign.imageAlt} className="hero-product" />
        <div className="hero-price"><small>ƯU ĐÃI NOVA PC</small><strong>{campaign.price}</strong></div>
      </div>
      <button className="campaign-arrow campaign-prev" type="button" aria-label="Ưu đãi trước" onClick={() => move(-1)}>‹</button>
      <button className="campaign-arrow campaign-next" type="button" aria-label="Ưu đãi tiếp theo" onClick={() => move(1)}>›</button>
      <div className="campaign-pagination" aria-label={`Ưu đãi ${active + 1} trên ${campaigns.length}`}>
        {campaigns.map((item, index) => <button key={item.eyebrow} type="button" className={index === active ? "active" : ""} aria-label={`Mở ưu đãi ${index + 1}`} onClick={() => setActive(index)} />)}
      </div>
      <span className="hero-spark spark-one">✦</span><span className="hero-spark spark-two">✧</span>
    </div>
  );
}
