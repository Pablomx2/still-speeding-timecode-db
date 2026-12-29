import { indexCamera, filterCameras } from "./search.js";
import {
  slugify,
  getFpsNote,
  createCableResolver,
  createTCSettingsResolver,
  createRigStore,
} from "./planner.js";
import { escHtml, buildRigPDFHtml } from "./pdf.js";

const ICON = {
  clock: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  mic: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>',
  search: '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
  close: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
  film: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="2" ry="2"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="2" y1="7" x2="7" y2="7"/><line x1="2" y1="17" x2="7" y2="17"/><line x1="17" y1="7" x2="22" y2="7"/><line x1="17" y1="17" x2="22" y2="17"/></svg>',
};

const collator = new Intl.Collator(undefined, { sensitivity: "base" });

const imgQuery = (cam) => {
  const model = cam.model
    .split("/")[0]
    .replace(/\[.*?\]|\(.*?\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return `${cam.brand} ${model} camera body`;
};

const thumbUrl = (cam, w, h) =>
  `https://tse2.mm.bing.net/th?q=${encodeURIComponent(imgQuery(cam))}&w=${w}&h=${h}&c=7&rs=1&p=0`;

async function init() {
  const [camRes, brandRes, cableRes] = await Promise.all([
    fetch("./data/cameras.json"),
    fetch("./data/brands.json"),
    fetch("./data/cables.json"),
  ]);

  if (!camRes.ok || !brandRes.ok || !cableRes.ok) {
    throw new Error("Failed to load database files.");
  }

  const [{ verified, cameras: rawCameras }, brandConfig, cableRules] = await Promise.all([
    camRes.json(),
    brandRes.json(),
    cableRes.json(),
  ]);

  const cameras = rawCameras
    .map((c) => indexCamera({ ...c, id: c.id || slugify(c.brand, c.model) }))
    .sort((a, b) => collator.compare(a.brand, b.brand) || collator.compare(a.model, b.model));

  const byId = new Map(cameras.map((c) => [c.id, c]));
  const getTCCable = createCableResolver(cableRules);
  const getTCSettings = createTCSettingsResolver(brandConfig);
  const rig = createRigStore(byId);

  // DOM refs
  const grid = document.getElementById("cameraGrid");
  const searchInput = document.getElementById("searchInput");
  const brandFilter = document.getElementById("brandFilter");
  const countDisplay = document.getElementById("statsCounter");
  const noResults = document.getElementById("noResults");
  const toastArea = document.getElementById("toastArea");
  const cameraModal = document.getElementById("cameraModal");
  const modalContent = document.getElementById("modalContent");
  const plannerModal = document.getElementById("plannerModal");
  const plannerBadge = document.getElementById("plannerBadge");
  const plannerListModal = document.getElementById("plannerListModal");
  const tcPortList = document.getElementById("tcPortList");

  document.getElementById("verifiedNote").textContent = `Last checked ${verified}.`;

  // Brand filter options
  [...new Set(cameras.map((c) => c.brand))].sort(collator.compare).forEach((brand) => {
    const opt = document.createElement("option");
    opt.value = brand;
    opt.textContent = brand;
    brandFilter.appendChild(opt);
  });

  // Production metadata fields persisted in localStorage
  const planFields = ["planProject", "planMixer", "planFps"].map((id) => document.getElementById(id));
  planFields.forEach((el) => {
    try { el.value = localStorage.getItem("ssdb:" + el.id) || ""; } catch (_) {}
    el.addEventListener("input", () => {
      try { localStorage.setItem("ssdb:" + el.id, el.value); } catch (_) {}
    });
  });

  // ------------------------------------------------------------------
  // Pre-build reusable card DOM nodes once (prevents image re-fetches)
  // ------------------------------------------------------------------
  const cardNodes = new Map();
  const rigButtons = new Map();

  function buildCardNode(cam) {
    const inRig = rig.has(cam.id);
    const fpsNote = getFpsNote(cam);
    const searchLink = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${cam.brand} ${cam.model} camera`)}`;

    const card = document.createElement("article");
    card.className = "camera-card";
    card.dataset.id = cam.id;
    card.innerHTML = `
      <div class="card-media">
        <div class="card-fallback">
          <div class="card-monogram">${escHtml(cam.brand.charAt(0))}</div>
          <span class="card-watermark">${escHtml(cam.brand.toUpperCase())}</span>
        </div>
        <img class="card-thumb"
             src="${thumbUrl(cam, 400, 300)}"
             alt="${escHtml(`${cam.brand} ${cam.model}`)}"
             referrerpolicy="no-referrer"
             loading="lazy"
             decoding="async">
        <div class="card-actions">
          <button type="button" data-action="rig" data-id="${escHtml(cam.id)}" class="rig-btn${inRig ? " is-on" : ""}" title="${inRig ? "Remove from Master Rig Plan" : "Add to Master Rig Plan"}">${inRig ? "- Rig" : "+ Rig"}</button>
          <a href="${searchLink}" target="_blank" rel="noopener noreferrer" data-action="link" class="icon-btn-sm" title="Search manually on Google">${ICON.search}</a>
        </div>
      </div>
      <div class="card-body">
        <div>
          <span class="brand-pill">${escHtml(cam.brand)}</span>
          <h3 class="card-model truncate">${escHtml(cam.model)}</h3>
        </div>
        <div class="card-specs">
          <div class="spec-row">
            <div class="spec-icon">${ICON.clock}</div>
            <div class="spec-text">
              <p class="spec-label">Timecode</p>
              <p class="spec-val truncate" title="${escHtml(cam.tc)}">${escHtml(cam.tc)}</p>
            </div>
          </div>
          <div class="spec-row">
            <div class="spec-icon">${ICON.mic}</div>
            <div class="spec-text">
              <p class="spec-label">Audio Input</p>
              <p class="spec-val truncate" title="${escHtml(cam.audio)}">${escHtml(cam.audio)}</p>
            </div>
          </div>
          <div class="spec-row">
            <div class="spec-icon">${ICON.film}</div>
            <div class="spec-text">
              <p class="spec-label">Frame Rates</p>
              <p class="spec-val truncate" title="${escHtml(cam.fps || "—")}">${escHtml(cam.fps || "—")}</p>
              ${fpsNote ? `<p class="spec-warn truncate">⚠ ${escHtml(fpsNote)}</p>` : ""}
            </div>
          </div>
        </div>
      </div>`;

    const img = card.querySelector(".card-thumb");
    const fallback = card.querySelector(".card-fallback");
    img.addEventListener("load", () => {
      img.style.opacity = "1";
      fallback.style.display = "none";
    });
    img.addEventListener("error", () => img.remove());

    rigButtons.set(cam.id, card.querySelector('[data-action="rig"]'));
    return card;
  }

  for (const cam of cameras) {
    cardNodes.set(cam.id, buildCardNode(cam));
  }

  function syncRigButton(id) {
    const btn = rigButtons.get(id);
    if (!btn) return;
    const inRig = rig.has(id);
    btn.classList.toggle("is-on", inRig);
    btn.textContent = inRig ? "- Rig" : "+ Rig";
    btn.title = inRig ? "Remove from Master Rig Plan" : "Add to Master Rig Plan";
  }

  // ------------------------------------------------------------------
  // Toasts (with leak-free listener cleanup)
  // ------------------------------------------------------------------
  function showToast(message, type = "info") {
    const toast = document.createElement("div");
    toast.className = `toast${type === "error" ? " toast--error" : ""}`;
    toast.textContent = message;
    toastArea.appendChild(toast);
    setTimeout(() => {
      toast.classList.add("toast--leaving");
      setTimeout(() => toast.remove(), 350);
    }, 3000);
  }

  function showRigToast(cam) {
    const toast = document.createElement("div");
    toast.className = "toast toast--rig";
    toast.innerHTML = `
      <div class="toast-rig-head">
        <div style="min-width:0">
          <p class="toast-rig-title">Added to rig plan</p>
          <p class="toast-rig-sub truncate">${escHtml(`${cam.brand} ${cam.model}`)}</p>
        </div>
        <button type="button" data-act="close" class="btn-remove" aria-label="Dismiss">${ICON.close}</button>
      </div>
      <div class="toast-rig-foot">
        <span class="toast-rig-qty-label">Quantity</span>
        <div class="qty-stepper">
          <button type="button" data-act="dec" class="qty-btn" aria-label="Decrease quantity">−</button>
          <span data-qty-for="${escHtml(cam.id)}" class="qty-val mono">${rig.getQty(cam.id)}</span>
          <button type="button" data-act="inc" class="qty-btn" aria-label="Increase quantity">+</button>
        </div>
      </div>`;
    toastArea.appendChild(toast);

    requestAnimationFrame(() => requestAnimationFrame(() => toast.classList.add("is-visible")));

    let timer;
    let dismissed = false;

    const cleanupListeners = () => {
      document.removeEventListener("click", outsideHandler, true);
      document.removeEventListener("keydown", outsideHandler, true);
      document.removeEventListener("scroll", outsideHandler, true);
    };

    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      clearTimeout(timer);
      cleanupListeners();
      toast.classList.remove("is-visible");
      toast.classList.add("toast--leaving");
      setTimeout(() => toast.remove(), 460);
    };

    const outsideHandler = (e) => {
      if (!toast.contains(e.target)) {
        cleanupListeners();
        clearTimeout(timer);
        timer = setTimeout(dismiss, 250);
      }
    };

    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(dismiss, 5000);
    };
    arm();

    toast.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === "close") { dismiss(); return; }
      const cur = rig.getQty(cam.id);
      if (act === "inc") setRigQty(cam.id, cur + 1);
      else if (act === "dec") setRigQty(cam.id, cur - 1);
      arm();
      e.stopPropagation();
    });

    setTimeout(() => {
      if (dismissed) return;
      document.addEventListener("click", outsideHandler, true);
      document.addEventListener("keydown", outsideHandler, true);
      document.addEventListener("scroll", outsideHandler, true);
    }, 0);
  }

  // ------------------------------------------------------------------
  // Rig Planner UI
  // ------------------------------------------------------------------
  function updatePlannerUI() {
    plannerBadge.textContent = rig.totalUnits();
    const entries = rig.list();

    if (entries.length === 0) {
      plannerListModal.innerHTML = `<span class="planner-empty">No cameras added to your rig. Click "+ Rig" on a camera card.</span>`;
      tcPortList.innerHTML = `<span class="planner-empty">Port list will auto-generate.</span>`;
      return;
    }

    plannerListModal.innerHTML = entries
      .map(({ cam, qty }) => `
        <div class="planner-row">
          <div class="planner-row-info">
            <span class="brand-pill" style="flex-shrink:0">${escHtml(cam.brand)}</span>
            <span class="truncate">${escHtml(cam.model)}</span>
          </div>
          <div class="planner-row-controls">
            <div class="qty-stepper" title="Quantity in rig">
              <button type="button" data-action="qty-dec" data-id="${escHtml(cam.id)}" class="qty-btn">−</button>
              <span class="qty-val mono">${qty}</span>
              <button type="button" data-action="qty-inc" data-id="${escHtml(cam.id)}" class="qty-btn">+</button>
            </div>
            <button type="button" data-action="planner-remove" data-id="${escHtml(cam.id)}" class="btn-remove" title="Remove camera">${ICON.close}</button>
          </div>
        </div>`)
      .join("");

    const ports = rig.portSummary();
    tcPortList.innerHTML = Object.entries(ports)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([port, cams]) => {
        const total = cams.reduce((s, c) => s + c.qty, 0);
        const usedBy = cams.map((c) => (c.qty > 1 ? `${c.name} (x${c.qty})` : c.name)).join(", ");
        return `
          <div class="port-row">
            <div class="port-head">
              <span class="port-name">${escHtml(port)}</span>
              <span class="port-qty">×${total}</span>
            </div>
            <div class="port-cable">${escHtml(getTCCable(port).cable)}</div>
            <div class="port-cams">${escHtml(usedBy)}</div>
          </div>`;
      })
      .join("");
  }

  function toggleRig(id) {
    const cam = byId.get(id);
    if (!cam) return;
    if (rig.has(id)) {
      rig.remove(id);
      showToast(`Removed ${cam.brand} ${cam.model} from rig plan.`);
    } else {
      rig.add(id);
      showRigToast(cam);
    }
    updatePlannerUI();
    syncRigButton(id);
  }

  function setRigQty(id, qty) {
    if (!rig.has(id)) return;
    rig.setQty(id, qty);
    updatePlannerUI();
    const q = rig.getQty(id);
    const toastDisp = document.querySelector(`[data-qty-for="${CSS.escape(id)}"]`);
    if (toastDisp) toastDisp.textContent = q;
  }

  function removeFromPlanner(id) {
    if (!rig.remove(id)) return;
    updatePlannerUI();
    syncRigButton(id);
  }

  function clearPlanner() {
    const removedIds = rig.clear();
    removedIds.forEach(syncRigButton);
    updatePlannerUI();
    closePlannerModal();
  }

  // ------------------------------------------------------------------
  // Modals
  // ------------------------------------------------------------------
  function openPlannerModal() {
    plannerModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closePlannerModal() {
    plannerModal.classList.add("hidden");
    if (cameraModal.classList.contains("hidden")) {
      document.body.style.overflow = "";
    }
  }

  function modalRigSection(id) {
    const inRig = rig.has(id);
    const qty = rig.getQty(id);
    return `
      <div id="modal-rig-section" class="modal-rig-bar">
        <div>
          <p class="modal-rig-label">Rig Plan</p>
          <p class="modal-rig-status">${inRig ? `In rig — qty <span class="mono" style="color:#fff;font-weight:700">${qty}</span>` : "Not in current rig"}</p>
        </div>
        <div class="planner-row-controls">
          ${inRig ? `
            <div class="qty-stepper">
              <button type="button" data-modal-action="qty-dec" data-id="${escHtml(id)}" class="qty-btn">−</button>
              <span class="qty-val mono">${qty}</span>
              <button type="button" data-modal-action="qty-inc" data-id="${escHtml(id)}" class="qty-btn">+</button>
            </div>
            <button type="button" data-modal-action="remove" data-id="${escHtml(id)}" class="btn-outline-danger">Remove</button>
          ` : `
            <button type="button" data-modal-action="add" data-id="${escHtml(id)}" class="btn-solid-sm">+ Add to Rig</button>
          `}
        </div>
      </div>`;
  }

  function openCameraModal(id) {
    const cam = byId.get(id);
    if (!cam) return;
    const tc = getTCSettings(cam);
    const fpsNote = getFpsNote(cam);

    modalContent.innerHTML = `
      <div class="modal-hero">
        <img class="modal-hero-img" src="${thumbUrl(cam, 800, 400)}" referrerpolicy="no-referrer" decoding="async" alt="">
        <div class="modal-hero-grad"></div>
        <div class="modal-hero-text">
          <span class="modal-hero-brand">${escHtml(cam.brand)}</span>
          <h2 class="modal-hero-title">${escHtml(cam.model)}</h2>
        </div>
      </div>
      <div class="modal-body">
        <h3 class="section-heading">Preferred TC Settings</h3>
        <div class="tc-grid">
          <div class="tc-box">
            <p class="tc-box-label">Run Mode</p>
            <p class="tc-box-val mono">${escHtml(tc.run)}</p>
          </div>
          <div class="tc-box">
            <p class="tc-box-label">Regen / Make</p>
            <p class="tc-box-val mono">${escHtml(tc.regen)}</p>
          </div>
          <div class="tc-box tc-box--full">
            <p class="tc-box-label">Sync Mode</p>
            <p class="tc-box-val mono">${escHtml(tc.sync)}</p>
          </div>
        </div>
        <h3 class="section-heading">Hardware I/O</h3>
        <div class="io-list">
          <div class="io-item">
            <div class="io-icon">${ICON.clock}</div>
            <div>
              <p class="io-label">Timecode Input</p>
              <p class="io-val">${escHtml(cam.tc)}</p>
            </div>
          </div>
          <div class="io-item">
            <div class="io-icon">${ICON.mic}</div>
            <div>
              <p class="io-label">Audio Input</p>
              <p class="io-val">${escHtml(cam.audio)}</p>
            </div>
          </div>
        </div>
        <div class="note-box">
          <p class="note-title">Mixer Note</p>
          <p class="note-body">${escHtml(tc.note)}</p>
        </div>
        <h3 class="section-heading">Frame Rates</h3>
        <p class="fps-line mono">${escHtml(cam.fps || "—")}</p>
        ${fpsNote ? `<div class="fps-alert">⚠ ${escHtml(fpsNote)}</div>` : ""}
      </div>
      ${modalRigSection(cam.id)}`;

    const heroImg = modalContent.querySelector(".modal-hero-img");
    heroImg.addEventListener("load", () => { heroImg.style.opacity = "0.85"; });
    heroImg.addEventListener("error", () => heroImg.remove());

    cameraModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeCameraModal() {
    cameraModal.classList.add("hidden");
    if (plannerModal.classList.contains("hidden")) {
      document.body.style.overflow = "";
    }
  }

  // ------------------------------------------------------------------
  // Render (reuses existing DOM nodes — no image re-fetching)
  // ------------------------------------------------------------------
  function render() {
    const filtered = filterCameras(cameras, searchInput.value.trim(), brandFilter.value);
    countDisplay.innerHTML = `<span class="pulse-dot"></span> DB: ${filtered.length} MODELS`;

    if (filtered.length === 0) {
      grid.replaceChildren();
      noResults.classList.remove("hidden");
      return;
    }

    noResults.classList.add("hidden");
    const frag = document.createDocumentFragment();
    for (const cam of filtered) {
      frag.appendChild(cardNodes.get(cam.id));
    }
    grid.replaceChildren(frag);
  }

  function downloadRigPDF() {
    if (rig.list().length === 0) {
      showToast("No cameras in rig plan.", "error");
      return;
    }
    const w = window.open("", "_blank");
    if (!w) {
      showToast("Pop-up blocked — allow pop-ups and try again.", "error");
      return;
    }
    const [project, mixer, projectFps] = planFields.map((el) => el.value.trim());
    w.document.write(
      buildRigPDFHtml({ rig, project, mixer, projectFps, verified, getTCCable, getTCSettings })
    );
    w.document.close();
  }

  // ------------------------------------------------------------------
  // Event bindings
  // ------------------------------------------------------------------
  grid.addEventListener("click", (e) => {
    const rigBtn = e.target.closest('[data-action="rig"]');
    if (rigBtn) { e.stopPropagation(); toggleRig(rigBtn.dataset.id); return; }
    if (e.target.closest('[data-action="link"]')) return;
    const card = e.target.closest("[data-id]");
    if (card) openCameraModal(card.dataset.id);
  });

  plannerListModal.addEventListener("click", (e) => {
    const rm = e.target.closest('[data-action="planner-remove"]');
    if (rm) { removeFromPlanner(rm.dataset.id); return; }
    const inc = e.target.closest('[data-action="qty-inc"]');
    if (inc) { setRigQty(inc.dataset.id, rig.getQty(inc.dataset.id) + 1); return; }
    const dec = e.target.closest('[data-action="qty-dec"]');
    if (dec) { setRigQty(dec.dataset.id, rig.getQty(dec.dataset.id) - 1); }
  });

  modalContent.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-modal-action]");
    if (!btn) return;
    const id = btn.dataset.id;
    const act = btn.dataset.modalAction;
    if (act === "add") {
      rig.add(id);
      showRigToast(byId.get(id));
    } else if (act === "remove") {
      removeFromPlanner(id);
    } else if (act === "qty-inc") {
      setRigQty(id, rig.getQty(id) + 1);
    } else if (act === "qty-dec") {
      setRigQty(id, rig.getQty(id) - 1);
    }
    const section = document.getElementById("modal-rig-section");
    if (section) {
      const tmp = document.createElement("div");
      tmp.innerHTML = modalRigSection(id);
      section.replaceWith(tmp.firstElementChild);
    }
    updatePlannerUI();
    syncRigButton(id);
  });

  document.getElementById("openPlannerBtn").addEventListener("click", openPlannerModal);
  document.getElementById("closePlannerBtn").addEventListener("click", closePlannerModal);
  document.getElementById("clearPlannerBtn").addEventListener("click", clearPlanner);
  document.getElementById("downloadPdfBtn").addEventListener("click", downloadRigPDF);
  document.getElementById("closeCameraModalBtn").addEventListener("click", closeCameraModal);
  document.getElementById("resetFiltersBtn").addEventListener("click", () => {
    searchInput.value = "";
    brandFilter.value = "All";
    render();
  });

  cameraModal.addEventListener("click", (e) => { if (e.target === cameraModal) closeCameraModal(); });
  plannerModal.addEventListener("click", (e) => { if (e.target === plannerModal) closePlannerModal(); });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeCameraModal();
      closePlannerModal();
    }
  });

  let searchTimer;
  searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(render, 100);
  });
  brandFilter.addEventListener("change", render);

  // Initial render
  render();
  updatePlannerUI();

  // Register Service Worker for offline PWA support
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

init().catch((err) => {
  console.error(err);
  const grid = document.getElementById("cameraGrid");
  if (grid) {
    grid.innerHTML = `<p style="color:#f87171;padding:2rem;grid-column:1/-1;text-align:center;">Unable to load camera database. If opening locally, serve via a local web server (e.g. <code>python3 -m http.server</code>).</p>`;
  }
});
