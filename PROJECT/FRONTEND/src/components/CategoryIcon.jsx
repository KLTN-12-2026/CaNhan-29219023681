const shapes = {
  Laptop: <><rect x="4" y="4" width="16" height="12" rx="1.5"/><path d="m4 16-2 4h20l-2-4"/></>,
  "Mini PC": <><rect x="2" y="7" width="20" height="10" rx="3"/><path d="M5 13h4m8 0h1M5 17v1m14-1v1"/></>,
  "Chuột": <><rect x="5.5" y="2" width="13" height="20" rx="6.5"/><path d="M12 6v4"/></>,
  "Bàn phím": <><rect x="1.5" y="5.5" width="21" height="13" rx="2"/><path d="M5 10h1m3 0h1m3 0h1m3 0h1M5 14h1m3 0h7"/></>,
  "PC Gaming": <><rect x="5" y="2" width="14" height="20" rx="2"/><circle cx="12" cy="8" r="3"/><circle cx="12" cy="16" r="3"/></>,
  "PC Đồ họa - Workstation": <><rect x="2" y="5" width="13" height="11" rx="1.5"/><path d="M8.5 16v4m-4 0h8"/><rect x="17" y="3" width="5" height="17" rx="1"/><path d="M19.5 7v1"/></>,
  CPU: <><rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6" rx=".5"/><path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/></>,
  Mainboard: <><rect x="4" y="2" width="16" height="20" rx="1.5"/><rect x="7" y="6" width="6" height="6" rx=".5"/><path d="M16 5v8M7 16h10M7 19h7"/></>,
  RAM: <><rect x="2" y="6" width="20" height="11" rx="1"/><path d="M6 10v3m4-3v3m4-3v3m4-3v3M5 17v2m4-2v2m5-2v2m4-2v2"/></>,
  VGA: <><path d="M1.5 4H4v15m0-13h17v10H4m3 0v3h8v-3"/><circle cx="9" cy="11" r="2.5"/><circle cx="17" cy="11" r="2.5"/></>,
  SSD: <><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M7.5 6.5h.1m8.8 0h.1M8 16h8m-5 2.5h5"/></>,
  PSU: <><rect x="2" y="5" width="20" height="14" rx="1.5"/><circle cx="9" cy="12" r="4"/><path d="M16 9h3v4h-3zM16 16h3"/></>,
  Case: <><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M9 6h6m-6 3h6m-3 8v1"/></>,
  Cooling: <><circle cx="12" cy="12" r="2"/><path d="M10 11C4 9 7 2 13 3c2 1 2 4 0 7m1 1c5-4 10 2 6 7-2 1-5-1-7-4m-2 0c1 6-7 8-9 2 0-3 3-5 8-4"/></>,
  Monitor: <><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4m-5 0h10"/></>,
  "Gaming Gear": <><path d="M4 15v-4a8 8 0 0 1 16 0v6q0 4-6 4"/><rect x="3" y="12" width="4" height="6" rx="1.5"/><rect x="17" y="12" width="4" height="6" rx="1.5"/></>,
  builder: <path d="M14 6a5 5 0 0 0-6 6l-5 5a2.8 2.8 0 0 0 4 4l6-6a5 5 0 0 0 6-7l-3 3-3-3 3-3z"/>,
  gift: <><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13m7-9v9H5v-9m2.5-4a2.5 2.5 0 1 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/></>,
};

const componentTypes = {
  "Card màn hình": "VGA",
  "Nguồn": "PSU",
  "Tản nhiệt CPU": "Cooling",
  "Màn hình": "Monitor",
};

export function CategoryIcon({ name, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" focusable="false" style={{ verticalAlign: "middle", flexShrink: 0 }}>
      {shapes[componentTypes[name] ?? name]}
    </svg>
  );
}
