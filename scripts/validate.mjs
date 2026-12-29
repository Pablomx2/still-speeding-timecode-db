#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { indexCamera, filterCameras } from "../js/search.js";
import { slugify, createCableResolver } from "../js/planner.js";

const errors = [];
const assert = (cond, msg) => { if (!cond) errors.push(msg); };

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

const camFile = readJson("../data/cameras.json");
const brandFile = readJson("../data/brands.json");
const cableRules = readJson("../data/cables.json");

assert(typeof camFile.verified === "string" && camFile.verified.trim().length > 0, "cameras.json: missing 'verified' date string");
assert(typeof camFile.lastChecked === "string" && /^\d{4}-\d{2}-\d{2}$/.test(camFile.lastChecked), "cameras.json: 'lastChecked' must be YYYY-MM-DD");
assert(Array.isArray(camFile.cameras) && camFile.cameras.length > 0, "cameras.json: 'cameras' must be a non-empty array");

// Validate cable rules
const validKinds = new Set(["wired", "wireless", "audio", "none"]);
for (const [i, rule] of cableRules.entries()) {
  assert(typeof rule.pattern === "string" && rule.pattern.length > 0, `cables.json[${i}]: missing pattern`);
  assert(typeof rule.cable === "string" && rule.cable.length > 0, `cables.json[${i}]: missing cable description`);
  assert(validKinds.has(rule.kind), `cables.json[${i}]: invalid kind '${rule.kind}'`);
  try { new RegExp(rule.pattern, "i"); } catch (e) { errors.push(`cables.json[${i}]: invalid regex: ${e.message}`); }
}

// Validate brand settings
assert(brandFile.default && brandFile.default.run && brandFile.default.sync && brandFile.default.regen && brandFile.default.note, "brands.json: incomplete default TC settings");
for (const [brand, cfg] of Object.entries(brandFile.brands || {})) {
  for (const field of ["run", "sync", "regen", "note"]) {
    assert(typeof cfg[field] === "string" && cfg[field].trim().length > 0, `brands.json['${brand}']: missing '${field}'`);
  }
}

// Validate cameras
const getTCCable = createCableResolver(cableRules);
const seenSlugs = new Set();
const indexed = [];

for (const [i, cam] of camFile.cameras.entries()) {
  const label = `cameras.json[${i}] (${cam.brand || "?"} ${cam.model || "?"})`;
  for (const field of ["brand", "model", "tc", "audio", "fps"]) {
    assert(typeof cam[field] === "string" && cam[field].trim().length > 0, `${label}: missing '${field}'`);
  }
  const id = cam.id || slugify(cam.brand, cam.model);
  assert(!seenSlugs.has(id), `${label}: duplicate camera id '${id}'`);
  seenSlugs.add(id);

  const cable = getTCCable(cam.tc);
  assert(cable.cable !== "Check manual", `${label}: tc '${cam.tc}' does not match any rule in data/cables.json`);

  indexed.push(indexCamera({ ...cam, id }));
}

// Smoke-test fuzzy search behavior
const topModel = (q) => filterCameras(indexed, q)[0]?.model;
assert(topModel("f6x") === "FX6", `search regression: 'f6x' expected 'FX6', got '${topModel("f6x")}'`);
assert(filterCameras(indexed, "p a n a s o n i c").every((c) => c.brand === "Panasonic"), "search regression: spaced 'p a n a s o n i c' should match Panasonic");
assert(filterCameras(indexed, "5pin").some((c) => c.tc.includes("5-pin")), "search regression: '5pin' should match 5-pin connectors");
assert(!filterCameras(indexed, "5-pin").some((c) => c.tc.includes("9-pin") && !`${c.tc} ${c.audio}`.includes("5-pin")), "search regression: '5-pin' must not fuzzy-match 9-pin-only cameras");

if (errors.length > 0) {
  console.error(`Validation failed with ${errors.length} error(s):\n- ${errors.join("\n- ")}`);
  process.exit(1);
}

console.log(`OK: ${camFile.cameras.length} cameras, ${Object.keys(brandFile.brands).length} brand profiles, ${cableRules.length} cable rules, search checks passed.`);
