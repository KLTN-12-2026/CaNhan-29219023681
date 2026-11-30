using System.Globalization;
using System.IO.Compression;
using System.Security;
using System.Text;

namespace NovaPc.Api.Services;

public static class PcBuildExportService
{
    /// <summary>
    /// Generates a valid OOXML .xlsx workbook with real Excel formulas (=F*G and =SUM)
    /// and currency formatting without external native dependencies.
    /// </summary>
    public static byte[] GenerateExcelXlsx(
        IReadOnlyList<BuildPartInput> parts,
        FourLayerCompatibilityReport report,
        string buildCode)
    {
        var created = DateTime.Now.ToString("dd/MM/yyyy HH:mm");
        var totalCost = parts.Sum(p => p.Price * Math.Max(1, p.Quantity));

        var sheetRows = new StringBuilder();
        sheetRows.Append(BuildStringRow(1, ["PCSTORE.VN — BANG BAO GIA CAU HINH PC (UC08)"], styleIdx: 1));
        sheetRows.Append(BuildStringRow(2, [$"Ma cau hinh: {buildCode}", "", $"Ngay tao: {created}", "", $"Trang thai 4-Layer: {report.OverallStatus}"]));
        sheetRows.Append(BuildStringRow(3, [$"Cong suat uoc tinh: {report.EstimatedWattage}W", "", $"Nguon PSU khuyen nghi: >= {report.RecommendedPsuWatt}W", "", $"Linh kien thieu: {(report.MissingRequiredSlots.Count == 0 ? "Khong" : string.Join(", ", report.MissingRequiredSlots))}"]));
        sheetRows.Append(BuildStringRow(5, ["STT", "Loai linh kien", "Ma SKU", "Ten san pham", "Bao hanh", "So luong", "Don gia (VND)", "Thanh tien (VND)"], styleIdx: 1));

        var startRow = 6;
        for (var i = 0; i < parts.Count; i++)
        {
            var p = parts[i];
            var rowNum = startRow + i;
            var qty = Math.Max(1, p.Quantity);
            var lineTotal = p.Price * qty;
            sheetRows.Append($"""
                <row r="{rowNum}">
                  <c r="A{rowNum}" t="n"><v>{i + 1}</v></c>
                  <c r="B{rowNum}" t="inlineStr"><is><t>{XmlEscape(p.Slot)}</t></is></c>
                  <c r="C{rowNum}" t="inlineStr"><is><t>{XmlEscape(p.Sku ?? p.Id ?? "-")}</t></is></c>
                  <c r="D{rowNum}" t="inlineStr"><is><t>{XmlEscape(p.Name)}</t></is></c>
                  <c r="E{rowNum}" t="inlineStr"><is><t>{XmlEscape(p.Warranty ?? "36 Thang")}</t></is></c>
                  <c r="F{rowNum}" t="n"><v>{qty}</v></c>
                  <c r="G{rowNum}" t="n" s="2"><v>{p.Price}</v></c>
                  <c r="H{rowNum}" t="n" s="2"><f>F{rowNum}*G{rowNum}</f><v>{lineTotal}</v></c>
                </row>
                """);
        }

        var lastItemRow = startRow + Math.Max(0, parts.Count - 1);
        var totalRow = lastItemRow + 1;
        var sumFormula = parts.Count > 0 ? $"SUM(H{startRow}:H{lastItemRow})" : "0";
        sheetRows.Append($"""
            <row r="{totalRow}">
              <c r="G{totalRow}" t="inlineStr" s="1"><is><t>TONG CONG (Da gom VAT)</t></is></c>
              <c r="H{totalRow}" t="n" s="3"><f>{sumFormula}</f><v>{totalCost}</v></c>
            </row>
            """);

        var sheetXml = $"""
            <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
            <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
              <cols>
                <col min="1" max="1" width="6" customWidth="1"/>
                <col min="2" max="2" width="16" customWidth="1"/>
                <col min="3" max="3" width="18" customWidth="1"/>
                <col min="4" max="4" width="46" customWidth="1"/>
                <col min="5" max="5" width="14" customWidth="1"/>
                <col min="6" max="6" width="11" customWidth="1"/>
                <col min="7" max="7" width="18" customWidth="1"/>
                <col min="8" max="8" width="20" customWidth="1"/>
              </cols>
              <sheetData>
                {sheetRows}
              </sheetData>
            </worksheet>
            """;

        using var ms = new MemoryStream();
        using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
        {
            WriteZipEntry(zip, "[Content_Types].xml", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
                  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
                  <Default Extension="xml" ContentType="application/xml"/>
                  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
                  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
                  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
                </Types>
                """);
            WriteZipEntry(zip, "_rels/.rels", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
                </Relationships>
                """);
            WriteZipEntry(zip, "xl/workbook.xml", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
                  <sheets>
                    <sheet name="Bao Gia PC" sheetId="1" r:id="rId1"/>
                  </sheets>
                </workbook>
                """);
            WriteZipEntry(zip, "xl/_rels/workbook.xml.rels", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
                  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
                </Relationships>
                """);
            WriteZipEntry(zip, "xl/styles.xml", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
                  <numFmts count="1">
                    <numFmt numFmtId="164" formatCode="#,##0&quot; d&quot;"/>
                  </numFmts>
                  <fonts count="2">
                    <font><sz val="11"/><name val="Calibri"/></font>
                    <font><b/><sz val="11"/><name val="Calibri"/></font>
                  </fonts>
                  <fills count="2">
                    <fill><patternFill patternType="none"/></fill>
                    <fill><patternFill patternType="solid"><fgColor rgb="FFF3F4F6"/></patternFill></fill>
                  </fills>
                  <borders count="1"><border/></borders>
                  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
                  <cellXfs count="4">
                    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
                    <xf numFmtId="0" fontId="1" fillId="1" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
                    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
                    <xf numFmtId="164" fontId="1" fillId="1" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"/>
                  </cellXfs>
                </styleSheet>
                """);
            WriteZipEntry(zip, "xl/worksheets/sheet1.xml", sheetXml);
        }

        return ms.ToArray();
    }

    /// <summary>
    /// Generates a clean, downloadable PDF 1.4 quotation sheet ready for printing/sharing.
    /// </summary>
    public static byte[] GeneratePdf(
        IReadOnlyList<BuildPartInput> parts,
        FourLayerCompatibilityReport report,
        string buildCode,
        string shareUrl)
    {
        var totalCost = parts.Sum(p => p.Price * Math.Max(1, p.Quantity));
        var lines = new List<(string Text, int Size, bool Bold)>
        {
            ("PCSTORE.VN - PHIEU BAO GIA CAU HINH PC (UC08)", 15, true),
            ($"Ma cau hinh: {buildCode}   |   Ngay lap: {DateTime.Now:dd/MM/yyyy HH:mm}", 10, false),
            ($"Trang thai 4-Layer Engine: {report.OverallStatus}   |   TDP: ~{report.EstimatedWattage}W   |   PSU khuyen nghi: >= {report.RecommendedPsuWatt}W", 10, false),
            ("------------------------------------------------------------------------------------------", 9, false),
            ("STT | Loai       | Ten linh kien                                    | SL | Thanh tien", 9, true),
            ("------------------------------------------------------------------------------------------", 9, false),
        };

        for (var i = 0; i < parts.Count; i++)
        {
            var p = parts[i];
            var qty = Math.Max(1, p.Quantity);
            var lineTotal = p.Price * qty;
            var slot = PadRightAscii(ToAscii(p.Slot), 10);
            var name = PadRightAscii(ToAscii(p.Name), 48);
            var priceStr = $"{lineTotal:N0} VND";
            lines.Add(($"{i + 1,2}. | {slot} | {name} | {qty,2} | {priceStr}", 9, false));
        }

        lines.Add(("------------------------------------------------------------------------------------------", 9, false));
        lines.Add(($"TONG CHI PHI DU TINH (Da gom VAT): {totalCost:N0} VND", 12, true));
        lines.Add(("", 9, false));
        lines.Add(("TOM TAT 4-LAYER COMPATIBILITY ENGINE:", 10, true));
        foreach (var layer in report.Layers)
        {
            var firstMsg = layer.Findings.FirstOrDefault()?.Message ?? "OK";
            lines.Add(($"- Layer {layer.Layer} [{layer.Status}]: {ToAscii(firstMsg)}", 9, false));
        }
        if (report.MissingRequiredSlots.Count > 0)
        {
            lines.Add(($"Linh kien bat buoc con thieu: {string.Join(", ", report.MissingRequiredSlots)}", 9, false));
        }
        lines.Add(("", 9, false));
        lines.Add(($"Link cau hinh / Chia se nhanh: {ToAscii(shareUrl)}", 9, false));

        var content = new StringBuilder();
        content.AppendLine("BT");
        var y = 790;
        foreach (var (text, size, bold) in lines)
        {
            if (y < 48) break;
            var font = bold ? "/F2" : "/F1";
            content.AppendLine($"{font} {size} Tf");
            content.AppendLine($"1 0 0 1 36 {y} Tm");
            content.AppendLine($"({PdfEscape(text)}) Tj");
            y -= size + 6;
        }
        content.AppendLine("ET");

        var streamBytes = Encoding.ASCII.GetBytes(content.ToString());
        var objects = new List<string>
        {
            "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
            "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
            "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj",
            "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier >> endobj",
            "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >> endobj",
            $"6 0 obj << /Length {streamBytes.Length} >> stream\n{content}endstream endobj",
        };

        using var ms = new MemoryStream();
        using var writer = new StreamWriter(ms, Encoding.ASCII, leaveOpen: true);
        writer.WriteLine("%PDF-1.4");
        writer.Flush();

        var offsets = new List<long> { 0 };
        foreach (var obj in objects)
        {
            offsets.Add(ms.Position);
            writer.WriteLine(obj);
            writer.Flush();
        }

        var xrefPos = ms.Position;
        writer.WriteLine($"xref\n0 {objects.Count + 1}");
        writer.WriteLine("0000000000 65535 f ");
        for (var i = 1; i < offsets.Count; i++)
        {
            writer.WriteLine($"{offsets[i]:D10} 00000 n ");
        }
        writer.WriteLine($"trailer << /Size {objects.Count + 1} /Root 1 0 R >>");
        writer.WriteLine($"startxref\n{xrefPos}");
        writer.WriteLine("%%EOF");
        writer.Flush();

        return ms.ToArray();
    }

    private static string BuildStringRow(int rowNum, string[] values, int styleIdx = 0)
    {
        var sb = new StringBuilder();
        sb.Append($"""<row r="{rowNum}">""");
        for (var i = 0; i < values.Length; i++)
        {
            if (string.IsNullOrEmpty(values[i])) continue;
            var col = (char)('A' + i);
            var styleAttr = styleIdx > 0 ? $""" s="{styleIdx}" """ : "";
            sb.Append($"""<c r="{col}{rowNum}" t="inlineStr"{styleAttr}><is><t>{XmlEscape(values[i])}</t></is></c>""");
        }
        sb.Append("</row>");
        return sb.ToString();
    }

    private static void WriteZipEntry(ZipArchive zip, string path, string content)
    {
        var entry = zip.CreateEntry(path, CompressionLevel.Optimal);
        using var stream = entry.Open();
        using var writer = new StreamWriter(stream, new UTF8Encoding(false));
        writer.Write(content);
    }

    private static string XmlEscape(string? value) =>
        SecurityElement.Escape(value ?? string.Empty) ?? string.Empty;

    private static string PdfEscape(string value) =>
        value.Replace("\\", "\\\\").Replace("(", "\\(").Replace(")", "\\)");

    private static string PadRightAscii(string value, int width) =>
        value.Length > width ? value[..(width - 1)] + "." : value.PadRight(width);

    private static string ToAscii(string input)
    {
        if (string.IsNullOrEmpty(input)) return "";
        var normalized = input
            .Replace('đ', 'd').Replace('Đ', 'D')
            .Replace('₫', 'd').Replace('—', '-').Replace('–', '-')
            .Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(normalized.Length);
        foreach (var ch in normalized)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) != UnicodeCategory.NonSpacingMark && ch >= 32 && ch <= 126)
            {
                sb.Append(ch);
            }
        }
        return sb.ToString();
    }
}
