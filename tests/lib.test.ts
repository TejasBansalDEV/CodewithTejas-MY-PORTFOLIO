import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { attempt, sweep, throttle } from "../lib/guard.ts";
import { cleanHtml, markdownToHtml, minutesToRead, withHeadings } from "../lib/html.ts";
import { shares, slugify, titleFromRepo } from "../lib/model.ts";
import { checkToken, makeToken, signingKey } from "../lib/secret.ts";
import { fileStore } from "../lib/store/files.ts";

const tmp = () => fileStore(mkdtempSync(path.join(tmpdir(), "desk-")));

test("dangerous HTML is stripped", () => {
  const out = cleanHtml(`<h1 onclick="x()">Hi</h1><script>alert(1)</script><a href="javascript:alert(1)">a</a><img src=x onerror=alert(1)><iframe src="https://e.com"></iframe><p style="position:fixed">ok</p><svg><a xlink:href="javascript:1">s</a></svg><img src="data:image/svg+xml,<svg>">`);
  assert.doesNotMatch(out, /script|onclick|onerror|javascript|iframe|style|svg/i);
  assert.match(out, /<h2>Hi<\/h2>/);
  assert.match(out, /<p>ok<\/p>/);
});

test("README links and pictures point back at GitHub", () => {
  const out = markdownToHtml("# T\n![s](./img/a.png) [doc](docs/x.md) [w](https://e.com)", "me/repo");
  assert.match(out, /src="https:\/\/raw\.githubusercontent\.com\/me\/repo\/HEAD\/img\/a\.png"/);
  assert.match(out, /href="https:\/\/github\.com\/me\/repo\/blob\/HEAD\/docs\/x\.md"/);
  assert.match(out, /href="https:\/\/e\.com" rel="noopener" target="_blank"/);
});

test("headings get unique ids", () => {
  const { html, headings } = withHeadings("<h2>Why <em>C</em>?</h2><h3>Why C</h3>");
  assert.deepEqual(headings.map((h) => h.id), ["why-c", "why-c-2"]);
  assert.match(html, /<h2 id="why-c">/);
  assert.equal(minutesToRead(`<p>${"word ".repeat(660)}</p>`), 3);
});

test("login tokens cannot be forged, reused or stretched", () => {
  const key = signingKey({ ADMIN_PASSWORD: "p", SESSION_SECRET: "s" })!;
  const t = makeToken(key, "admin", 60);
  assert.ok(checkToken(key, "admin", t));
  assert.ok(!checkToken(key, "device", t), "wrong purpose");
  assert.ok(!checkToken(key, "admin", t, Date.now() + 61_000), "expired");
  assert.ok(!checkToken(key, "admin", t.replace(/\.\d+\./, ".9999999999.")), "stretched");
  assert.ok(!checkToken(signingKey({ ADMIN_PASSWORD: "q", SESSION_SECRET: "s" })!, "admin", t), "password changed");
  for (const bad of [undefined, "", "admin", "admin..", "admin.1.2.3"]) assert.ok(!checkToken(key, "admin", bad));
  assert.equal(signingKey({ ADMIN_PASSWORD: "p", NODE_ENV: "production" }), null, "never a guessable key in production");
  assert.equal(signingKey({}), null);
});

test("a burst of guesses cannot beat the limit", async () => {
  const s = tmp();
  const limit = { kind: "login", perPerson: 5, total: 12, windowMinutes: 15 };
  const now = Date.now();
  const burst = await Promise.all(Array.from({ length: 30 }, () => attempt(s, limit, "aaa", false, now)));
  assert.ok(burst.filter(Boolean).length <= 5);
  assert.equal(await attempt(s, limit, "aaa", true, now), null, "still locked");
  assert.equal(await attempt(s, limit, "bbb", false, now), null, "strangers wait while under attack");
  assert.ok(await attempt(s, limit, "ccc", true, now), "a known device still gets in");
  assert.ok(await attempt(s, limit, "aaa", false, now + 16 * 60_000), "opens again later");
  await sweep(s, [limit], now + 40 * 60_000);
  await sweep(s, [limit], now + 40 * 60_000);
  assert.equal((await s.list("guard/")).length, 0);
});

test("small helpers", () => {
  assert.equal(slugify("Easy  Live—Wallpaper!"), "easy-live-wallpaper");
  assert.equal(slugify("???"), "untitled");
  assert.equal(titleFromRepo("easy-live-wallpaper"), "Easy live wallpaper");
  assert.equal(titleFromRepo("SNKTAXFIN_APP"), "SNKTAXFIN APP");
  assert.deepEqual(shares({ C: 750, Go: 250 }), [{ name: "C", share: 0.75 }, { name: "Go", share: 0.25 }]);
  assert.deepEqual(shares({}), []);
});

test("the in-memory limit lets a few through, then waits", () => {
  const t = 1_000_000;
  assert.deepEqual([0, 1, 2, 3].map((i) => throttle("a", 3, 60, t + i)), [true, true, true, false]);
  assert.equal(throttle("b", 3, 60, t), true, "people are counted apart");
  assert.equal(throttle("a", 3, 60, t + 61_000), true, "the window moves on");
});
