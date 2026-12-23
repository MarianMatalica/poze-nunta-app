// Descarcarea de pe pagina mirilor, facuta in browserul lor: fisierele vin direct de pe Digi, nu prin server.
// Prinde doar /m/<nunta>/tot.zip si linkurile cu descarca=1. Daca Digi nu se poate citi din browser, cererea merge la server, ca inainte.
importScripts("/arhiva-zip.js");
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (ev) => ev.waitUntil(self.clients.claim()));

const mers = new Map(); // id -> { facute, total, octeti, lipsa, stare: "merge" | "gata" | "oprit" | "eroare" }
// Pagina intreaba din doua in doua secunde; intrebarile tin si serviciul pornit cat dureaza descarcarea.
self.addEventListener("message", (ev) => {
  if (ev.source && ev.data && ev.data.id) ev.source.postMessage({ id: ev.data.id, mers: mers.get(ev.data.id) || null });
});
self.addEventListener("fetch", (ev) => {
  const u = new URL(ev.request.url);
  if (ev.request.method !== "GET" || u.origin !== self.location.origin || u.searchParams.get("server")) return;
  if (/^\/m\/[^/]+\/tot\.zip$/.test(u.pathname)) ev.respondWith(arhiva(u, ev.request));
  else if (/^\/m\/[^/]+\/(foto|video)\/[^/]+$/.test(u.pathname) && u.searchParams.get("descarca")) ev.respondWith(unFisier(u, ev.request));
});

const dispozitie = (nume) => {
  const ascii = nume.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "") || "fisier";
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nume)}`;
};
function flux(gen, opreste) {
  return new ReadableStream({
    async pull(c) {
      try { const p = await gen.next(); if (p.done) c.close(); else c.enqueue(p.value); } catch (e) { c.error(e); }
    },
    async cancel() { opreste(); gen.return().catch(() => {}); },
  }, { highWaterMark: 2 });
}

// Un singur fisier: raspunsul de la Digi trece neatins, doar cu alt antet, asa ca descarcarea continua si daca pagina se inchide.
async function unFisier(u, cerere) {
  let r;
  try { r = await deschide(`${u.pathname}?k=${encodeURIComponent(u.searchParams.get("k") || "")}`, new AbortController().signal); } catch (e) { return fetch(cerere); }
  const lung = r.headers.get("content-length"), H = { "Content-Type": r.headers.get("content-type") || "application/octet-stream", "Content-Disposition": dispozitie(decodeURIComponent(u.pathname.split("/").pop())), "Cache-Control": "no-store" };
  if (lung) H["Content-Length"] = lung;
  return new Response(r.body, { headers: H });
}

async function arhiva(u, cerere) {
  const a = new AbortController(), baza = u.pathname.replace(/tot\.zip$/, ""), k = `?k=${encodeURIComponent(u.searchParams.get("k") || "")}`, id = u.searchParams.get("id") || "-";
  const st = { facute: 0, total: 0, octeti: 0, lipsa: 0, stare: "merge" };
  let d;
  try {
    const r = await fetch(`${baza}lista.json${k}`, { cache: "no-store" });
    if (!r.ok) return fetch(cerere);
    d = await r.json();
    // primul fisier de pe Digi arata daca browserul poate lua fisierele direct
    const p = d.fisiere.find((x) => x.digi);
    if (p) { p.r = deschide(p.u, a.signal); await p.r.catch((e) => { if (!(e instanceof Lipsa)) throw e; }); }
  } catch (e) { a.abort(); return fetch(cerere); }
  const spune = (fel) => fetch(`${baza}descarcat${k}&fel=${fel}`, { method: "POST" }).catch(() => {});
  st.total = d.fisiere.length;
  mers.set(id, st);
  spune("incepute");
  const gen = zip(d.fisiere, st, a, spune);
  const pazit = (async function* () { try { yield* gen; } catch (e) { if (st.stare === "merge") st.stare = "eroare"; a.abort(); throw e; } })();
  return new Response(flux(pazit, () => { if (st.stare === "merge") st.stare = "oprit"; a.abort(); }), { headers: { "Content-Type": "application/zip", "Content-Disposition": dispozitie(d.nume), "Cache-Control": "no-store" } });
}
