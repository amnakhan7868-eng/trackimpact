// Vercel serverless function: GET /api/live
// Pulls current Pakistan notices server-side (no CORS problems) from:
//  1. World Bank Procurement Notices API (official, open, no key)
//  2. PPRA EPMS public tender list (HTML page, parsed; best effort)
// Returns normalised items in the same shape as feed.json. Failures are reported per source.
const UA = "ImpactTrackHub/1.0 (open tender aggregator)";
const MON = {Jan:1,Feb:2,Mar:3,Apr:4,May:5,Jun:6,Jul:7,Aug:8,Sep:9,Oct:10,Nov:11,Dec:12};
const pad = n => String(n).padStart(2, "0");
const todayISO = (off = 0) => new Date(Date.now() + off * 864e5).toISOString().slice(0, 10);

function sector(s) {
  s = (s || "").toLowerCase();
  const m = [["Health", /health|nutrition|hospital|medic|immuniz|clinic/], ["Education", /school|educat|universit|learning|scholar|hec\b/],
    ["Water & agriculture", /water|irrigat|agricultur|flood|crop|livestock/], ["Energy", /energy|power|solar|electric|hydro|grid/],
    ["Social protection", /social protection|cash transfer|bisp|poverty/], ["Transport", /road|rail|highway|motorway|transport/],
    ["Governance", /governance|procurement|audit|public finance|institution/], ["Information technology", /\bict\b|software|digital|\bit\b|cyber/]];
  for (const [k, re] of m) if (re.test(s)) return k;
  return "Other";
}
async function get(url, accept) {
  const r = await fetch(url, { headers: { "user-agent": UA, accept }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r;
}

// ---- World Bank ----
function normWB(n) {
  const sub = String(n.submission_date || n.deadline_date || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sub) || !n.id) return null;
  if (/cancel/i.test(n.notice_status || "")) return null;
  const type = n.notice_type || "";
  const cat = /expression of interest/i.test(type) ? "EOI" : /proposal/i.test(type) ? "RFP" : /quotation/i.test(type) ? "RFQ" : "Tender";
  const desc = (n.bid_description || n.title || type || "World Bank notice").trim();
  return {
    id: "wb-" + n.id, t: desc + (n.project_id ? " (" + n.project_id + ")" : ""),
    pub: n.contact_organization || n.project_name || "World Bank-financed project", donor: "World Bank", cat,
    sec: sector(desc + " " + (n.project_name || "")), cs: ["Pakistan"], val: null,
    dd: sub, pd: String(n.noticedate || "").slice(0, 10) || undefined,
    dn: (sub + " " + (n.deadline_time || "")).trim() + " (World Bank API)", certs: [], docs: [],
    src: "https://projects.worldbank.org/en/projects-operations/procurement-detail/" + n.id,
    v: 1, el: [type, n.procurement_method_name].filter(Boolean).join("; ") || "As listed on the notice"
  };
}
async function wb(debug) {
  const url = "https://search.worldbank.org/api/v2/procnotices?format=json&rows=100&os=0&project_ctry_name=Pakistan&srt=" + encodeURIComponent("noticedate desc,id asc");
  const j = await (await get(url, "application/json")).json();
  let arr = j.procnotices || j.notices || [];
  if (!Array.isArray(arr)) arr = Object.values(arr);
  const cutoff = todayISO(-3);
  const items = arr.filter(n => !n.project_ctry_name || /pakistan/i.test(n.project_ctry_name)).map(normWB).filter(x => x && x.dd >= cutoff);
  return { items, raw: debug ? arr.slice(0, 2) : undefined, total: arr.length };
}

// ---- PPRA EPMS ----
const text = h => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")
  .replace(/&amp;|&#38;/g, "&").replace(/&nbsp;/g, " ").replace(/&#039;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
function dparse(s) { const m = /([A-Z][a-z]{2}) (\d{1,2}), (\d{4})/.exec(s || ""); return m && MON[m[1]] ? `${m[3]}-${pad(MON[m[1]])}-${pad(m[2])}` : null; }
function parsePPRA(html) {
  const t = text(html), ids = [...t.matchAll(/\b((?:TS|FW)\d{10}E)\b/g)];
  const seen = new Set(), out = [];
  ids.forEach((m, i) => {
    if (seen.has(m[1])) return; seen.add(m[1]);
    const next = ids.slice(i + 1).find(x => x[1] !== m[1]);
    const block = t.slice(m.index + m[1].length, next ? next.index : undefined);
    const pm = /Published(?: Corrigendum)?\s+([A-Z][a-z]{2} \d{1,2}, \d{4})\s+([A-Z][a-z]{2} \d{1,2}, \d{4})\s+(\d{1,2}:\d{2} [AP]M)/.exec(block);
    if (!pm || /\bCancelled\b/.test(block.slice(0, pm.index + 400))) return;
    let title = block.slice(0, pm.index).replace(/^\s*(Procurement|Framework Agreement|Disposal)\s+/i, "").trim().slice(0, 170);
    const org = (/Organization\s+(.+?)\s+(?:Tender Type|[A-Z][a-z]+ - Pakistan)/.exec(block) || [])[1];
    out.push({
      id: "ppra-" + m[1], t: title || "PPRA tender " + m[1], pub: (org || "Public sector organisation, Pakistan").slice(0, 110),
      donor: "Government of Pakistan (PPRA)", cat: "EOI", sec: sector(title + " " + (org || "")), cs: ["Pakistan"], val: null,
      dd: dparse(pm[2]), pd: dparse(pm[1]), dn: pm[2] + ", " + pm[3] + " PKT", certs: [], docs: [],
      src: "https://epms.ppra.gov.pk/public/tenders/tender-details/" + m[1], v: 1, el: "As listed on the notice"
    });
  });
  return out.filter(x => x.dd && x.dd >= todayISO(-3));
}
async function ppra() {
  const urls = ["https://epms.ppra.gov.pk/public/tenders/active-tenders?tender_type=4", "https://epms.ppra.gov.pk/public/tenders/active-tenders?tender_type=3"];
  const pages = await Promise.all(urls.map(async u => { try { return parsePPRA(await (await get(u, "text/html")).text()); } catch (e) { return []; } }));
  const items = [...new Map(pages.flat().map(x => [x.id, x])).values()];
  return { items };
}

async function run(debug) {
  const status = {}, items = [], extra = {};
  const jobs = { worldbank: () => wb(debug), ppra };
  await Promise.all(Object.entries(jobs).map(async ([k, fn]) => {
    try { const r = await fn(); items.push(...r.items); status[k] = { ok: true, count: r.items.length }; if (r.raw) extra[k + "_sample"] = r.raw; }
    catch (e) { status[k] = { ok: false, error: String(e.message || e) }; }
  }));
  return { updated: new Date().toISOString(), status, items, ...extra };
}
module.exports = async (req, res) => {
  const debug = /[?&]debug=1/.test(req.url || "");
  const out = await run(debug);
  res.setHeader("Cache-Control", debug ? "no-store" : "s-maxage=1800, stale-while-revalidate=3600");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.status(200).send(JSON.stringify(out));
};
module.exports.parsePPRA = parsePPRA; module.exports.normWB = normWB;
