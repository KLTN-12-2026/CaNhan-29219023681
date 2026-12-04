"""Extract the Catalog worksheet, including inline and shared strings."""
import json
import posixpath
import re
import sys
import xml.etree.ElementTree as ET
from zipfile import ZipFile

ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
with ZipFile(sys.argv[1]) as book:
    workbook = ET.fromstring(book.read("xl/workbook.xml"))
    sheet = workbook.find(".//s:sheet[@name='Catalog']", ns)
    relations = ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))
    target = next(r.get("Target") for r in relations if r.get("Id") == sheet.get(f"{{{rel}}}id"))
    path = target.lstrip("/") if target.startswith("/") else posixpath.normpath("xl/" + target)
    strings = []
    if "xl/sharedStrings.xml" in book.namelist():
        strings = ["".join(t.text or "" for t in item.findall(".//s:t", ns))
                   for item in ET.fromstring(book.read("xl/sharedStrings.xml"))]
    rows = []
    for row in ET.fromstring(book.read(path)).findall("s:sheetData/s:row", ns):
        cells = {}
        for cell in row.findall("s:c", ns):
            value = cell.findtext("s:v", "", ns)
            if cell.get("t") == "s":
                value = strings[int(value)]
            elif cell.get("t") == "inlineStr":
                value = "".join(t.text or "" for t in cell.findall(".//s:t", ns))
            cells[re.match(r"[A-Z]+", cell.get("r")).group()] = value
        if any(cells.values()):
            rows.append(cells)
    required = {"caseId", "category", "maxPrice", "expected"}
    if not rows or not required.issubset(rows[0].values()) or len(rows) < 2:
        raise ValueError("Sheet Catalog thiếu dữ liệu hoặc sai tiêu đề")
    data = [{title: row.get(col, "") for col, title in rows[0].items() if title in required}
            for row in rows[1:]]
    json.dump(data, sys.stdout, ensure_ascii=False, indent=2)
