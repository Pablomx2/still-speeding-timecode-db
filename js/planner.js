// Multi-cam rig state, localStorage persistence, cable lookup, and rate helpers.

export const PULLDOWN_NOTE = "Menu shows '24p' — actual rate is 23.976 (24000/1001)";
export const BASE_RATES = ["23.98", "24", "25", "29.97", "30", "47.95", "48", "50", "59.94", "60"];

const RIG_STORAGE_KEY = "ssdb:rig";

export function slugify(brand, model) {
  return `${brand}-${model}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function getFpsNote(cam) {
  if (cam.fpsNote) return cam.fpsNote;
  return cam.pulldown24 ? PULLDOWN_NOTE : "";
}

export function cameraRates(cam) {
  const fps = cam.fps || "";
  return new Set(
    fps
      .split("·")
      .map((s) => s.trim())
      .filter((s) => BASE_RATES.includes(s))
  );
}

export function createCableResolver(cableRules) {
  const compiled = cableRules.map((r) => ({
    re: new RegExp(r.pattern, "i"),
    cable: r.cable,
    kind: r.kind,
  }));
  return function getTCCable(tc) {
    const hit = compiled.find((r) => r.re.test(tc));
    return hit ? { cable: hit.cable, kind: hit.kind } : { cable: "Check manual", kind: "wired" };
  };
}

export function createTCSettingsResolver(brandConfig) {
  const fallback = brandConfig.default;
  const byBrand = brandConfig.brands || {};
  return function getTCSettings(cam) {
    const base = byBrand[cam.brand] || fallback;
    return cam.tcSettings ? { ...base, ...cam.tcSettings } : base;
  };
}

export function createRigStore(byId) {
  const items = []; // [{ cam, qty }]
  const map = new Map(); // id -> { cam, qty }

  function save() {
    try {
      const payload = items.map(({ cam, qty }) => ({ id: cam.id, qty }));
      localStorage.setItem(RIG_STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {}
  }

  function load() {
    try {
      const raw = localStorage.getItem(RIG_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      for (const entry of parsed) {
        const cam = byId.get(entry.id);
        if (!cam || map.has(cam.id)) continue;
        const qty = Math.max(1, Number(entry.qty) | 0);
        const rec = { cam, qty };
        items.push(rec);
        map.set(cam.id, rec);
      }
    } catch (_) {}
  }

  load();

  return {
    has: (id) => map.has(id),
    getQty: (id) => map.get(id)?.qty || 1,
    list: () => items,
    totalUnits: () => items.reduce((sum, r) => sum + r.qty, 0),
    add(id) {
      const cam = byId.get(id);
      if (!cam || map.has(id)) return false;
      const rec = { cam, qty: 1 };
      items.push(rec);
      map.set(id, rec);
      save();
      return true;
    },
    remove(id) {
      if (!map.has(id)) return false;
      map.delete(id);
      const idx = items.findIndex((r) => r.cam.id === id);
      if (idx > -1) items.splice(idx, 1);
      save();
      return true;
    },
    setQty(id, qty) {
      const rec = map.get(id);
      if (!rec) return;
      rec.qty = Math.max(1, qty | 0);
      save();
    },
    clear() {
      const removedIds = items.map((r) => r.cam.id);
      items.length = 0;
      map.clear();
      save();
      return removedIds;
    },
    portSummary() {
      const ports = {};
      for (const { cam, qty } of items) {
        const port = cam.tc;
        (ports[port] || (ports[port] = [])).push({ name: `${cam.brand} ${cam.model}`, qty });
      }
      return ports;
    },
  };
}
