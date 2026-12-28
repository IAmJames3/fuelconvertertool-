import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const domain = "https://fuelconvertertool.com";
const guides = [
  "how-to-record-fuel-purchases-across-borders.html",
  "gallons-vs-liters-for-fuel-tracking-apps.html",
  "miles-vs-kilometers-for-fuel-tracking-apps.html",
];
const read = (name) => readFile(new URL("../dist/" + name, import.meta.url), "utf8");
const links = (html) => [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)].map((m) => m[1]);
const html = await Promise.all(guides.map(read));

test("published guides are standalone HTML, retain self-canonicals and link to each other", () => {
  for (const [i, page] of html.entries()) {
    assert.ok(page.includes('<link rel="canonical" href="' + domain + "/" + guides[i] + '"'));
    assert.equal((page.match(/<h1>/g) || []).length, 1);
    assert.match(page, /<meta name="description" content="[^"]+"\s*\/>/);
    assert.doesNotMatch(page, /<meta[^>]+(?:robots)[^>]+noindex/i);
    assert.ok(links(page).includes("/#converter"));
    for (const other of guides.filter((_, ix) => ix !== i)) assert.ok(links(page).includes("/" + other));
    assert.match(page, /hypothetical|illustrative/i);
  }
});

test("homepage has crawlable links to the guides before JavaScript executes", async () => {
  const home = await read("index.html");
  for (const guide of guides) assert.ok(links(home).includes("/" + guide));
  assert.match(home, /<link rel="canonical" href="https:\/\/fuelconvertertool\.com\/"/);
});

test("robots and sitemap expose all guides and their canonical URLs", async () => {
  const sitemap = await read("sitemap.xml");
  const robots = await read("robots.txt");
  assert.match(robots, /Sitemap: https:\/\/fuelconvertertool\.com\/sitemap\.xml/);
  assert.doesNotMatch(robots, /Disallow:\s*\//i);
  for (const guide of guides) {
    assert.ok(sitemap.includes("<loc>" + domain + "/" + guide + "</loc>"));
  }
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  assert.equal(locs.length, new Set(locs).size);
});

test("worked receipt numbers agree with conversion math and displayed precision", () => {
  const gallon = 3.785411784, mile = 1.609344;
  const fmt = (n, digits = 2) => n.toLocaleString("en-US", {minimumFractionDigits: digits, maximumFractionDigits: digits});
  const scenarios = [
    // Fuel amount, distance, original total and price, exchange rate, travel direction.
    {volume: 42, odometer: 80000, total: 63, price: 1.5, rate: .74, toUS: true, currency: "US$"},
    {volume: 12, odometer: 50000, total: 39, price: 3.25, rate: 1 / .74, toUS: false, currency: "CA$"},
    {volume: 45, odometer: 90000, total: 1080, price: 24, rate: .055, toUS: true, currency: "US$"},
  ];
  for (const x of scenarios) {
    const v = x.toUS ? x.volume / gallon : x.volume * gallon;
    const d = x.toUS ? x.odometer / mile : x.odometer * mile;
    const p = x.price * x.rate * (x.toUS ? gallon : 1 / gallon);
    assert.ok(html[0].includes(fmt(v) + (x.toUS ? " US gal" : " L")));
    assert.ok(html[0].includes(fmt(d, 0) + (x.toUS ? " mi" : " km")));
    assert.ok(html[0].includes(x.currency + fmt(p) + (x.toUS ? "/gal" : "/L")));
    assert.ok(html[0].includes(x.currency + fmt(x.total * x.rate)));
  }
});
