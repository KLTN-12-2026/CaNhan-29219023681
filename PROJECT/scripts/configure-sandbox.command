#!/usr/bin/env python3
"""Configure GHN Staging for NOVA PC on macOS."""
from getpass import getpass
import json
import os
from pathlib import Path
import subprocess

PROJECT = Path(__file__).resolve().parents[1] / "BACKEND" / "NovaPc.Api.csproj"
def main():
    os.umask(0o077)
    print("NOVA PC — cấu hình GHN Staging")
    values = {"Ghn:Production": "false"}
    for key, label in [("ShopId", "Shop ID"), ("Token", "Token API staging")]:
        value = getpass(label + " (nhập ẩn): ").strip()
        if not value or (key == "ShopId" and not (value.isascii() and value.isdigit() and 0 < int(value) <= 2147483647)):
            raise ValueError(label + " không hợp lệ.")
        values["Ghn:" + key] = value
    subprocess.run(["dotnet", "user-secrets", "set", "--project", str(PROJECT)],
                   input=json.dumps(values), text=True, check=True)
    print("Đã lưu cấu hình thử nghiệm. Tải lại trang checkout để kiểm tra.")

if __name__ == "__main__":
    try:
        main()
    except (ValueError, EOFError, KeyboardInterrupt) as e:
        raise SystemExit(str(e) or "Đã hủy.")
