# NOVA PC AI service

Small FastAPI service that recommends a five-part CPU/mainboard/RAM/GPU/SSD configuration under a budget, checks CPU/mainboard socket compatibility, and explains each component selection for the chosen use case.

```sh
cd AISERVICE
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8001
```

The recommendation catalog is demo data and the recommendation is a deterministic rules-based scorer, not a trained or generative model. Replace it with products loaded from the database and validate additional compatibility constraints before production use.
