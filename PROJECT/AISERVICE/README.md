# NOVA PC AI service

This folder owns the shared AI features. The integrated store/admin AI UI is under `web/`, and the AI modules compiled into the ASP.NET API are under `dotnet/`. The standalone FastAPI demo under `app/` recommends a five-part CPU/mainboard/RAM/GPU/SSD configuration under a budget, checks CPU/mainboard socket compatibility, and explains each component selection for the chosen use case.

```sh
cd AISERVICE
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8001
```

The FastAPI recommendation catalog is demo data stored in `DATABASE/demo/recommendations.json`; its recommendation is a deterministic rules-based scorer, not a trained or generative model. Replace it with products loaded from the database and validate additional compatibility constraints before production use.

### Chatbot trên website

Trên máy Mac phát triển, cài `llama.cpp` rồi chạy `./AISERVICE/start-local-chat.sh` cùng với backend. Lần đầu script tải Qwen3-1.7B Q4_K_M (khoảng 1,1 GB) vào `AISERVICE/.models`. Máy chủ chỉ lắng nghe trên localhost. Backend ở chế độ Development mặc định kết nối cổng 8186. Khi triển khai nơi khác, đặt `LocalChat__Endpoint` thành địa chỉ API chat completions nội bộ và chạy dịch vụ mô hình ở đó.

Chat dùng danh mục cho giá và thông số, bộ chọn cấu hình cho ngân sách và tương thích, Gemini khi đã cấu hình và mô hình cục bộ cho câu hỏi mở khi Gemini không trả lời.
