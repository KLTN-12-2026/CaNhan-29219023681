import test from "node:test";
import assert from "node:assert/strict";
import { catalogMatches, searchText } from "../src/utils/catalogFilters.js";
import { evaluate4LayerCompatibility } from "../../AISERVICE/web/compatibility4Layer.js";

test("catalog matches unaccented and reordered Vietnamese search terms across fields", () => {
  const p = { name: "Tản nhiệt khí", category: "Tản nhiệt CPU", brand: "Cooler Master", sku: "CM-622" };
  for (const query of ["nhiet tan", "CM-622 tản", "cpu cooler"]) {
    assert.equal(catalogMatches(p, searchText(query).split(" ")), true);
  }
  assert.equal(catalogMatches(p, ["ssd", "cooler"]), false);
});

test("builder detects socket conflicts and admits the matching board", () => {
  const cpu = { name: "Intel Core i5", socket: "LGA1700", wattage: 65 };
  const board = { name: "Mainboard", socket: "AM5" };
  assert.equal(evaluate4LayerCompatibility({ CPU: cpu, Mainboard: board }).overallStatus, "ERROR");
  assert.notEqual(evaluate4LayerCompatibility({ CPU: cpu, Mainboard: { ...board, socket: "LGA1700" } }).overallStatus, "ERROR");
});

test("builder reads numeric wattage and enforces headroom", () => {
  const parts = { CPU: { name: "CPU", wattage: 125 }, VGA: { name: "VGA", tdp: "180W" }, PSU: { name: "PSU", wattage: 450 } };
  const report = evaluate4LayerCompatibility(parts);
  assert.equal(report.estimatedWattage, 400);
  assert.equal(report.recommendedPsuWatt, 500);
  assert.equal(report.overallStatus, "ERROR");
});

test("case clearance uses the GPU limit and distinguishes missing measurements", () => {
  const vga = { name: "VGA", specs: ["Chiều dài: 320mm"] };
  const shortCase = { name: "Case", specs: ["Radiator 360 mm", "Max VGA 300 mm"] };
  const layer = pcCase => evaluate4LayerCompatibility({ VGA: vga, Case: pcCase }).layers.find(l => l.layer === 2);
  assert.equal(layer(shortCase).status, "ERROR");
  assert.equal(layer({ name: "Case", specs: ["Radiator 360 mm"] }).status, "WARNING");
});

test("F and KF CPUs require a discrete GPU, including after removing it from a build", () => {
  for (const name of ["Intel Core i5-14400F (Tray)", "Intel Core Ultra 7 265KF", "AMD Ryzen 5 7500F"]) {
    const CPU = { name };
    const missing = evaluate4LayerCompatibility({ CPU });
    assert.ok(missing.missingRequiredSlots.includes("VGA"));
    assert.equal(missing.overallStatus, "ERROR");
    assert.notEqual(evaluate4LayerCompatibility({ CPU, VGA: { name: "RTX 4060" } }).overallStatus, "ERROR");
  }
  assert.ok(!evaluate4LayerCompatibility({ CPU: { name: "Intel Core i5-14400" } }).missingRequiredSlots.includes("VGA"));
});
