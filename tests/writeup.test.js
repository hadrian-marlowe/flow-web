// The write-up must be Roman's words exactly. student-text.json was copied by
// script from the design doc (flow-project/docs/superpowers/specs/2026-12-10-portfolio-site-design.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const raw = readFileSync(new URL("../projects/ball-with-air/index.html", import.meta.url), "utf8");
const student = JSON.parse(readFileSync(new URL("./student-text.json", import.meta.url), "utf8"));

// The page's text with tags removed, HTML entities decoded and spaces collapsed.
const text = raw
  .replace(/<script[\s\S]*?<\/script>/g, "")
  .replace(/<[^>]+>/g, " ")
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/\s+/g, " ");

for (const [name, words] of Object.entries(student)) {
  test(`the page has the student's ${name} word for word`, () => {
    assert.ok(text.includes(words.replace(/\s+/g, " ")), `missing or changed: ${words.slice(0, 60)}…`);
  });
}

test("the write-up sections come in order, with no Physics section", () => {
  const headings = [...raw.matchAll(/<h2 class="writeup-heading"[^>]*>([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(headings, ["Questions", "Cannonball story", "How I checked it", "What I learned", "How I built it", "Code"]);
  assert.ok(!headings.includes("Physics"));
});

test("the code section has two labelled links: Python and JavaScript", () => {
  const code = raw.slice(raw.indexOf(">Code</h2>"), raw.indexOf("</section>", raw.indexOf(">Code</h2>")));
  const links = [...code.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(links, [
    ["https://github.com/hadrian-marlowe/flow-project", "Python code"],
    ["https://github.com/hadrian-marlowe/flow-web", "JavaScript code"],
  ]);
  assert.ok(!code.includes("<p>The Python version"), "student asked 2026-12-14 to drop the sentence");
});
