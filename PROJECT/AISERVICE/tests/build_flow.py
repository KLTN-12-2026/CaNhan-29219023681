"""Run against a local API with the NOVA sample catalog: python3 AISERVICE/tests/build_flow.py 5213."""
import json
import sys
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

BASE = f"http://127.0.0.1:{int(sys.argv.pop(1)) if len(sys.argv) == 2 else 5050}/api"

def post(path, payload, expected=200):
    request = Request(BASE + path, json.dumps(payload).encode(), {"Content-Type": "application/json"})
    try:
        response = urlopen(request, timeout=40)
    except HTTPError as error:
        response = error
    with response:
        body = json.load(response)
        if response.status != expected:
            raise AssertionError((response.status, body.get("message")))
        return body.get("data") or body

class BuildFlow(unittest.TestCase):
    def test_conversation(self):
        first = "PC gaming 30 triệu, RAM 32GB, SSD 1TB"
        for question, history, vendor in [
            ("bắt buộc CPU Intel", [first], "intel"),
            ("đổi sang Ryzen", [first, "bắt buộc CPU Intel"], "ryzen"),
        ]:
            reply = post("/v1/ai/consult", {"promptText":question, "recentMessages":history})
            parts = {p["type"]: p["name"].lower() for p in reply["recommendedProducts"]}
            self.assertIn(vendor, parts["CPU"])
            self.assertIn("32gb", parts["RAM"])
            self.assertRegex(parts["SSD"], r"[12]tb")
            self.assertLessEqual(reply["totalPrice"], 30_000_000)

    def test_replace_preserves_conditions(self):
        query = dict(purpose="gaming", budget=30_000_000, requirements="bắt buộc CPU Intel, ưu tiên NVIDIA, RAM 32GB")
        build = post("/ai/build", query)
        self.assertIn("CPU Intel", build["required"])
        self.assertIn("VGA NVIDIA", build["preferred"])
        lower = post("/ai/build", {**query, "economy":True})
        self.assertLessEqual(lower["total"], build["total"])
        self.assertIn("intel", next(p["name"].lower() for p in lower["items"] if p["type"] == "CPU"))
        capped = post("/ai/build", {**query, "requirements":"CPU Intel, tối đa 25 triệu"})
        self.assertLessEqual(capped["total"], 25_000_000)
        self.assertEqual(capped["budget"], 25_000_000)
        parts = {p["type"]:p["id"] for p in build["items"]}
        slot, options = next((s, ids) for s, ids in build["alternatives"].items() if ids)
        changed = {**parts, slot:options[0]}
        other = post("/ai/build", {**query, "locked":changed})
        self.assertEqual(changed, {p["type"]:p["id"] for p in other["items"]})
        self.assertLessEqual(other["total"], query["budget"])
        post("/ai/build", {**query, "locked":{"CPU":"absent-from-catalog"}}, 422)
        post("/ai/build", {**query, "requirements":"VRAM tối thiểu 96GB"}, 422)

if __name__ == "__main__":
    unittest.main()
