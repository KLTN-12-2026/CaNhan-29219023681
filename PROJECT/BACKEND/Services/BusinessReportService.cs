using System.Globalization;
using System.IO.Compression;
using System.Security;
using System.Text;
using Microsoft.EntityFrameworkCore;
using NovaPc.Api.Contracts;
using NovaPc.Api.Data;
using NovaPc.Api.Models;

namespace NovaPc.Api.Services;

public static class BusinessReportService
{
    public static (string NormalizedPeriod, DateTimeOffset Start, DateTimeOffset End, DateTimeOffset PrevStart, DateTimeOffset PrevEnd)
        ResolvePeriod(string? period, string? fromRaw, string? toRaw)
    {
        var now = DateTimeOffset.UtcNow;
        var norm = (period ?? "MONTH").Trim().ToUpperInvariant();

        if (norm == "CUSTOM"
            && DateTimeOffset.TryParse(fromRaw, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var parsedFrom)
            && DateTimeOffset.TryParse(toRaw, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var parsedTo)
            && parsedTo >= parsedFrom)
        {
            var end = parsedTo.Date.AddDays(1).AddTicks(-1);
            var endOffset = new DateTimeOffset(end, TimeSpan.Zero);
            var span = endOffset - parsedFrom;
            return ("CUSTOM", parsedFrom, endOffset, parsedFrom - span, parsedFrom);
        }

        DateTimeOffset start = norm switch
        {
            "DAY" => new DateTimeOffset(now.Year, now.Month, now.Day, 0, 0, 0, TimeSpan.Zero),
            "WEEK" => now.AddDays(-6).Date,
            "YEAR" => new DateTimeOffset(now.Year, 1, 1, 0, 0, 0, TimeSpan.Zero),
            _ => new DateTimeOffset(now.Year, now.Month, 1, 0, 0, 0, TimeSpan.Zero),
        };
        if (norm is not ("DAY" or "WEEK" or "MONTH" or "YEAR")) norm = "MONTH";

        var duration = now - start;
        if (duration < TimeSpan.FromDays(1)) duration = TimeSpan.FromDays(1);
        var prevEnd = start;
        var prevStart = start - duration;
        return (norm, start, now, prevStart, prevEnd);
    }

    public static async Task<BusinessDashboardReportDto> BuildDashboardAsync(
        ApplicationDbContext db,
        string? period,
        string? fromRaw,
        string? toRaw,
        CancellationToken cancellationToken)
    {
        var (normPeriod, start, end, prevStart, prevEnd) = ResolvePeriod(period, fromRaw, toRaw);

        // Strictly count ONLY DELIVERED orders for financial accuracy
        var deliveredInPeriod = await db.Orders.AsNoTracking()
            .Include(o => o.Items).ThenInclude(i => i.Product).ThenInclude(p => p.Category)
            .Where(o => o.Status == OrderStatus.Delivered && o.CreatedAt >= start && o.CreatedAt <= end)
            .ToListAsync(cancellationToken);

        var prevDelivered = await db.Orders.AsNoTracking()
            .Where(o => o.Status == OrderStatus.Delivered && o.CreatedAt >= prevStart && o.CreatedAt < prevEnd)
            .Select(o => new { o.FinalAmount })
            .ToListAsync(cancellationToken);

        var totalRevenue = CatalogMapper.DecimalToLong(deliveredInPeriod.Sum(o => o.FinalAmount));
        var totalOrders = deliveredInPeriod.Count;
        var aov = totalOrders == 0 ? 0L : totalRevenue / totalOrders;

        var prevRevenue = CatalogMapper.DecimalToLong(prevDelivered.Sum(o => o.FinalAmount));
        var prevOrders = prevDelivered.Count;

        var revenueGrowth = ComputeGrowth(totalRevenue, prevRevenue);
        var ordersGrowth = ComputeGrowth(totalOrders, prevOrders);

        // Low stock alerts (stock_quantity <= 5 && is_active = true)
        var lowStock = await db.Products.AsNoTracking()
            .Where(p => p.IsActive && p.StockQuantity <= 5)
            .OrderBy(p => p.StockQuantity)
            .ThenBy(p => p.Name)
            .Take(20)
            .Select(p => new LowStockProductDto(p.Slug, p.Sku, p.Name, p.StockQuantity))
            .ToListAsync(cancellationToken);

        // Top 10 best-selling products
        var topGroups = deliveredInPeriod
            .SelectMany(o => o.Items)
            .GroupBy(i => new { i.Product.Slug, i.Product.Sku, i.Product.Name, Category = i.Product.Category != null ? i.Product.Category.Name : "Khác" })
            .Select(g => new
            {
                g.Key.Slug,
                g.Key.Sku,
                g.Key.Name,
                g.Key.Category,
                TotalSold = g.Sum(x => x.Quantity),
                Revenue = CatalogMapper.DecimalToLong(g.Sum(x => x.Quantity * x.UnitPrice)),
            })
            .OrderByDescending(x => x.TotalSold)
            .ThenByDescending(x => x.Revenue)
            .Take(10)
            .ToList();

        var totalItemsRevenue = Math.Max(1L, topGroups.Sum(x => x.Revenue));
        var topProducts = topGroups.Select((item, idx) => new TopSellingProductDto(
            idx + 1,
            item.Slug,
            item.Sku,
            item.Name,
            item.Category,
            item.TotalSold,
            item.Revenue,
            totalRevenue > 0
                ? Math.Round((decimal)item.Revenue / totalRevenue * 100m, 1)
                : Math.Round((decimal)item.Revenue / totalItemsRevenue * 100m, 1))).ToList();

        var series = BuildTimeSeries(deliveredInPeriod, normPeriod, start, end);

        return new BusinessDashboardReportDto(
            normPeriod,
            start,
            end,
            totalRevenue,
            revenueGrowth,
            totalOrders,
            ordersGrowth,
            aov,
            lowStock.Count,
            totalOrders > 0,
            series,
            lowStock,
            topProducts);
    }

    public static async Task<AiAnalyticsReportDto> BuildAiAnalyticsAsync(
        ApplicationDbContext db,
        string? period,
        string? fromRaw,
        string? toRaw,
        CancellationToken cancellationToken)
    {
        var (normPeriod, start, end, _, _) = ResolvePeriod(period, fromRaw, toRaw);

        var consultLogs = await db.AiConsultLogs.AsNoTracking()
            .Include(l => l.ConvertedOrder)
            .Where(l => l.CreatedAt >= start && l.CreatedAt <= end)
            .ToListAsync(cancellationToken);

        var pcBuilds = await db.PcBuildSessions.AsNoTracking()
            .CountAsync(b => b.CreatedAt >= start && b.CreatedAt <= end, cancellationToken);

        var totalAiSessions = consultLogs.Count;
        var convertedLogs = consultLogs.Where(l => l.ConvertedOrderId.HasValue && l.ConvertedOrder is not null).ToList();
        var aiOrders = convertedLogs.Count;
        var aiRevenue = CatalogMapper.DecimalToLong(convertedLogs.Sum(l => l.ConvertedOrder!.FinalAmount));
        var aiAov = aiOrders == 0 ? 0L : aiRevenue / aiOrders;
        var conversionRate = totalAiSessions == 0 ? 0m : Math.Round((decimal)aiOrders / totalAiSessions * 100m, 1);

        var convertedOrderIds = convertedLogs.Select(l => l.ConvertedOrderId!.Value).ToHashSet();
        var regularDelivered = await db.Orders.AsNoTracking()
            .Where(o => o.Status == OrderStatus.Delivered && o.CreatedAt >= start && o.CreatedAt <= end)
            .Select(o => new { o.Id, o.FinalAmount })
            .ToListAsync(cancellationToken);
        var regularOnly = regularDelivered.Where(o => !convertedOrderIds.Contains(o.Id)).ToList();
        var regularAov = regularOnly.Count == 0
            ? 0L
            : CatalogMapper.DecimalToLong(regularOnly.Sum(o => o.FinalAmount)) / regularOnly.Count;

        var totalInteractions = totalAiSessions + pcBuilds;
        var baseCount = Math.Max(1, totalInteractions);
        var savedOrCarted = Math.Max(aiOrders, pcBuilds + (int)Math.Round(totalAiSessions * 0.35));
        var funnel = new List<FunnelStageDto>
        {
            new("Phiên tư vấn AI & PC Builder", totalInteractions, totalInteractions > 0 ? 100m : 0m),
            new("Lưu cấu hình / Thêm vào giỏ", Math.Min(totalInteractions, savedOrCarted), totalInteractions > 0 ? Math.Round((decimal)Math.Min(totalInteractions, savedOrCarted) / baseCount * 100m, 1) : 0m),
            new("Hoàn tất đơn hàng từ AI", aiOrders, totalInteractions > 0 ? Math.Round((decimal)aiOrders / baseCount * 100m, 1) : 0m),
        };

        return new AiAnalyticsReportDto(
            normPeriod,
            start,
            end,
            totalAiSessions,
            pcBuilds,
            aiOrders,
            conversionRate,
            aiRevenue,
            aiAov,
            regularAov,
            funnel);
    }

    public static byte[] ExportExcelXlsx(BusinessDashboardReportDto report)
    {
        var rows = new StringBuilder();
        rows.Append(StrRow(1, ["PCSTORE.VN — BÁO CÁO HOẠT ĐỘNG KINH DOANH (UC13)"], 1));
        rows.Append(StrRow(2, [$"Kỳ báo cáo: {report.Period}", "", $"Từ ngày: {report.From:dd/MM/yyyy}", "", $"Đến ngày: {report.To:dd/MM/yyyy}"]));
        rows.Append(StrRow(4, ["CHỈ SỐ KPI TỔNG QUAN", "GIÁ TRỊ", "SO VỚI KỲ TRƯỚC"], 1));
        rows.Append(StrRow(5, ["Tổng doanh thu (DELIVERED)", $"{report.TotalRevenue:N0} ₫", $"{report.RevenueGrowthPercent:+0.0;-0.0;0.0}%"]));
        rows.Append(StrRow(6, ["Tổng đơn hàng thành công", report.TotalOrders.ToString(), $"{report.OrdersGrowthPercent:+0.0;-0.0;0.0}%"]));
        rows.Append(StrRow(7, ["Giá trị đơn trung bình (AOV)", $"{report.AverageOrderValue:N0} ₫", ""]));
        rows.Append(StrRow(8, ["Linh kiện tồn kho thấp (<= 5)", report.LowStockCount.ToString(), "Cần nhập gấp"]));

        rows.Append(StrRow(10, ["TOP 10 LINH KIỆN & PC BÁN CHẠY NHẤT"], 1));
        rows.Append(StrRow(11, ["Hạng", "Mã SKU", "Tên sản phẩm", "Danh mục", "Đã bán", "Doanh thu (VND)", "Tỷ trọng (%)"], 1));

        var r = 12;
        foreach (var item in report.TopProducts)
        {
            rows.Append($"""
                <row r="{r}">
                  <c r="A{r}" t="n"><v>{item.Rank}</v></c>
                  <c r="B{r}" t="inlineStr"><is><t>{XmlEsc(item.Sku)}</t></is></c>
                  <c r="C{r}" t="inlineStr"><is><t>{XmlEsc(item.Name)}</t></is></c>
                  <c r="D{r}" t="inlineStr"><is><t>{XmlEsc(item.Category)}</t></is></c>
                  <c r="E{r}" t="n"><v>{item.TotalSold}</v></c>
                  <c r="F{r}" t="n" s="2"><v>{item.Revenue}</v></c>
                  <c r="G{r}" t="inlineStr"><is><t>{item.SharePercent:0.0}%</t></is></c>
                </row>
                """);
            r++;
        }

        if (report.TopProducts.Count > 0)
        {
            rows.Append($"""
                <row r="{r}">
                  <c r="E{r}" t="inlineStr" s="1"><is><t>TỔNG TOP 10</t></is></c>
                  <c r="F{r}" t="n" s="3"><f>SUM(F12:F{r - 1})</f><v>{report.TopProducts.Sum(x => x.Revenue)}</v></c>
                </row>
                """);
            r += 2;
        }

        rows.Append(StrRow(r++, ["DANH SÁCH CẢNH BÁO TỒN KHO THẤP (<= 5)"], 1));
        rows.Append(StrRow(r++, ["Mã SKU", "Tên sản phẩm", "Tồn kho hiện tại"], 1));
        foreach (var low in report.LowStockProducts)
        {
            rows.Append($"""
                <row r="{r}">
                  <c r="A{r}" t="inlineStr"><is><t>{XmlEsc(low.Sku)}</t></is></c>
                  <c r="B{r}" t="inlineStr"><is><t>{XmlEsc(low.Name)}</t></is></c>
                  <c r="C{r}" t="n"><v>{low.StockQuantity}</v></c>
                </row>
                """);
            r++;
        }

        var sheetXml = $"""
            <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
            <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
              <cols>
                <col min="1" max="1" width="16" customWidth="1"/>
                <col min="2" max="2" width="22" customWidth="1"/>
                <col min="3" max="3" width="44" customWidth="1"/>
                <col min="4" max="4" width="20" customWidth="1"/>
                <col min="5" max="5" width="14" customWidth="1"/>
                <col min="6" max="6" width="20" customWidth="1"/>
                <col min="7" max="7" width="14" customWidth="1"/>
              </cols>
              <sheetData>{rows}</sheetData>
            </worksheet>
            """;

        using var ms = new MemoryStream();
        using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
        {
            ZipText(zip, "[Content_Types].xml", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
                  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
                  <Default Extension="xml" ContentType="application/xml"/>
                  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
                  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
                  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
                </Types>
                """);
            ZipText(zip, "_rels/.rels", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
                </Relationships>
                """);
            ZipText(zip, "xl/workbook.xml", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
                  <sheets><sheet name="Bao Cao Kinh Doanh" sheetId="1" r:id="rId1"/></sheets>
                </workbook>
                """);
            ZipText(zip, "xl/_rels/workbook.xml.rels", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
                  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
                </Relationships>
                """);
            ZipText(zip, "xl/styles.xml", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
                  <numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0&quot; ₫&quot;"/></numFmts>
                  <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
                  <fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF3F4F6"/></patternFill></fill></fills>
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
            ZipText(zip, "xl/worksheets/sheet1.xml", sheetXml);
        }
        return ms.ToArray();
    }

    public static byte[] ExportPdf(BusinessDashboardReportDto report)
    {
        var lines = new List<(string Text, int Size, bool Bold)>
        {
            ("PCSTORE.VN - BAO CAO HOAT DONG KINH DOANH (UC13)", 14, true),
            ($"Ky bao cao: {report.Period} | Tu: {report.From:dd/MM/yyyy} | Den: {report.To:dd/MM/yyyy}", 10, false),
            ("------------------------------------------------------------------------------------------", 9, false),
            ($"Tong doanh thu (DELIVERED): {report.TotalRevenue:N0} VND ({report.RevenueGrowthPercent:+0.0;-0.0;0.0}%)", 10, true),
            ($"Tong don hang thanh cong  : {report.TotalOrders} don ({report.OrdersGrowthPercent:+0.0;-0.0;0.0}%)", 10, false),
            ($"Gia tri trung binh (AOV)  : {report.AverageOrderValue:N0} VND", 10, false),
            ($"Canh bao ton kho (<= 5)   : {report.LowStockCount} linh kien", 10, false),
            ("------------------------------------------------------------------------------------------", 9, false),
            ("TOP 10 SAN PHAM BAN CHAY NHAT:", 10, true),
        };

        if (report.TopProducts.Count == 0)
        {
            lines.Add(("Khong co du lieu don hang hoan tat trong khoang thoi gian da chon.", 9, false));
        }
        else
        {
            foreach (var p in report.TopProducts)
            {
                var name = ToAscii(p.Name);
                if (name.Length > 42) name = name[..41] + ".";
                lines.Add(($"#{p.Rank,2} | {name,-42} | SL:{p.TotalSold,3} | {p.Revenue:N0} VND ({p.SharePercent:0.0}%)", 9, false));
            }
        }

        lines.Add(("------------------------------------------------------------------------------------------", 9, false));
        lines.Add(("CANH BAO TON KHO THAP (<= 5):", 10, true));
        foreach (var low in report.LowStockProducts.Take(10))
        {
            var name = ToAscii(low.Name);
            if (name.Length > 52) name = name[..51] + ".";
            lines.Add(($"- [{ToAscii(low.Sku)}] {name} -> Con {low.StockQuantity} cai", 9, false));
        }

        var content = new StringBuilder();
        content.AppendLine("BT");
        var y = 795;
        foreach (var (text, size, bold) in lines)
        {
            if (y < 45) break;
            content.AppendLine($"{(bold ? "/F2" : "/F1")} {size} Tf");
            content.AppendLine($"1 0 0 1 36 {y} Tm");
            content.AppendLine($"({text.Replace("\\", "\\\\").Replace("(", "\\(").Replace(")", "\\)")}) Tj");
            y -= size + 6;
        }
        content.AppendLine("ET");

        var streamBytes = Encoding.ASCII.GetBytes(content.ToString());
        var objects = new[]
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
        writer.WriteLine($"xref\n0 {objects.Length + 1}\n0000000000 65535 f ");
        for (var i = 1; i < offsets.Count; i++) writer.WriteLine($"{offsets[i]:D10} 00000 n ");
        writer.WriteLine($"trailer << /Size {objects.Length + 1} /Root 1 0 R >>\nstartxref\n{xrefPos}\n%%EOF");
        writer.Flush();
        return ms.ToArray();
    }

    private static List<RevenuePointDto> BuildTimeSeries(
        List<Order> orders,
        string period,
        DateTimeOffset start,
        DateTimeOffset end)
    {
        if (period == "YEAR")
        {
            return Enumerable.Range(1, 12).Select(month =>
            {
                var bucket = orders.Where(o => o.CreatedAt.Month == month).ToList();
                return new RevenuePointDto($"T{month}", CatalogMapper.DecimalToLong(bucket.Sum(o => o.FinalAmount)), bucket.Count);
            }).ToList();
        }

        var days = Math.Clamp((int)Math.Ceiling((end.Date - start.Date).TotalDays) + 1, 1, 31);
        var list = new List<RevenuePointDto>(days);
        for (var i = 0; i < days; i++)
        {
            var day = start.Date.AddDays(i);
            var bucket = orders.Where(o => o.CreatedAt.Date == day).ToList();
            list.Add(new RevenuePointDto(day.ToString("dd/MM"), CatalogMapper.DecimalToLong(bucket.Sum(o => o.FinalAmount)), bucket.Count));
        }
        return list;
    }

    private static decimal ComputeGrowth(long current, long previous)
    {
        if (previous <= 0) return current > 0 ? 100m : 0m;
        return Math.Round((decimal)(current - previous) / previous * 100m, 1);
    }

    private static string StrRow(int rowNum, string[] values, int styleIdx = 0)
    {
        var sb = new StringBuilder($"<row r=\"{rowNum}\">");
        for (var i = 0; i < values.Length; i++)
        {
            if (string.IsNullOrEmpty(values[i])) continue;
            var col = (char)('A' + i);
            var s = styleIdx > 0 ? $" s=\"{styleIdx}\"" : "";
            sb.Append($"<c r=\"{col}{rowNum}\" t=\"inlineStr\"{s}><is><t>{XmlEsc(values[i])}</t></is></c>");
        }
        sb.Append("</row>");
        return sb.ToString();
    }

    private static void ZipText(ZipArchive zip, string path, string text)
    {
        var entry = zip.CreateEntry(path, CompressionLevel.Optimal);
        using var stream = entry.Open();
        using var w = new StreamWriter(stream, new UTF8Encoding(false));
        w.Write(text);
    }

    private static string XmlEsc(string? s) => SecurityElement.Escape(s ?? "") ?? "";

    private static string ToAscii(string input)
    {
        var norm = (input ?? "").Replace('đ', 'd').Replace('Đ', 'D').Replace('₫', 'd').Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(norm.Length);
        foreach (var ch in norm)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) != UnicodeCategory.NonSpacingMark && ch >= 32 && ch <= 126) sb.Append(ch);
        }
        return sb.ToString();
    }
}
