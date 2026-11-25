from itertools import product as combinations
from typing import Literal

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

app = FastAPI(title="NOVA PC AI Builder", version="1.0.0")

CATALOG = {
    "cpus": [
        {"id": "cpu-i5-14400f", "name": "Intel Core i5-14400F — 10 nhân 16 luồng", "price": 4_890_000, "socket": "LGA1700", "image": "https://images.unsplash.com/photo-1555617981-dac3880eac6e?auto=format&fit=crop&w=800&q=85"},
        {"id": "cpu-r5-7600", "name": "AMD Ryzen 5 7600 — 6 nhân 12 luồng", "price": 4_990_000, "socket": "AM5", "image": "https://images.unsplash.com/photo-1591799264318-7e6ef8ddb7ea?auto=format&fit=crop&w=800&q=85"},
    ],
    "mainboards": [
        {"id": "mb-b760m", "name": "MSI PRO B760M-A WIFI DDR5", "price": 3_890_000, "socket": "LGA1700", "image": "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=800&q=85"},
        {"id": "mb-b650m", "name": "Gigabyte B650M AORUS ELITE AX", "price": 4_690_000, "socket": "AM5", "image": "https://images.unsplash.com/photo-1591488320449-011701bb6704?auto=format&fit=crop&w=800&q=85"},
    ],
    "memory": {"id": "ram-kingston-32", "name": "Kingston Fury Beast 32GB DDR5 6000MHz", "price": 2_490_000, "image": "https://images.unsplash.com/photo-1562976540-1502c2145186?auto=format&fit=crop&w=800&q=85"},
    "graphics": [
        {"id": "gpu-rtx4060", "name": "ASUS Dual GeForce RTX 4060 OC Edition 8GB", "price": 8_290_000, "image": "https://images.unsplash.com/photo-1591488320449-011701bb6704?auto=format&fit=crop&w=800&q=85"},
        {"id": "gpu-rx7600", "name": "Sapphire PULSE Radeon RX 7600 8GB", "price": 7_290_000, "image": "https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&w=800&q=85"},
    ],
    "storage": {"id": "ssd-nvme-1tb", "name": "Samsung 990 EVO Plus 1TB NVMe PCIe 4.0", "price": 2_190_000, "image": "https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?auto=format&fit=crop&w=800&q=85"},
}


class BuildRequest(BaseModel):
    budget: int = Field(gt=0, le=1_000_000_000)
    purpose: Literal["gaming", "creator", "office"]


@app.get("/health")
def health():
    return {"success": True, "message": "AI service is healthy", "data": {"status": "healthy"}}


@app.post("/recommendations")
def recommend(request: BuildRequest):
    candidates = []
    for cpu, board, gpu in combinations(
        CATALOG["cpus"], CATALOG["mainboards"], CATALOG["graphics"]
    ):
        if cpu["socket"] != board["socket"]:
            continue
        parts = [
            {"type": "CPU", **cpu},
            {"type": "Mainboard", **board},
            {"type": "RAM", **CATALOG["memory"]},
            {"type": "VGA", **gpu},
            {"type": "SSD", **CATALOG["storage"]},
        ]
        total = sum(part["price"] for part in parts)
        if total > request.budget:
            continue

        reasons = {
            "gaming": {
                "CPU": "Cân bằng hiệu năng xử lý và ngân sách để phối hợp tốt với card đồ họa.",
                "Mainboard": "Dùng đúng socket CPU và nền tảng tương ứng, tránh lỗi lắp ráp cơ bản.",
                "RAM": "32GB DDR5 tạo dư địa cho game hiện đại và đa nhiệm.",
                "VGA": "Ưu tiên ngân sách cho GPU vì đây là linh kiện ảnh hưởng lớn đến FPS.",
                "SSD": "SSD NVMe 1TB giúp tải hệ điều hành, ứng dụng và game nhanh.",
            },
            "creator": {
                "CPU": "Ưu tiên khả năng xử lý đa nhiệm và công việc sáng tạo trong ngân sách.",
                "Mainboard": "Dùng đúng socket CPU và nền tảng tương ứng, tránh lỗi lắp ráp cơ bản.",
                "RAM": "32GB DDR5 phù hợp với nhiều tác vụ sáng tạo và làm việc đồng thời.",
                "VGA": "GPU hỗ trợ tăng tốc đồ họa và một số quy trình dựng hình.",
                "SSD": "SSD NVMe 1TB cung cấp dung lượng và tốc độ truy xuất cho dự án.",
            },
            "office": {
                "CPU": "Ưu tiên mức giá hợp lý để dành ngân sách cho cấu hình cân bằng.",
                "Mainboard": "Dùng đúng socket CPU và nền tảng tương ứng, tránh lỗi lắp ráp cơ bản.",
                "RAM": "32GB DDR5 hỗ trợ đa nhiệm và duy trì khả năng nâng cấp.",
                "VGA": "Chọn card đồ họa trong mức giá phù hợp để cấu hình không vượt ngân sách.",
                "SSD": "SSD NVMe 1TB giúp máy khởi động nhanh và lưu trữ tài liệu.",
            },
        }
        parts = [
            {**part, "selectionReason": reasons[request.purpose][part["type"]]}
            for part in parts
        ]

        if request.purpose == "gaming":
            score = gpu["price"] * 1.4 + cpu["price"]
        elif request.purpose == "creator":
            score = cpu["price"] * 1.5 + gpu["price"]
        else:
            score = -total
        candidates.append((score, total, parts))

    if not candidates:
        return JSONResponse(
            status_code=422,
            content={
                "success": False,
                "message": "Ngân sách chưa đủ cho cấu hình 5 linh kiện tương thích trong danh mục hiện tại.",
                "data": {"minimumBudget": 20_750_000},
            },
        )

    _, total, parts = max(candidates, key=lambda item: (item[0], item[1]))
    return {
        "success": True,
        "message": "Đã tạo cấu hình gợi ý.",
        "data": {
            "purpose": request.purpose,
            "budget": request.budget,
            "total": total,
            "remainingBudget": request.budget - total,
            "compatibilityChecked": True,
            "items": parts,
        },
    }
