// Whole-site checks: links stay relative (so the site can move to a new
// address later) and the home page has Roman's name and line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
// The only outside link allowed: this site's own code. (The Python repo,
// flow-project, was made private on 2026-12-14, so linking it would show visitors a 404.)
const ALLOWED_LINKS = ["https://github.com/hadrian-marlowe/flow-web"];
const HOME_LINE =
  "An upcoming physicist currently enrolled in high school, trying to understand the laws of the universe through code as well as physics.";

function walk(dir, keep) {
  const found = [];
  for (const name of readdirSync(dir)) {
    if (name === ".git" || name === "node_modules") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...walk(path, keep));
    else if (keep(name)) found.push(path);
  }
  return found;
}

const htmlFiles = () => walk(ROOT, (name) => name.endsWith(".html"));
const siteFiles = () =>
  walk(ROOT, (name) => /\.(html|css|js|json)$/.test(name)).filter((p) => !p.includes(`${"tests"}/`));

test("no absolute internal links", () => {
  for (const file of htmlFiles()) {
    const html = readFileSync(file, "utf8");
    assert.doesNotMatch(html, /(href|src)="\//, `${relative(ROOT, file)} has a link starting with /`);
  }
  for (const file of siteFiles()) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /github\.io/, `${relative(ROOT, file)} names a github.io address`);
  }
});

test("only allowed external links", () => {
  for (const file of htmlFiles()) {
    const links = [...readFileSync(file, "utf8").matchAll(/(?:href|src)="(https?:[^"]*)"/g)].map((m) => m[1]);
    for (const link of links) assert.ok(ALLOWED_LINKS.includes(link), `${relative(ROOT, file)} links to ${link}`);
  }
});

test("home page has the name and the student's line", () => {
  const html = readFileSync(join(ROOT, "index.html"), "utf8").replace(/\s+/g, " ");
  assert.match(html, /Roman Jack/);
  assert.ok(html.includes(HOME_LINE), "the home-page line must be word for word");
  assert.ok(html.includes('href="projects/ball-with-air/"'));
  assert.match(html, /© Roman Jack/);
});

test("nothing links to the private Python repo", () => {
  for (const file of [...siteFiles(), join(ROOT, "README.md")]) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /github\.com\/hadrian-marlowe\/flow-project/, relative(ROOT, file));
  }
});
