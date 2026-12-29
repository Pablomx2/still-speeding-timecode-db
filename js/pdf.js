// Landscape print / PDF rig sheet generator.
import { BASE_RATES, cameraRates, getFpsNote } from "./planner.js";

export function escHtml(s) {
  return String(s).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

export function buildRigPDFHtml({ rig, project, mixer, projectFps, verified, getTCCable, getTCSettings }) {
  const entries = rig.list();
  const totalUnits = rig.totalUnits();
  const date = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  const ports = rig.portSummary();
  const camName = (cam) => `${cam.brand} ${cam.model}`;

  const rigRates = entries.map(({ cam }) => cameraRates(cam));
  const commonRates = BASE_RATES.filter((r) => rigRates.every((set) => set.has(r)));
  const projectBase = projectFps.replace(/\s*DF$/, "");

  const wiredUnits = entries.reduce((sum, { cam, qty }) => {
    const { kind } = getTCCable(cam.tc);
    return sum + (kind === "wired" || kind === "audio" ? qty : 0);
  }, 0);

  const warnings = [];
  const listOf = (cams) => cams.map((c) => escHtml(camName(c))).join(", ");
  const camsOnly = entries.map((e) => e.cam);
  const byKind = (kind) => camsOnly.filter((c) => getTCCable(c.tc).kind === kind);

  if (projectBase) {
    const unsupported = camsOnly.filter((c) => !cameraRates(c).has(projectBase));
    if (unsupported.length) {
      warnings.push(`<strong>Project rate ${escHtml(projectFps)} not supported by:</strong> ${listOf(unsupported)}.`);
    }
  }
  if (commonRates.length === 0) {
    warnings.push("<strong>No frame rate is shared by every camera.</strong> Split the rig or plan a conversion in post.");
  }
  const pulldown = camsOnly.filter((c) => c.pulldown24);
  if (pulldown.length) {
    warnings.push(`<strong>"24p" is really 23.976 on:</strong> ${listOf(pulldown)}. Run their TC boxes at 23.98, not 24.`);
  }
  const noTc = byKind("none");
  if (noTc.length) {
    warnings.push(`<strong>No timecode input:</strong> ${listOf(noTc)}. Slate every take or sync by waveform.`);
  }
  const audioTc = byKind("audio");
  if (audioTc.length) {
    warnings.push(`<strong>LTC uses an audio input on:</strong> ${listOf(audioTc)}. That channel can't carry production sound.`);
  }
  const wireless = byKind("wireless");
  if (wireless.length) {
    warnings.push(`<strong>Wireless sync:</strong> ${listOf(wireless)}. Pair and confirm lock before roll; re-check after battery swaps.`);
  }

  const cameraRows = entries
    .map(({ cam, qty }, i) => {
      const tc = getTCSettings(cam);
      const fpsNote = getFpsNote(cam);
      return `<tr>
        <td class="num">${i + 1}</td>
        <td><div class="brand">${escHtml(cam.brand)}</div><div class="model">${escHtml(cam.model)}</div></td>
        <td class="c qty">${qty}</td>
        <td><strong>${escHtml(cam.tc)}</strong></td>
        <td>${escHtml(cam.audio)}</td>
        <td class="small">${escHtml(cam.fps || "—")}${fpsNote ? `<div class="flag">${cam.pulldown24 ? "24p = 23.976" : escHtml(fpsNote)}</div>` : ""}</td>
        <td class="small">${escHtml(tc.run)}<br>${escHtml(tc.sync)} · ${escHtml(tc.regen)}</td>
      </tr>`;
    })
    .join("");

  const cableRows = Object.entries(ports)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([port, cameras]) => {
      const total = cameras.reduce((s, c) => s + c.qty, 0);
      const { cable, kind } = getTCCable(port);
      const names = cameras.map((c) => (c.qty > 1 ? `${escHtml(c.name)} ×${c.qty}` : escHtml(c.name))).join(", ");
      return `<tr${kind === "none" ? ' class="muted"' : ""}>
        <td class="c"><span class="box"></span></td>
        <td><strong>${escHtml(port)}</strong></td>
        <td>${escHtml(cable)}</td>
        <td class="c qty">${kind === "none" ? "—" : total}</td>
        <td class="small">${names}</td>
      </tr>`;
    })
    .join("");

  const seenBrands = new Set();
  const noteRows = [];
  for (const cam of camsOnly) {
    const key = cam.tcSettings ? `${cam.brand} ${cam.model}` : cam.brand;
    if (seenBrands.has(key)) continue;
    seenBrands.add(key);
    const tc = getTCSettings(cam);
    noteRows.push(`<div class="note"><div class="note-brand">${escHtml(key)}</div><div>${escHtml(tc.note)}</div></div>`);
  }

  const meta = (label, value) =>
    `<div class="meta-row"><span>${label}</span><strong>${value ? escHtml(value) : '<span class="blank"></span>'}</strong></div>`;

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<title>${escHtml(project ? `${project} — Rig Plan` : "Still Speeding LLC — Rig Plan")}</title>
<style>
  @page { size: landscape; margin: 12mm 12mm 14mm; }
  @page { @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8px -apple-system, 'Helvetica Neue', Arial, sans-serif; color: #888; } }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif; font-size: 10px; color: #111; background: #fff; line-height: 1.4; }
  .page { max-width: 1100px; margin: 0 auto; }
  .toolbar { position: sticky; top: 0; display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 16px; margin-bottom: 20px; background: #111; color: #fff; font-size: 12px; }
  .toolbar button { font: inherit; font-weight: 700; background: #fff; color: #000; border: 0; border-radius: 6px; padding: 7px 14px; cursor: pointer; }
  @media print { .toolbar { display: none; } }
  @media screen { body { padding: 0 16px 32px; background: #f4f4f5; } .page { background: #fff; padding: 28px; box-shadow: 0 1px 4px rgba(0,0,0,.12); } }
  header { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; padding-bottom: 12px; border-bottom: 2.5px solid #000; }
  .brandmark { display: flex; align-items: center; gap: 10px; }
  .logo { width: 34px; height: 34px; border-radius: 8px; background: #000; display: flex; align-items: center; justify-content: center; }
  h1 { font-size: 19px; font-weight: 800; letter-spacing: -0.4px; line-height: 1.1; }
  .sub { font-size: 8.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.6px; color: #666; margin-top: 3px; }
  .meta { min-width: 260px; }
  .meta-row { display: flex; justify-content: space-between; gap: 16px; padding: 2px 0; border-bottom: 1px solid #eee; font-size: 9.5px; }
  .meta-row span { color: #777; text-transform: uppercase; letter-spacing: 0.8px; font-size: 8px; font-weight: 700; padding-top: 1px; }
  .blank { display: inline-block; width: 140px; border-bottom: 1px solid #999; height: 11px; }
  .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 14px 0; }
  .stat { border: 1px solid #ddd; border-radius: 6px; padding: 8px 10px; }
  .stat .k { font-size: 7.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; color: #777; }
  .stat .v { font-size: 17px; font-weight: 800; margin-top: 2px; }
  .stat .v.sm { font-size: 11px; font-weight: 700; line-height: 1.35; margin-top: 4px; }
  .warn { border: 1px solid #e3b341; background: #fff8e6; border-radius: 6px; padding: 8px 12px; margin-bottom: 14px; }
  .warn h2 { color: #8a5a00; margin-bottom: 4px; }
  .warn li { margin: 2px 0 2px 14px; }
  section { margin-bottom: 16px; }
  h2 { font-size: 8.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 1.5px; color: #444; margin-bottom: 6px; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th { text-align: left; font-size: 7.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #fff; background: #111; padding: 5px 7px; }
  td { padding: 5px 7px; border-bottom: 1px solid #e4e4e4; vertical-align: top; }
  tbody tr:nth-child(even) td { background: #fafafa; }
  .c { text-align: center; }
  .num { color: #999; width: 22px; }
  .qty { font-weight: 800; font-size: 11px; }
  .brand { font-size: 7.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; color: #777; }
  .model { font-weight: 700; font-size: 10.5px; }
  .small { font-size: 8.5px; color: #444; }
  .flag { display: inline-block; margin-top: 2px; font-size: 7.5px; font-weight: 700; color: #8a5a00; background: #fff1cc; border-radius: 3px; padding: 0 4px; }
  .box { display: inline-block; width: 10px; height: 10px; border: 1.2px solid #000; border-radius: 2px; }
  tr.muted td { color: #999; }
  .notes { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px 14px; }
  .note { border-left: 2px solid #000; padding: 2px 0 2px 8px; break-inside: avoid; }
  .note-brand { font-weight: 800; font-size: 9px; text-transform: uppercase; letter-spacing: 0.8px; }
  .signoff { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; margin-top: 22px; break-inside: avoid; }
  .signoff div { border-top: 1px solid #000; padding-top: 3px; font-size: 8px; text-transform: uppercase; letter-spacing: 1px; color: #666; font-weight: 700; }
  footer { margin-top: 16px; padding-top: 6px; border-top: 1px solid #ddd; font-size: 8px; color: #888; display: flex; justify-content: space-between; }
</style>
</head><body>
<div class="toolbar"><span>Rig plan ready. In the print dialog, choose <strong>Save as PDF</strong>.</span><button onclick="window.print()">Save as PDF / Print</button></div>
<div class="page">
<header>
  <div class="brandmark">
    <div class="logo"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg></div>
    <div>
      <h1>${escHtml(project || "Multi-Cam Rig Plan")}</h1>
      <div class="sub">Still Speeding LLC · Timecode &amp; Audio Rig Plan</div>
    </div>
  </div>
  <div class="meta">
    ${meta("Date", date)}
    ${meta("Prepared by", mixer)}
    ${meta("Project rate", projectFps)}
  </div>
</header>

<div class="stats">
  <div class="stat"><div class="k">Camera models</div><div class="v">${entries.length}</div></div>
  <div class="stat"><div class="k">Total bodies</div><div class="v">${totalUnits}</div></div>
  <div class="stat"><div class="k">TC cables to pull</div><div class="v">${wiredUnits}</div></div>
  <div class="stat"><div class="k">Rates every camera shares</div><div class="v sm">${commonRates.length ? commonRates.join(" · ") : "None"}</div></div>
</div>

${warnings.length ? `<div class="warn"><h2>Check before roll</h2><ul>${warnings.map((w) => `<li>${w}</li>`).join("")}</ul></div>` : ""}

<section>
  <h2>Cameras</h2>
  <table>
    <thead><tr><th>#</th><th>Camera</th><th class="c">Qty</th><th>TC Input</th><th>Audio Input</th><th>Frame Rates</th><th>TC Run / Sync · Regen</th></tr></thead>
    <tbody>${cameraRows}</tbody>
  </table>
</section>

<section>
  <h2>Timecode Cable Pull List</h2>
  <table>
    <thead><tr><th class="c">✓</th><th>Camera Port</th><th>Suggested Sync Cable</th><th class="c">Qty</th><th>Cameras</th></tr></thead>
    <tbody>${cableRows}</tbody>
  </table>
</section>

<section>
  <h2>Jam-Sync Notes</h2>
  <div class="notes">${noteRows.join("")}</div>
</section>

<div class="signoff"><div>TC jammed &amp; verified by</div><div>Time</div><div>Sound roll / Card</div></div>

<footer>
  <span>Generated by the Still Speeding LLC Camera Audio &amp; Timecode Database · ${escHtml(date)}</span>
  <span>Connector data last checked ${escHtml(verified)} — confirm on the body before the shoot.</span>
</footer>
</div>
<script>window.onload = () => setTimeout(() => window.print(), 300);</script>
</body></html>`;
}
