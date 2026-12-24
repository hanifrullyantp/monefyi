import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const landingFile = new URL("../../../public/froyek-home.html", import.meta.url);

test("landing menahan bundel bawah layar sampai marker mendekati viewport", async () => {
  const html = await readFile(landingFile, "utf8");

  assert.match(html, /id="froyekBelowFold"/);
  assert.match(html, /getBoundingClientRect\(\)\.top<innerHeight\*1\.8/);
  assert.ok(html.includes("vendor/froyek-landing-app.js"));
});

test("landing tidak memuat vendor hero 3D yang sudah digantikan", async () => {
  const html = await readFile(landingFile, "utf8");

  assert.doesNotMatch(html, /vendor\/froyek-hero-3d\.js/);
  assert.doesNotMatch(html, /three\.min\.js/);
});
