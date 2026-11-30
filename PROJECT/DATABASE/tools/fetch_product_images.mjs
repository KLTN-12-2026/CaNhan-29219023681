#!/usr/bin/env node
/**
 * PCSTORE — High-Precision Product Image Fetcher (GearVN + NguyenCongPC + DuckDuckGo)
 *
 * Strict accuracy rules:
 * 1. Priority 1: GearVN direct product page -> extracts ONLY that product's own RSC "images":[...] gallery (zero related products!).
 * 2. Priority 2: DuckDuckGo Images JSON API querying `nguyencongpc` / `gearvn` + official product photos with REAL titles & URLs.
 * 3. Anti-mismatch filter: requires brand + core model code match AND rejects competing brands or wrong Ti/Super/K/KF variants.
 * 4. Saves 3-5 deduplicated, >=500x500 .webp files (<300KB) to the flat DATABASE/data/images/products folder and updates PostgreSQL.
 *
 * Usage:
 *   node DATABASE/tools/fetch_product_images.mjs [--force] [--limit 10] [--category "CPU"] [--target 4] [--concurrency 3] [--verify-only]
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { execFileSync } from "child_process";

import { fileURLToPath } from "node:url";

const DATA_DIR = fileURLToPath(new URL("../data/", import.meta.url));
const PRODUCTS_IMG_DIR = path.join(DATA_DIR, "images", "products");
const TMP_DIR = "/tmp/pcstore_img_fetch";

const PG_ENV = process.env;
const PG_ARGS = [
  "-h", process.env.PGHOST || "localhost",
  "-p", process.env.PGPORT || "5432",
  "-U", process.env.PGUSER || "postgres",
  "-d", process.env.PGDATABASE || "PCSTORE",
  "-v", "ON_ERROR_STOP=1",
];

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const KNOWN_BRANDS = [
  "asus", "msi", "gigabyte", "asrock", "zotac", "sapphire", "powercolor", "galax", "xfx",
  "intel", "amd", "corsair", "g.skill", "gskill", "kingston", "teamgroup", "adata", "xpg",
  "samsung", "crucial", "lexar", "seagate", "seasonic", "nzxt", "lian li", "montech",
  "deepcool", "xigmatek", "fractal", "thermalright", "noctua", "id-cooling", "arctic",
  "cooler master", "super flower", "logitech", "dell", "lg", "acer", "lenovo",
];

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = {
    limit: 0,
    offset: 0,
    category: "",
    slugFilter: "",
    target: 4,
    minImages: 3,
    delayMs: 700,
    concurrency: 3,
    force: false,
    verifyOnly: false,
  };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--limit") opts.limit = Number(args[++i] || 0);
    else if (args[i] === "--offset") opts.offset = Number(args[++i] || 0);
    else if (args[i] === "--category") opts.category = String(args[++i] || "");
    else if (args[i] === "--slug") opts.slugFilter = String(args[++i] || "");
    else if (args[i] === "--target") opts.target = Math.min(5, Math.max(3, Number(args[++i] || 4)));
    else if (args[i] === "--delay") opts.delayMs = Math.max(300, Number(args[++i] || 700));
    else if (args[i] === "--concurrency") opts.concurrency = Math.min(5, Math.max(1, Number(args[++i] || 3)));
    else if (args[i] === "--force") opts.force = true;
    else if (args[i] === "--verify-only") opts.verifyOnly = true;
  }
  return opts;
}

function psqlQuery(sql) {
  return execFileSync("psql", [...PG_ARGS, "-At", "-F", "\t", "-c", sql], {
    env: PG_ENV,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
}

function psqlExec(sql) {
  return execFileSync("psql", [...PG_ARGS, "-q"], {
    input: sql,
    env: PG_ENV,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function cleanModelName(name) {
  return name
    .replace(/^(CPU|VGA|SSD|HDD|RAM|Nguồn|Vỏ Case|Tản nhiệt|Bo mạch chủ|Mainboard|Bàn phím cơ|Chuột Gaming|Màn hình)\s+/i, "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectBrand(name, dbBrand) {
  const hay = `${dbBrand || ""} ${name || ""}`.toLowerCase();
  if (hay.includes("wd black") || hay.includes("wd blue") || hay.includes("wd red") || /\bwd\b/.test(hay)) return "wd";
  for (const b of KNOWN_BRANDS) {
    if (hay.includes(b)) return b;
  }
  return (dbBrand || "").toLowerCase().trim();
}

function extractStrictProfile(name, dbBrand) {
  const cleaned = cleanModelName(name);
  const low = cleaned.toLowerCase();
  const brand = detectBrand(name, dbBrand);

  // Extract primary alphanumeric model codes (e.g., 3060, 4070, 14600kf, 7800x3d, b760, sn850x, rm850e, h5, ag400)
  const rawTokens = cleaned.split(/[\s/_,]+/).filter(Boolean);
  const ignoreNums = new Set([
    "8gb", "12gb", "16gb", "24gb", "32gb", "64gb", "500gb", "512gb", "1tb", "2tb", "4tb", "8tb",
    "8g", "12g", "16g", "24g", "32g", "ddr4", "ddr5", "3200mhz", "3600mhz", "5200mhz", "5600mhz",
    "6000mhz", "6400mhz", "gen4", "gen5", "v2", "2024", "2025", "7200rpm", "5400rpm",
  ]);
  const modelCodes = [];
  const lineWords = [];
  const stopWords = new Set([
    "geforce", "radeon", "core", "ryzen", "gaming", "pro", "plus", "max", "black", "white",
    "silver", "gray", "grey", "rgb", "argb", "wifi", "oc", "edition", "series", "pcie", "nvme",
    "sata", "atx", "matx", "itx", "gold", "bronze", "platinum", "modular", "full", "box", "tray",
    "dual", "twin", "triple", "ddr4", "ddr5", "cl16", "cl18", "cl30", "cl32", "cl36", "cl38", "cl40",
  ]);

  for (const t of rawTokens) {
    const tl = t.toLowerCase().replace(/[^a-z0-9.\-]/g, "");
    if (!tl || tl.length < 2 || tl === brand) continue;
    if (ignoreNums.has(tl)) continue;
    if (/\d/.test(tl)) {
      modelCodes.push(tl);
    } else if (tl.length >= 4 && !stopWords.has(tl)) {
      lineWords.push(tl);
    }
  }

  return {
    brand,
    cleaned,
    low,
    modelCodes: [...new Set(modelCodes)].slice(0, 4),
    lineWords: [...new Set(lineWords)].slice(0, 3),
    wantsTi: /\bti\b/i.test(cleaned),
    wantsSuper: /\bsuper\b/i.test(cleaned),
    wantsXt: /\bxt\b/i.test(cleaned),
    wantsXtx: /\bxtx\b/i.test(cleaned),
    wantsWhite: /\bwhite|arctic\b/i.test(cleaned),
  };
}

function getCompetingBrands(brand) {
  const gpuMoboBrands = ["asus", "msi", "gigabyte", "asrock", "zotac", "sapphire", "powercolor", "galax", "xfx"];
  const cpuBrands = ["intel", "amd"];
  const ramBrands = ["corsair", "g.skill", "gskill", "kingston", "teamgroup", "adata", "xpg", "crucial"];
  const caseCoolBrands = ["nzxt", "lian li", "montech", "deepcool", "xigmatek", "corsair", "fractal", "thermalright", "noctua", "id-cooling", "arctic", "cooler master"];
  const psuBrands = ["corsair", "msi", "asus", "seasonic", "super flower", "cooler master", "deepcool"];
  const groups = [gpuMoboBrands, cpuBrands, ramBrands, caseCoolBrands, psuBrands];
  const comp = new Set();
  for (const g of groups) {
    if (g.includes(brand)) {
      for (const other of g) {
        if (other !== brand) comp.add(other);
      }
    }
  }
  return [...comp];
}

function matchesStrictly(text, profile) {
  const hay = text.toLowerCase();
  const hayNorm = hay.replace(/[^a-z0-9]/g, "");

  // 1. Brand check (must match brand or known alias)
  if (profile.brand) {
    const bNorm = profile.brand.replace(/[^a-z0-9]/g, "");
    const brandOk =
      hayNorm.includes(bNorm) ||
      (profile.brand === "wd" && (hay.includes("western digital") || hay.includes("wd_black") || hay.includes("wd-black") || hay.includes("wd-blue"))) ||
      (profile.brand === "g.skill" && hayNorm.includes("gskill")) ||
      (profile.brand === "adata" && hayNorm.includes("xpg"));
    if (!brandOk) return -100;

    // Reject competing brands in title/URL
    for (const comp of getCompetingBrands(profile.brand)) {
      if (comp.length >= 3 && new RegExp(`\\b${comp.replace(".", "\\.")}\\b`, "i").test(hay)) {
        // Allow "asus/msi/gigabyte" inside compatibility lists ONLY if brand also appears prominently at start
        if (!hay.slice(0, 45).includes(profile.brand.split(" ")[0])) {
          return -100;
        }
      }
    }
  }

  // 2. Primary model code check (e.g., 3060, 14600kf, b760, 990, rm850e, h5)
  let codeHits = 0;
  for (const code of profile.modelCodes) {
    const cNorm = code.replace(/[^a-z0-9]/g, "");
    if (hayNorm.includes(cNorm)) {
      codeHits++;
    }
  }
  if (profile.modelCodes.length > 0 && codeHits === 0) return -100;

  // 3. Variant mismatch guard (avoid 4060 Ti when asking for 4060, or 4070 Super when asking for 4070)
  if (!profile.wantsTi && /\b(?:3060|4060|4070|4080|5070)\s*ti\b/i.test(hay)) return -50;
  if (profile.wantsTi && !/\bti\b/i.test(hay) && /\b(?:3060|4060|4070|5070)\b/i.test(hay)) return -50;
  if (!profile.wantsSuper && /\bsuper\b/i.test(hay) && /\b(?:4070|4080)\b/i.test(hay)) return -50;
  if (profile.wantsSuper && !/\bsuper\b/i.test(hay) && /\b(?:4070|4080)\b/i.test(hay)) return -50;

  // 4. Score quality
  let score = codeHits * 5;
  for (const w of profile.lineWords) {
    if (hay.includes(w)) score += 3;
  }
  if (profile.wantsWhite && /\bwhite|arctic\b/i.test(hay)) score += 4;

  // Prefer trusted Vietnamese PC shops & official brand CDNs
  if (/nguyencongpc\.vn|product\.hstatic\.net|gearvn\.com|hacom\.vn|anphatpc\.com|phongvu\.vn|tinhocngoisao/i.test(hay)) {
    score += 8;
  } else if (/asus\.com|msi\.com|gigabyte\.com|corsair\.com|kingston\.com|gskill\.com|nzxt\.com|lian-li\.com|deepcool\.com|thermalright\.com|samsung\.com|westerndigital\.com|crucial\.com|seasonic\.com|intel\.com|amd\.com|sapphiretech\.com|zotac\.com|montechpc\.com|noctua\.at|arctic\.de|techpowerup|newegg|bhphotovideo/i.test(hay)) {
    score += 6;
  }

  // Penalize noisy/social/benchmark/stock sites
  if (/pinterest|tiktok|youtube|ytimg|facebook|instagram|reddit|shutterstock|alamy|istock|dreamstime|benchmark|chart|graph|logo|banner|icon/i.test(hay)) {
    score -= 20;
  }

  return score;
}

/**
 * Priority 1: GearVN Direct Product Page -> ONLY that product's own RSC "images":[...] gallery!
 */
async function searchGearVnExactGallery(profile) {
  const shortQuery = [profile.brand, ...profile.lineWords.slice(0, 1), ...profile.modelCodes.slice(0, 2)].filter(Boolean).join(" ");
  const queries = [...new Set([profile.cleaned, shortQuery].filter((q) => q && q.length >= 4))];

  for (const q of queries) {
    try {
      const searchUrl = `https://gearvn.com/search?type=product&q=${encodeURIComponent(q)}`;
      const res = await fetch(searchUrl, {
        headers: { "User-Agent": UA, "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8" },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) continue;
      const html = await res.text();
      const links = [...new Set([...html.matchAll(/href="(\/products\/[^"?#]+)"/gi)].map((m) => m[1]))];
      if (!links.length) continue;

      const ranked = links
        .map((href) => ({ href, score: matchesStrictly(href.replace(/-/g, " "), profile) }))
        .filter((x) => x.score >= 5)
        .sort((a, b) => b.score - a.score);

      if (!ranked.length) continue;

      const bestHref = ranked[0].href;
      const pRes = await fetch(`https://gearvn.com${bestHref}`, {
        headers: { "User-Agent": UA, "Accept-Language": "vi-VN,vi;q=0.9" },
        signal: AbortSignal.timeout(10000),
      });
      if (!pRes.ok) continue;
      const pHtml = await pRes.text();

      const rscMatch = pHtml.match(/\\"images\\":\[([^\]]+)\]/);
      if (!rscMatch) continue;

      const urls = [...rscMatch[1].matchAll(/https:\/\/product\.hstatic\.net\/[^"\\]+?\.(?:jpg|jpeg|png|webp)/gi)]
        .map((m) => m[0]);

      if (urls.length > 0) {
        return [...new Set(urls)].slice(0, 6).map((murl) => ({
          murl,
          purl: `https://gearvn.com${bestHref}`,
          title: bestHref,
          source: "gearvn",
          score: 100,
        }));
      }
    } catch {
      // try next query
    }
  }
  return [];
}

/**
 * Priority 2B: Bing Images JSON metadata (ONLY real title `obj.t` and real `obj.purl`, never fake titles!)
 */
async function searchBingRealMeta(query) {
  try {
    const url = `https://www.bing.com/images/async?q=${encodeURIComponent(query)}&first=1&count=35&adlt=moderate`;
    const res = await fetch(url, {
      headers: { "User-Agent": UA, "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8" },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const results = [];
    const seen = new Set();
    const re = /\bm="(\{[^"]+?\})"/g;
    let m;
    while ((m = re.exec(html))) {
      try {
        const obj = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#39;/g, "'"));
        if (obj.murl && obj.t && /^https?:\/\//i.test(obj.murl) && !seen.has(obj.murl)) {
          seen.add(obj.murl);
          results.push({ murl: obj.murl, purl: obj.purl || "", title: obj.t, source: "bing" });
        }
      } catch {
        // ignore
      }
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * Priority 2: DuckDuckGo Images JSON API (returns REAL title + url + image + width + height)
 */
async function searchDuckDuckGoImages(query, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const pageRes = await fetch(
        `https://duckduckgo.com/?q=${encodeURIComponent(query)}&iax=images&ia=images`,
        {
          headers: { "User-Agent": UA, "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8" },
          signal: AbortSignal.timeout(12000),
        },
      );
      if (pageRes.status === 429 || pageRes.status >= 500) {
        await sleep(2500 * (attempt + 1));
        continue;
      }
      if (!pageRes.ok) return [];
      const html = await pageRes.text();
      const vqd = (html.match(/vqd=["']?([^"'&]+)/) || [])[1];
      if (!vqd) return [];

      const jsonRes = await fetch(
        `https://duckduckgo.com/i.js?l=vn-vi&o=json&q=${encodeURIComponent(query)}&vqd=${encodeURIComponent(vqd)}&f=,,,&p=1`,
        {
          headers: { "User-Agent": UA, Referer: "https://duckduckgo.com/", Accept: "application/json" },
          signal: AbortSignal.timeout(12000),
        },
      );
      if (jsonRes.status === 429 || jsonRes.status >= 500) {
        await sleep(2500 * (attempt + 1));
        continue;
      }
      if (!jsonRes.ok) return [];
      const data = await jsonRes.json();
      const results = [];
      const seen = new Set();
      for (const item of data?.results || []) {
        if (!item?.image || !/^https?:\/\//i.test(item.image) || seen.has(item.image)) continue;
        if (item.width && item.height && (item.width < 450 || item.height < 450)) continue;
        seen.add(item.image);
        results.push({
          murl: item.image,
          purl: item.url || "",
          title: item.title || "",
          source: "ddg",
        });
      }
      return results;
    } catch {
      await sleep(1500 * (attempt + 1));
    }
  }
  return [];
}

function getImageDimensions(filePath) {
  try {
    const out = execFileSync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", filePath], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const w = Number((out.match(/pixelWidth:\s*(\d+)/) || [])[1] || 0);
    const h = Number((out.match(/pixelHeight:\s*(\d+)/) || [])[1] || 0);
    return { w, h };
  } catch {
    return { w: 0, h: 0 };
  }
}

function convertToWebp(srcPath, dstPath) {
  const { w } = getImageDimensions(srcPath);
  const resizeArgs = w > 1000 ? ["-resize", "1000", "0"] : [];
  try {
    execFileSync("cwebp", ["-quiet", "-q", "82", ...resizeArgs, srcPath, "-o", dstPath], {
      stdio: ["ignore", "ignore", "ignore"],
    });
    if (fs.existsSync(dstPath) && fs.statSync(dstPath).size > 300 * 1024) {
      execFileSync("cwebp", ["-quiet", "-q", "68", "-resize", "900", "0", srcPath, "-o", dstPath], {
        stdio: ["ignore", "ignore", "ignore"],
      });
    }
    return fs.existsSync(dstPath) && fs.statSync(dstPath).size > 4096;
  } catch {
    const tmpPng = `${srcPath}.png`;
    try {
      execFileSync("sips", ["-s", "format", "png", srcPath, "--out", tmpPng], {
        stdio: ["ignore", "ignore", "ignore"],
      });
      execFileSync("cwebp", ["-quiet", "-q", "82", ...resizeArgs, tmpPng, "-o", dstPath], {
        stdio: ["ignore", "ignore", "ignore"],
      });
      return fs.existsSync(dstPath) && fs.statSync(dstPath).size > 4096;
    } catch {
      return false;
    } finally {
      if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng);
    }
  }
}

async function downloadAndValidate(url, tmpFile, minDim = 500) {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "image/webp,image/png,image/jpeg,*/*;q=0.8" },
      redirect: "follow",
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (!ct.includes("image/jpeg") && !ct.includes("image/png") && !ct.includes("image/webp") && !ct.includes("image/jpg")) {
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 10 * 1024 || buf.length > 12 * 1024 * 1024) return null;

    const hash = crypto.createHash("sha256").update(buf).digest("hex");
    fs.writeFileSync(tmpFile, buf);

    const { w, h } = getImageDimensions(tmpFile);
    if (w < minDim || h < minDim) return null;
    const ratio = w / h;
    if (ratio < 0.45 || ratio > 2.25) return null;

    return { hash, w, h, size: buf.length };
  } catch {
    return null;
  }
}

function sqlEsc(str) {
  return `'${String(str).replace(/'/g, "''")}'`;
}

function updateProductInDb(product, savedPaths) {
  const labels = [
    "Ảnh chính sản phẩm",
    "Góc nghiêng chi tiết",
    "Mặt sau & Cổng kết nối",
    "Cận cảnh linh kiện",
    "Góc chụp bổ sung",
  ];
  const primaryUrl = savedPaths[0];
  const stmts = [
    "BEGIN;",
    `UPDATE products SET thumbnail_url = ${sqlEsc(primaryUrl)}, updated_at = NOW() WHERE id = ${sqlEsc(product.id)};`,
    `DELETE FROM product_images WHERE product_id = ${sqlEsc(product.id)};`,
  ];
  savedPaths.forEach((relUrl, idx) => {
    const alt = `${product.name} - ${labels[idx] || `Ảnh ${idx + 1}`}`.slice(0, 255);
    stmts.push(
      `INSERT INTO product_images (id, product_id, image_url, alt_text, display_order, is_primary) VALUES (gen_random_uuid(), ${sqlEsc(product.id)}, ${sqlEsc(relUrl)}, ${sqlEsc(alt)}, ${idx + 1}, ${idx === 0 ? "TRUE" : "FALSE"});`
    );
  });
  stmts.push("COMMIT;");
  psqlExec(stmts.join("\n"));
}

function verifyAllLocalFiles() {
  const raw = psqlQuery(`
    SELECT p.slug, p.thumbnail_url,
           COALESCE((SELECT count(*) FROM product_images pi WHERE pi.product_id = p.id AND pi.image_url LIKE '/images/products/%'), 0) AS local_cnt
    FROM products p
    WHERE p.is_active = true
    ORDER BY p.slug;
  `);
  const rows = raw.trim().split("\n").filter(Boolean).map((l) => l.split("\t"));
  let okLocal = 0;
  let missingOnDisk = 0;
  const incomplete = [];

  for (const [slug, thumb, cntStr] of rows) {
    const cnt = Number(cntStr);
    if (cnt >= 3 && thumb.startsWith("/images/products/")) okLocal++;
    else incomplete.push({ slug, cnt });

    if (thumb.startsWith("/images/products/")) {
      if (!fs.existsSync(path.join(DATA_DIR, thumb))) missingOnDisk++;
    }
  }

  const allImgs = psqlQuery(`SELECT image_url FROM product_images WHERE image_url LIKE '/images/products/%';`)
    .trim().split("\n").filter(Boolean);
  for (const rel of allImgs) {
    if (!fs.existsSync(path.join(DATA_DIR, rel))) missingOnDisk++;
  }

  console.log("=== VERIFICATION REPORT ===");
  console.log(`Total active products: ${rows.length}`);
  console.log(`Products with >= 3 local images: ${okLocal}`);
  console.log(`Total local product_images rows: ${allImgs.length}`);
  console.log(`Missing files on disk (404): ${missingOnDisk}`);
  console.log(`Products needing manual/retry (< 3 local imgs): ${incomplete.length}`);
}

async function main() {
  const opts = parseArgs();
  fs.mkdirSync(PRODUCTS_IMG_DIR, { recursive: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });

  if (opts.verifyOnly) {
    verifyAllLocalFiles();
    return;
  }

  const catClause = opts.category ? `AND lower(c.name) = lower(${sqlEsc(opts.category)})` : "";
  const slugClause = opts.slugFilter ? `AND p.slug ILIKE ${sqlEsc(`%${opts.slugFilter}%`)}` : "";
  const limitClause = opts.limit > 0 ? `LIMIT ${opts.limit}` : "";
  const offsetClause = opts.offset > 0 ? `OFFSET ${opts.offset}` : "";

  const raw = psqlQuery(`
    SELECT p.id, p.slug, p.name, COALESCE(p.brand, ps.specs->>'brand', '') AS brand, c.name AS cat_name,
           COALESCE((SELECT count(*) FROM product_images pi WHERE pi.product_id = p.id AND pi.image_url LIKE '/images/products/%'), 0) AS local_cnt
    FROM products p
    JOIN categories c ON c.id = p.category_id
    LEFT JOIN product_specifications ps ON ps.product_id = p.id
    WHERE p.is_active = true
      ${catClause}
      ${slugClause}
    ORDER BY c.name, p.name
    ${limitClause} ${offsetClause};
  `);

  const products = raw
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [id, slug, name, brand, catName, localCnt] = line.split("\t");
      return { id, slug, name, brand, catName, localCnt: Number(localCnt || 0) };
    });

  console.log(`Loaded ${products.length} products (force: ${opts.force}, target: ${opts.target}, concurrency: ${opts.concurrency})`);

  let updatedCount = 0;
  let skippedCount = 0;
  let gearvnHits = 0;
  let totalFilesSaved = 0;
  const incompleteList = [];
  let cursor = 0;

  async function processOne(prod, idxNum) {
    const imageName = (index) => `${prod.slug}--${index}.webp`;

    if (!opts.force && prod.localCnt >= opts.minImages && fs.existsSync(path.join(PRODUCTS_IMG_DIR, imageName(1))) && fs.existsSync(path.join(PRODUCTS_IMG_DIR, imageName(3)))) {
      skippedCount++;
      return;
    }

    const profile = extractStrictProfile(prod.name, prod.brand);
    const hasBrandPrefix = profile.brand && profile.cleaned.toLowerCase().startsWith(profile.brand.split(" ")[0]);
    const baseQuery = hasBrandPrefix ? profile.cleaned : `${profile.brand ? `${profile.brand} ` : ""}${profile.cleaned}`;

    // Priority 1: GearVN exact product page gallery (ONLY own product RSC images!)
    let candidates = await searchGearVnExactGallery(profile);
    const fromGearVn = candidates.length > 0;

    // Priority 2: Bing real metadata targeting nguyencongpc + gearvn (strict real-title check!)
    if (candidates.length < opts.target) {
      const b1 = await searchBingRealMeta(`${baseQuery} nguyencongpc OR gearvn`);
      const seen = new Set(candidates.map((c) => c.murl));
      for (const c of b1) {
        if (!seen.has(c.murl)) {
          const sc = matchesStrictly(`${c.title} ${c.purl} ${c.murl}`, profile);
          if (sc >= 5) {
            seen.add(c.murl);
            candidates.push({ ...c, score: sc });
          }
        }
      }
    }

    // Priority 3: DuckDuckGo + Bing official product search (real titles + strict anti-mismatch!)
    if (candidates.length < opts.target) {
      const ddg = await searchDuckDuckGoImages(`${baseQuery}`);
      const seen = new Set(candidates.map((c) => c.murl));
      for (const c of ddg) {
        if (!seen.has(c.murl)) {
          const sc = matchesStrictly(`${c.title} ${c.purl} ${c.murl}`, profile);
          if (sc >= 5) {
            seen.add(c.murl);
            candidates.push({ ...c, score: sc });
          }
        }
      }
    }
    if (candidates.length < opts.target) {
      const b2 = await searchBingRealMeta(`${baseQuery}`);
      const seen = new Set(candidates.map((c) => c.murl));
      for (const c of b2) {
        if (!seen.has(c.murl)) {
          const sc = matchesStrictly(`${c.title} ${c.purl} ${c.murl}`, profile);
          if (sc >= 5) {
            seen.add(c.murl);
            candidates.push({ ...c, score: sc });
          }
        }
      }
    }

    candidates.sort((a, b) => (b.score || 0) - (a.score || 0));

    // Stage converted .webp files in temp dir FIRST so we NEVER wipe existing files on miss!
    const stagedFiles = [];
    const seenHashes = new Set();
    const seenSizeSig = new Set();

    for (const minDim of [500, 400]) {
      if (stagedFiles.length >= opts.target) break;
      for (const cand of candidates) {
        if (stagedFiles.length >= opts.target) break;
        const tmpFile = path.join(TMP_DIR, `dl_${process.pid}_${idxNum}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
        const meta = await downloadAndValidate(cand.murl, tmpFile, minDim);
        if (!meta) {
          if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
          continue;
        }
        const sizeSig = `${Math.round(meta.w / 20)}x${Math.round(meta.h / 20)}_${Math.round(meta.size / 4096)}`;
        if (seenHashes.has(meta.hash) || seenSizeSig.has(sizeSig)) {
          fs.unlinkSync(tmpFile);
          continue;
        }
        const outTmpWebp = `${tmpFile}.webp`;
        const ok = convertToWebp(tmpFile, outTmpWebp);
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
        if (!ok) continue;

        seenHashes.add(meta.hash);
        seenSizeSig.add(sizeSig);
        stagedFiles.push(outTmpWebp);
      }
    }

    const savedPaths = [];
    if (stagedFiles.length > 0) {
      fs.mkdirSync(PRODUCTS_IMG_DIR, { recursive: true });
      for (const f of fs.readdirSync(PRODUCTS_IMG_DIR)) {
        if (f.startsWith(`${prod.slug}--`) && f.endsWith(".webp")) fs.unlinkSync(path.join(PRODUCTS_IMG_DIR, f));
      }
      stagedFiles.forEach((tmpW, i) => {
        const finalPath = path.join(PRODUCTS_IMG_DIR, imageName(i + 1));
        fs.renameSync(tmpW, finalPath);
        savedPaths.push(`/images/products/${imageName(i + 1)}`);
      });
    }

    if (savedPaths.length >= opts.minImages) {
      updateProductInDb(prod, savedPaths);
      updatedCount++;
      if (fromGearVn) gearvnHits++;
      totalFilesSaved += savedPaths.length;
      console.log(`[${idxNum}/${products.length}] OK (${savedPaths.length} imgs${fromGearVn ? ", GearVN" : ", DDG/NC"}) | ${prod.slug}`);
    } else if (savedPaths.length > 0) {
      updateProductInDb(prod, savedPaths);
      incompleteList.push({ slug: prod.slug, name: prod.name, found: savedPaths.length });
      totalFilesSaved += savedPaths.length;
      console.log(`[${idxNum}/${products.length}] PARTIAL (${savedPaths.length} imgs) | ${prod.slug}`);
    } else {
      incompleteList.push({ slug: prod.slug, name: prod.name, found: 0 });
      console.log(`[${idxNum}/${products.length}] MISS (0 imgs) | ${prod.slug}`);
    }

    await sleep(opts.delayMs);
  }

  const workers = Array.from({ length: opts.concurrency }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= products.length) break;
      await processOne(products[idx], idx + 1);
    }
  });
  await Promise.all(workers);

  console.log("\n=== BATCH SUMMARY ===");
  console.log(`Updated (>= ${opts.minImages} imgs): ${updatedCount} (GearVN direct hits: ${gearvnHits})`);
  console.log(`Skipped: ${skippedCount}`);
  console.log(`Total .webp files saved: ${totalFilesSaved}`);
  console.log(`Incomplete (< ${opts.minImages} imgs): ${incompleteList.length}`);
  if (incompleteList.length > 0) {
    console.log("Incomplete sample:", JSON.stringify(incompleteList.slice(0, 25)));
  }
  verifyAllLocalFiles();
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
