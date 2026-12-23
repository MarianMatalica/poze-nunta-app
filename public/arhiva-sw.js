// Descarcarea de pe pagina mirilor, facuta in browserul lor: fisierele vin direct de pe Digi, nu prin server.
// Prinde doar /m/<nunta>/tot.zip si linkurile cu descarca=1. Daca Digi nu se poate citi din browser, cererea merge la server, ca inainte.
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

const asteapta = (ms) => new Promise((r) => setTimeout(r, ms));
class Lipsa extends Error {}
// Deschide un fisier; „de” = de la ce octet continui daca legatura a cazut la mijloc.
async function deschide(cale, semnal, de = 0) {
  let ultima;
  for (let i = 0; i < 4; i++) {
    if (i) await asteapta(700 * 3 ** (i - 1));
    if (semnal.aborted) break;
    try {
      const r = await fetch(cale, { signal: semnal, cache: "no-store", headers: de ? { Range: `bytes=${de}-` } : {} });
      if (r.ok && r.body && (!de || r.status === 206)) return r;
      if (r.body) r.body.cancel().catch(() => {});
      ultima = new Lipsa(String(r.status));
      if (r.status === 404) break;
    } catch (e) { ultima = e; }
  }
  throw ultima || new Error("oprit");
}
// Bucatile unui fisier, reluate de unde au ramas. „marime” = cat trebuie sa aiba; 0 = nu se stie.
async function* bucati(cale, r, marime, semnal) {
  let n = 0;
  for (let reluari = 0; ; reluari++) {
    const c = r.body.getReader();
    let cazut = null;
    try {
      for (;;) {
        const p = await c.read();
        if (p.done) break;
        n += p.value.length;
        yield p.value;
      }
    } catch (e) { cazut = e; } finally { c.cancel().catch(() => {}); }
    if (!cazut && (!marime || n >= marime)) return;
    if (semnal.aborted || reluari >= 5) throw cazut || new Error("fisier neterminat");
    r = await deschide(cale, semnal, n);
  }
}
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

// ---------- arhiva ZIP, fara compresie ----------
const T = Array.from({ length: 8 }, () => new Uint32Array(256));
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; T[0][n] = c >>> 0; }
for (let n = 0; n < 256; n++) for (let t = 1; t < 8; t++) T[t][n] = T[0][T[t - 1][n] & 255] ^ (T[t - 1][n] >>> 8);
function crc32(c, a) { // cate 8 octeti odata
  let i = 0;
  for (const m = a.length - 7; i < m; i += 8) {
    c ^= a[i] | (a[i + 1] << 8) | (a[i + 2] << 16) | (a[i + 3] << 24);
    c = T[7][c & 255] ^ T[6][(c >>> 8) & 255] ^ T[5][(c >>> 16) & 255] ^ T[4][c >>> 24] ^ T[3][a[i + 4]] ^ T[2][a[i + 5]] ^ T[1][a[i + 6]] ^ T[0][a[i + 7]];
  }
  for (; i < a.length; i++) c = T[0][(c ^ a[i]) & 255] ^ (c >>> 8);
  return c;
}
const MAX = 0xffffffff;
function octeti(...L) { // [cati octeti, valoare] sau Uint8Array
  const b = new Uint8Array(L.reduce((s, x) => s + (x.byteLength ?? x[0]), 0)), v = new DataView(b.buffer);
  let p = 0;
  for (const x of L) {
    if (x instanceof Uint8Array) { b.set(x, p); p += x.length; continue; }
    if (x[0] === 8) v.setBigUint64(p, BigInt(x[1]), true); else if (x[0] === 4) v.setUint32(p, x[1], true); else v.setUint16(p, x[1], true);
    p += x[0];
  }
  return b;
}
function dataDos(t) {
  const d = new Date(t || Date.now()), an = Math.max(1980, d.getFullYear());
  return [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), ((an - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()];
}
async function* zip(L, st, a, spune) {
  const cuprins = [], enc = new TextEncoder(), lipsa = [], INAINTE = 3;
  let off = 0;
  // urmatoarele fisiere se deschid din timp, ca sa nu se astepte dupa fiecare link
  const incepe = (x) => { x.r ||= deschide(x.u, a.signal); x.r.catch(() => {}); return x.r; };
  async function* pune(nume, t, sursa) {
    const n = enc.encode(nume), [ora, zi] = dataDos(t), loc = off, cap = octeti([4, 0x04034b50], [2, 20], [2, 0x0808], [2, 0], [2, ora], [2, zi], [4, 0], [4, 0], [4, 0], [2, n.length], [2, 0], n);
    off += cap.length;
    yield cap;
    let c = -1, m = 0;
    for await (const b of sursa) { c = crc32(c, b); m += b.length; off += b.length; st.octeti += b.length; yield b; }
    if (m >= MAX) throw new Error("fisier prea mare");
    c = (c ^ -1) >>> 0;
    const coada = octeti([4, 0x08074b50], [4, c], [4, m], [4, m]);
    off += coada.length;
    yield coada;
    cuprins.push({ n, ora, zi, c, m, loc });
  }
  for (let i = 0; i < L.length; i++) {
    for (let j = i; j < Math.min(L.length, i + INAINTE); j++) incepe(L[j]);
    const x = L[i];
    let r = null;
    try { r = await incepe(x); } catch (e) { if (!(e instanceof Lipsa)) throw e; }
    if (r) yield* pune(x.nume, x.t, bucati(x.u, r, x.m, a.signal));
    else { lipsa.push(x.nume); st.lipsa++; }
    x.r = null;
    st.facute++;
  }
  if (lipsa.length) yield* pune("Lipsesc.txt", 0, [enc.encode(`Aceste fișiere nu au putut fi puse în arhivă. Le găsiți pe pagina voastră:\n\n${lipsa.join("\n")}\n`)]);
  const inceput = off;
  for (const x of cuprins) {
    const mare = x.loc >= MAX, b = octeti([4, 0x02014b50], [2, mare ? 45 : 20], [2, mare ? 45 : 20], [2, 0x0808], [2, 0], [2, x.ora], [2, x.zi], [4, x.c], [4, x.m], [4, x.m], [2, x.n.length], [2, mare ? 12 : 0], [2, 0], [2, 0], [2, 0], [4, 0], [4, mare ? MAX : x.loc], x.n, ...(mare ? [[2, 1], [2, 8], [8, x.loc]] : []));
    off += b.length;
    yield b;
  }
  const cat = off - inceput, N = cuprins.length;
  if (inceput >= MAX || cat >= MAX || N >= 0xffff) yield octeti([4, 0x06064b50], [8, 44], [2, 45], [2, 45], [4, 0], [4, 0], [8, N], [8, N], [8, cat], [8, inceput], [4, 0x07064b50], [4, 0], [8, off], [4, 1]);
  yield octeti([4, 0x06054b50], [2, 0], [2, 0], [2, Math.min(N, 0xffff)], [2, Math.min(N, 0xffff)], [4, Math.min(cat, MAX)], [4, Math.min(inceput, MAX)], [2, 0]);
  st.stare = "gata";
  spune("tot");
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
