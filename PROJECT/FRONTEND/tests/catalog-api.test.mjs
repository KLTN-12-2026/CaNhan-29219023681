import assert from "node:assert/strict";
import test from "node:test";

const base = process.env.NOVA_TEST_API;
const listing = async params => {
  const response = await fetch(base + "/products?" + new URLSearchParams(params));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.success, true);
  return body.data;
};

test("catalog pages keep sorting, brand counts and total consistent", { skip: !base }, async () => {
  const params = { browse: "true", pageSize: "12", sort: "price-asc" };
  const first = await listing(params);
  assert.equal(first.items.length, Math.min(first.total, 12));
  assert.deepEqual(first.items.map(p => p.price), first.items.map(p => p.price).sort((a, b) => a - b));
  if (first.total > 12) {
    const second = await listing({ ...params, page: "2" });
    assert.equal(second.total, first.total);
    assert.ok(second.items[0].price >= first.items.at(-1).price);
    assert.ok(second.items.every(p => !first.items.some(other => other.id === p.id)));
  }
  const brand = first.facets.brandCounts.find(b => b.count > 0);
  if (brand) {
    const filtered = await listing({ ...params, brands: brand.value, sort: "bestseller" });
    assert.equal(filtered.total, brand.count);
    assert.ok(filtered.items.every(p => p.brand === brand.value));
  }
});
