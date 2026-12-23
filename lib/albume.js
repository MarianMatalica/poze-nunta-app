// Albumele trimise mirilor spre verificare, din aplicatia de machetat (album-studio).
// Fiecare album are un fisier /Evenimente/_album_<slug>.json si un folder /Evenimente/Albume/<slug>
// (cele vechi) sau /Evenimente/Albume/<cine l-a facut>/<album>/Pentru miri ori Tipar, cu deschiderile ca JPG de ecran. Mirii vad /album/<slug>?k=cheie, scriu observatii sau aproba.
const crypto = require("crypto");
const express = require("express");
const digi = require("./digiStore");
const { getSettings } = require("./settings");
const termene = require("./termene");

const RADACINA = "/Evenimente";
const FISIER = /^[a-f0-9]{20}\.jpg$/;
const SLUG = /^[a-z0-9-]{3,120}$/;
const MAX_DESCHIDERI = 120;
const MAX_ANUNTURI_OM = 15, MAX_ANUNTURI_ZI = 40; // pe zi, ca anunturile altora sa nu ocupe e-mailurile contractelor
const MAX_TRIMITERI = 60;
const SUGESTII = "_albume-sugestii.json", MAX_SUGESTII = 300, MAX_SUGESTII_OM = 10, MAX_SUGESTII_ZI = 40;
// Scriptul Google care trimite deja e-mailurile de pe marianm.ro (Render nu lasa e-mailuri directe).
const ANUNT_URL = process.env.ANUNT_URL || "https://script.google.com/macros/s/AKfycbzkT3MF5jRKMlQLGj0IN15L88ZVD9MwEnDQTgp6qalZJFYJytt2dYwpsOjauQH1izYb/exec";

// Albumele in plus, cerute de miri dupa ce aproba. Preturile de aici sunt cele de pe pagina lor.
// La 20×20, doua sau trei odata costa mai putin (180, 250), ca in oferta.
const PRETURI = { p20: [100, 180, 250], p30: 150, cutie: 50, max: 10 };
const MAX_COMENZI = 20;
const intreg = (v) => Math.min(PRETURI.max, Math.max(0, Math.floor(Number(v)) || 0));
function comanda(b) {
  const a20 = intreg(b.a20), a30 = intreg(b.a30), cutii = Math.min(intreg(b.cutii), a20 + a30);
  const total = Math.floor(a20 / 3) * PRETURI.p20[2] + (a20 % 3 ? PRETURI.p20[(a20 % 3) - 1] : 0) + a30 * PRETURI.p30 + cutii * PRETURI.cutie;
  return { a20, a30, cutii, total };
}
const cateAlbume = (n) => (n === 1 ? "un album" : `${n} albume`);
const spusExtra = (e) => !e ? "" : !e.total ? "Nu vor albume în plus" : `Vor ${[e.a20 && `${cateAlbume(e.a20)} 20×20`, e.a30 && `${cateAlbume(e.a30)} 30×30`, e.cutii && (e.cutii === 1 ? "o cutie cu stick" : `${e.cutii} cutii cu stick`)].filter(Boolean).join(", ")}: ${e.total} €`;

const folder = (a) => (a.loc && a.loc.startsWith(`${RADACINA}/Albume/`) && a.loc.split("/").length === 6 ? a.loc : `${RADACINA}/Albume/${a.slug}`);

// ---------- oamenii ----------
// Prima data cand deschide aplicatia, omul isi scrie numele si primeste folderul lui: /Evenimente/Albume/<nume>.
// Numele singur nu ajunge ca sa intri in folderul altcuiva: browserul lui tine si un cod secret, iar aici sta doar amprenta codului.
// Doi oameni cu acelasi nume primesc foldere diferite („Ana”, „Ana 2”). Cine are cheia lui Marian intra in folderul care exista deja.
const OM = /^([a-z0-9]{12})\.([a-f0-9]{48})$/;
const MAX_ALBUME = 60, MAX_ZIP = 4e9, MAX_POZE_ZI = 1500, MAX_OAMENI_ZI = 60, MAX_OAMENI_IP = 6;
const numeOm = (id) => `_om_${id}.json`;
const amprenta = (c) => crypto.createHash("sha256").update(c).digest("hex");
// nume de folder: fara semnele care strica o cale si fara „_” sau „.” la inceput
const curat = (v, altfel) => String(v || "").normalize("NFC").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\/\\:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().replace(/^[._\s]+|[.\s]+$/g, "").slice(0, 60).trim() || altfel;
const oameni = new Map(); // id -> { om, pana }
async function omul(id, proaspat) {
  const m = oameni.get(id);
  if (!proaspat && m && m.pana > Date.now()) return m.om;
  const om = await digi.loadJson(numeOm(id), null);
  if (om) oameni.set(id, { om, pana: Date.now() + 10 * 60 * 1000 });
  return om;
}
const tineOm = async (om) => { await digi.saveJson(numeOm(om.id), om); oameni.set(om.id, { om, pana: Date.now() + 10 * 60 * 1000 }); };
async function folderLiber(nume) {
  for (let i = 1; i < 200; i++) { const n = i > 1 ? `${nume} ${i}` : nume; if (!(await digi.fileExists(`${RADACINA}/Albume`, n))) return n; }
  throw new Error("prea multi cu acelasi nume");
}
const azi = { zi: "", n: new Map() }; // cate s-au facut azi, ca un link ajuns pe mana cui nu trebuie sa nu umple Digi
function incape(ce, max) {
  const zi = new Date().toISOString().slice(0, 10);
  if (azi.zi !== zi) { azi.zi = zi; azi.n.clear(); }
  const n = (azi.n.get(ce) || 0) + 1;
  if (n > max) return false;
  azi.n.set(ce, n);
  return true;
}
const numeJson = (slug) => `_album_${slug}.json`;
const egal = (a, b) => {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
};
const text = (v, max) => String(v == null ? "" : v).replace(/\r/g, "").trim().slice(0, max);

// Cheia pe care Marian o scrie o data in aplicatia de albume. Vine din parola de admin,
// deci nu trebuie pusa separat pe server; daca parola se schimba, se schimba si cheia.
function cheieAplicatie() {
  const p = process.env.ADMIN_PASSWORD;
  return p ? crypto.createHmac("sha256", p).update("album-studio").digest("hex").slice(0, 32) : null;
}

const memorie = new Map(); // slug -> { a, pana }
async function citeste(slug, proaspat) {
  if (!SLUG.test(slug || "")) return null;
  const m = memorie.get(slug);
  if (!proaspat && m && m.pana > Date.now()) return m.a;
  const a = await digi.loadJson(numeJson(slug), null);
  if (a) memorie.set(slug, { a, pana: Date.now() + 60 * 1000 });
  else memorie.delete(slug);
  return a;
}
// Schimbarile la acelasi album se fac pe rand, ca doua trimiteri deodata sa nu se calce.
const rand = new Map();
function peRand(slug, f) {
  const p = (rand.get(slug) || Promise.resolve()).catch(() => {}).then(f);
  rand.set(slug, p);
  p.catch(() => {}).finally(() => { if (rand.get(slug) === p) rand.delete(slug); });
  return p;
}
async function schimba(slug, f) {
  return peRand(slug, async () => {
    const a = await citeste(slug, true);
    if (!a) return null;
    const nou = structuredClone(a);
    const r = await f(nou);
    if (r === false) return a;
    await digi.saveJson(numeJson(slug), nou);
    memorie.set(slug, { a: nou, pana: Date.now() + 60 * 1000 });
    return nou;
  });
}
const tipar = async (slug) => { const a = await citeste(slug); return a && a.fel === "tipar" ? a : null; };
const pozele = (a) => [...a.deschideri.map((d) => d.f), ...(a.coperta ? [a.coperta.fata, a.coperta.spate] : [])];
const aprobat = (a) => a.trimiteri.find((t) => t.tip === "aprobat" && t.v === a.versiune) || null;

async function anunta(a, t) {
  if (!/^https?:/.test(ANUNT_URL)) return;
  const ce = t.tip === "extra" ? { a20: t.a20, a30: t.a30, cutii: t.cutii, total: t.total } : { cate: Object.keys(t.obs).length + (t.general ? 1 : 0) };
  const r = await fetch(ANUNT_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ actiune: "album_anunt", nume: a.nume, tip: t.tip, id: t.id, ...ce }),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`anunt ${r.status}`);
}

// Folderul albumului in folderul omului. Acelasi album (dupa codul lui din aplicatie) merge mereu in acelasi loc.
async function locul(om, album, nume, fel) {
  const id = /^[a-z0-9]{3,20}$/i.test(album || "") ? album : crypto.randomBytes(5).toString("hex");
  return peRand(`om:${om.id}`, async () => {
    const o = structuredClone(await omul(om.id, true));
    o.albume = o.albume || {};
    if (!Object.hasOwn(o.albume, id)) {
      if (Object.keys(o.albume).length >= MAX_ALBUME) return null;
      const are = new Set(Object.values(o.albume).map((x) => x.f.toLowerCase())), n0 = curat(nume, "Album");
      let n = n0;
      for (let i = 2; are.has(n.toLowerCase()); i++) n = `${n0} ${i}`;
      o.albume[id] = { f: n, d: o.folder };
      await tineOm(o);
    }
    const x = o.albume[id];
    return { om: o.id, omNume: o.nume, album: id, loc: `${RADACINA}/Albume/${x.d}/${x.f}/${fel}`, vechi: x[fel] || null };
  });
}
const legat = (l, fel, slug) => peRand(`om:${l.om}`, async () => { const o = structuredClone(await omul(l.om, true)); o.albume[l.album][fel] = slug; await tineOm(o); });

// Sugestiile scrise in program, cele noi primele. Daca fisierul e pe Digi, dar nu se citeste, nu scriu peste el.
async function sugestiile(f) {
  const s = await digi.loadJson(SUGESTII, null);
  if (!s && (f || (await digi.folderFiles(RADACINA))).some((x) => x.name === SUGESTII)) throw new Error("sugestiile nu se pot citi");
  return Array.isArray(s) ? s : [];
}

module.exports = function monteaza(app, { BASE_URL, cors }) {
  const linkMiri = async (a, unde = "album") => {
    const direct = `${unde}/${a.slug}?k=${a.cheie}`;
    if (/localhost|127\.0\.0\.1/.test(BASE_URL)) return `${BASE_URL}/${direct}`;
    const { asteptare } = await getSettings(); // pagina care se vede cat porneste serverul
    return asteptare ? `${asteptare}#${direct}` : `${BASE_URL}/${direct}`;
  };
  const prins = (f) => (req, res) =>
    f(req, res).catch((err) => {
      console.error("Albume:", req.method, req.path, err.message);
      if (!res.headersSent) res.status(500).json({ ok: false, error: "Serverul nu a putut lucra cu Digi. Încearcă din nou." });
    });

  const sterge = (slug) => peRand(slug, async () => {
    const a = (await citeste(slug, true)) || { slug };
    for (const f of await digi.folderFiles(RADACINA)) if (f.name === numeJson(slug)) await digi.removeFile(`${RADACINA}/${f.name}`);
    memorie.delete(slug);
    await digi.removeFile(folder(a));
  });
  const listaOameni = async (f) => (f || (await digi.folderFiles(RADACINA))).map((x) => /^_om_([a-z0-9]{12})\.json$/.exec(x.name)).filter(Boolean).map((m) => m[1]);
  const T = termene({ omul, tineOm, peRand, citeste, sterge, linkMiri, ANUNT_URL, listaOameni });
  // Cand se sterge albumul de care tine inregistrarea a: data, sau null daca nu se sterge singur.
  async function candSeSterge(a) {
    const o = a.om && (await omul(a.om)), id = o && Object.keys(o.albume || {}).find((i) => Object.values(o.albume[i]).includes(a.slug));
    const x = id && o.email && (await T.albumul(o, id)), s = x && (await T.stare().catch(() => null)), t = s && T.termen(o, x, s);
    return t ? new Date(t.sterge).toISOString() : null;
  }

  // Programarea din GitHub (treaz.yml) citeste perioadele de cateva ori pe zi; odata cu ea pornesc si verificarea albumelor.
  app.get("/api/perioade", (req, res, next) => { T.zilnic().catch((e) => console.error("Albume, verificarea zilnica:", e.message)); next(); });

  // ---------- pentru aplicatia de albume ----------
  const api = express.Router();
  // Fara cheie si fara date: spune cat stau albumele si, la nevoie, porneste verificarea zilnica.
  api.get("/termene", prins(async (req, res) => { cors(res); const s = await T.stare(); res.json({ ok: true, zile: s.zile, avert: s.avert, pornit: s.pornit }); }));
  api.get("/semnatura", prins(async (req, res) => { res.type("txt").send(await T.modulul()); })); // partea publica, pentru scriptul de e-mailuri
  api.post("/zilnic", prins(async (req, res) => { await T.zilnic(); res.json({ ok: true }); }));
  api.use((req, res, next) => {
    cors(res);
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Album-Cheie, X-Album-Om");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE");
    res.setHeader("Access-Control-Max-Age", "86400");
    res.setHeader("Cache-Control", "no-store");
    if (req.method === "OPTIONS") return res.status(204).end();
    if (!cheieAplicatie()) return res.status(503).json({ ok: false, error: "Pe server lipsește parola de admin." });
    req.sef = egal(req.get("X-Album-Cheie"), cheieAplicatie()); // Marian: vede si schimba orice album
    const m = OM.exec(req.get("X-Album-Om") || "");
    (m ? omul(m[1]) : Promise.resolve(null)).then((om) => {
      if (om && om.coduri.some((c) => egal(c, amprenta(m[2])))) req.om = om;
      if (!req.sef && !req.om && !(req.method === "POST" && req.path === "/intra")) return res.status(401).json({ ok: false, error: "Cheia nu e bună." });
      res.on("finish", () => T.zilnic().catch((e) => console.error("Albume, verificarea zilnica:", e.message))); // dupa raspuns, ca o trimitere sa apuce sa-si noteze albumul
      if (req.sef && req.om && !req.om.sef) return peRand(`om:${om.id}`, async () => { const o = structuredClone(await omul(om.id, true)); o.sef = true; await tineOm(o); req.om = o; }).then(() => next()); // browserul cu cheia: albumele lui Marian nu se sterg singure
      next();
    }).catch((err) => { console.error("Albume, cine e:", err.message); res.status(500).json({ ok: false, error: "Serverul nu a putut lucra cu Digi. Încearcă din nou." }); });
  });
  // Fiecare umbla doar la albumele lui. Cele trimise inainte de foldere cer cheia lui Marian.
  api.param("slug", (req, res, next, slug) => {
    if (req.sef) return next();
    citeste(slug).then((a) => (a && a.om !== req.om.id ? res.status(403).json({ ok: false, error: "Albumul acesta a fost trimis din alt loc. Cere cheia sau fă un link nou." }) : next())).catch(next);
  });
  api.post("/intra", prins(async (req, res) => {
    const nume = curat(text(req.body.nume, 80), ""), email = termene.curatMail(req.body.email);
    if (!nume) return res.status(400).json({ ok: false, error: "Scrie numele tău." });
    if (req.body.email && !email) return res.status(400).json({ ok: false, error: "Adresa de e-mail nu pare întreagă." });
    const gata = (om, cod) => res.json({ ok: true, nume: om.nume, email: om.email || "", folder: om.folder, cod });
    if (req.om) { // isi schimba numele: folderul gol se redenumeste, altfel albumele noi merg in alt folder
      const om = await peRand(`om:${req.om.id}`, async () => {
        const o = structuredClone(await omul(req.om.id, true));
        const altMail = email && email !== o.email;
        if (altMail) o.email = email;
        if (o.nume === nume) { if (altMail) await tineOm(o); return o; }
        const f = await folderLiber(nume);
        if (!Object.keys(o.albume || {}).length && (await digi.fileExists(`${RADACINA}/Albume`, o.folder))) await digi.renameFile(`${RADACINA}/Albume/${o.folder}`, f);
        else await digi.ensureFolderPath(`${RADACINA}/Albume/${f}`);
        o.nume = nume; o.folder = f;
        await tineOm(o);
        return o;
      });
      return gata(om);
    }
    const ip = String(req.get("X-Forwarded-For") || req.socket.remoteAddress || "").split(",")[0].trim();
    if (!req.sef && !(incape(`ip:${ip}`, MAX_OAMENI_IP) && incape("oameni", MAX_OAMENI_ZI))) return res.status(429).json({ ok: false, error: "S-au făcut prea multe foldere azi. Încearcă mâine." });
    const secret = crypto.randomBytes(24).toString("hex");
    const om = await peRand("oameni", async () => { // pe rand, ca doi cu acelasi nume sa nu nimereasca in acelasi folder
      if (req.sef) for (const x of await digi.folderFiles(RADACINA)) { // cu cheia lui, Marian intra in folderul lui de pe orice browser
        const m = /^_om_([a-z0-9]{12})\.json$/.exec(x.name), v = m && (await omul(m[1]));
        if (v && v.sef && v.nume.toLowerCase() === nume.toLowerCase()) return peRand(`om:${v.id}`, async () => { const o = structuredClone(await omul(v.id, true)); o.coduri = [...o.coduri, amprenta(secret)].slice(-20); o.sef = true; if (email) o.email = email; await tineOm(o); return o; });
      }
      const f = await folderLiber(nume), o = { id: crypto.randomBytes(6).toString("hex"), nume, ...(email ? { email } : {}), ...(req.sef ? { sef: true } : {}), folder: f, coduri: [amprenta(secret)], creat: new Date().toISOString(), albume: {} };
      await digi.ensureFolderPath(`${RADACINA}/Albume/${f}`);
      await tineOm(o);
      return o;
    });
    gata(om, `${om.id}.${secret}`);
  }));
  // Inregistrarea unui album nou (pentru miri sau de tipar), in folderul omului daca il stim.
  async function facut(req, nume, fel) {
    const l = req.om ? await locul(req.om, req.body.album, nume, fel === "tipar" ? "Tipar" : "Pentru miri") : {};
    if (!l) return null;
    if (l.vechi) await T.noteaza(l.vechi, req);
    const vechi = l.vechi ? await citeste(l.vechi, true) : null; // trimitere intrerupta: merg mai departe cu aceeasi
    if (vechi) return vechi;
    const slug = `${digi.slugify(nume).slice(0, 60) || "album"}-${crypto.randomBytes(3).toString("hex")}`;
    const a = { slug, ...(fel ? { fel } : {}), cheie: crypto.randomBytes(12).toString("hex"), nume, versiune: 0, creat: new Date().toISOString(), deschideri: [], trimiteri: [], ...(l.loc ? { om: l.om, omNume: l.omNume, loc: l.loc } : {}) };
    await digi.saveJson(numeJson(slug), a);
    memorie.set(slug, { a, pana: Date.now() + 60 * 1000 });
    if (l.loc) await legat(l, fel === "tipar" ? "Tipar" : "Pentru miri", slug);
    return a;
  }
  const PREA_MULTE = { ok: false, error: "Ai ajuns la numărul maxim de albume." };
  const stare = async (a) => ({ ok: true, om: !!a.om, slug: a.slug, nume: a.nume, versiune: a.versiune, trimisLa: a.trimisLa, link: await linkMiri(a), trimiteri: a.trimiteri, aprobat: aprobat(a), extra: spusExtra(a.extra), deschideri: a.deschideri, sterge: await candSeSterge(a) });

  async function toateAlbumele(f) { // pentru pagina de admin si pentru panoul din aplicatie
    const nume = f.map((x) => /^_album_([a-z0-9-]+)\.json$/.exec(x.name)).filter(Boolean).map((m) => m[1]), albume = [], fisiere = [];
    for (const a of await Promise.all(nume.map((s) => citeste(s)))) {
      if (!a) continue;
      const x = { slug: a.slug, om: a.omNume || "", omId: a.om || "", nume: a.nume, creat: a.creat };
      if (a.fel === "tipar") fisiere.push({ ...x, zip: a.zip || null, link: await linkMiri(a, "tipar") });
      else albume.push({ ...x, extra: spusExtra(a.extra), tipar: a.tipar || null, versiune: a.versiune, trimisLa: a.trimisLa, link: await linkMiri(a), aprobat: aprobat(a), observatii: a.trimiteri.filter((t) => t.tip === "observatii").length });
    }
    const cand = (x) => String((x.zip && x.zip.la) || x.creat);
    albume.sort((a, b) => String(b.trimisLa || "").localeCompare(String(a.trimisLa || "")));
    fisiere.sort((a, b) => cand(b).localeCompare(cand(a)));
    return { albume, fisiere };
  }
  api.get("/", (req, res) => res.json({ ok: true }));
  // ---------- panoul lui Marian din aplicatie ----------
  api.post("/sugestie", prins(async (req, res) => {
    const t = text(req.body.text, 3000), o = req.om;
    if (!o) return res.status(401).json({ ok: false, error: "Scrie întâi numele tău." });
    if (!t) return res.status(400).json({ ok: false, error: "Scrie întâi mesajul." });
    if (!incape(`sugestie:${o.id}`, MAX_SUGESTII_OM) || !incape("sugestii", MAX_SUGESTII_ZI)) return res.status(429).json({ ok: false, error: "Ai trimis destule azi. Încearcă mâine." });
    const x = { id: crypto.randomBytes(6).toString("hex"), om: o.id, nume: o.nume, email: o.email || "", text: t, la: new Date().toISOString() };
    await peRand("sugestii", async () => digi.saveJson(SUGESTII, [x, ...(await sugestiile())].slice(0, MAX_SUGESTII)));
    T.anuntaSugestia(x).catch((e) => console.error("E-mail sugestie:", e.message)); // e salvata oricum
    res.json({ ok: true });
  }));
  const doarSef = (req, res, next) => (req.sef ? next() : res.status(403).json({ ok: false, error: "Doar cu cheia din admin." }));
  api.get("/panou", doarSef, prins(async (req, res) => {
    const f = await digi.folderFiles(RADACINA), ids = await listaOameni(f), s = await T.stare().catch(() => ({ ...T.IMPLICIT, pornit: false, stricat: true }));
    const [toate, loc, om, sugestii] = await Promise.all([toateAlbumele(f), digi.spatiu().catch(() => null), Promise.all(ids.map((id) => omul(id))), sugestiile(f).catch(() => null)]);
    res.setHeader("Cache-Control", "no-store");
    const termeneDe = {}; // slug -> { id, sterge, avizat, pastrat, prelungit, eroare }
    for (const o of om.filter(Boolean)) for (const id of Object.keys(o.albume || {})) {
      const a = await T.albumul(o, id), t = a && T.termen(o, a, s);
      if (a) for (const r of a.L) termeneDe[r.slug] = { id, sterge: t && o.email ? new Date(t.sterge).toISOString() : null, avizat: (t && t.avizat && t.avizat.la) || null, pastrat: !!a.t.pastrat, prelungit: !!a.t.prelungit, eroare: a.t.eroare || null };
    }
    const numele = new Set(f.map((x) => x.name)), necitite = (await Promise.all(om.filter(Boolean).map((o) => T.necitite(o, numele)))).flat();
    for (const a of [...toate.albume, ...toate.fisiere]) a.termen = termeneDe[a.slug] || null;
    res.json({ ok: true, loc, termene: { zile: s.zile, avert: s.avert, pornit: s.pornit, stricat: !!s.stricat, ultima: s.ultima, istoric: s.istoric.slice(0, 30) }, oameni: om.filter(Boolean).map((o) => ({ id: o.id, nume: o.nume, email: o.email || "", sef: !!o.sef, folder: o.folder, creat: o.creat })), necitite, sugestii, ...toate });
  }));
  api.delete("/sugestie/:id", doarSef, prins(async (req, res) => {
    await peRand("sugestii", async () => digi.saveJson(SUGESTII, (await sugestiile()).filter((x) => x.id !== req.params.id)));
    res.json({ ok: true });
  }));
  api.post("/panou/termene", doarSef, prins(async (req, res) => {
    const b = req.body, zile = Math.round(Number(b.zile)), avert = Math.round(Number(b.avert));
    if (!(zile >= 7 && zile <= 365)) return res.status(400).json({ ok: false, error: "Albumele pot sta între 7 și 365 de zile." });
    if (avert >= zile) return res.status(400).json({ ok: false, error: "E-mailul trebuie să plece înainte de ștergere. Pune mai puține zile la e-mail." });
    if (!(avert >= 1 && avert <= 14)) return res.status(400).json({ ok: false, error: "E-mailul poate pleca cu 1 până la 14 zile înainte." });
    await T.schimbaStare((s) => { if (!s.ultima || s.zile !== zile || s.avert !== avert || s.pornit !== !!b.pornit) s.schimbat = new Date().toISOString(); s.zile = zile; s.avert = avert; s.pornit = !!b.pornit; }, true);
    res.json({ ok: true });
  }));
  // E-mailul de termen, trimis de proba la o adresa, ca sa se vada ca drumul pana la scriptul Google merge.
  api.post("/panou/proba-mail", doarSef, prins(async (req, res) => {
    const email = termene.curatMail(req.body.email), u = "https://marianm.ro/album";
    if (!email) return res.status(400).json({ ok: false, error: "Adresa de e-mail nu pare întreagă." });
    const s = await T.stare();
    await T.probaMail({ nume: "Marian", email }, [{ a: { nume: "Album de probă" }, sterge: Date.now() + s.avert * T.ZI, tipar: u, miri: u, inca: u }], s);
    res.json({ ok: true });
  }));
  // Un singur album: inca un rand de zile, pastrat mereu sau inapoi la termenul obisnuit.
  api.post("/panou/album", doarSef, prins(async (req, res) => {
    const { om: omId, album, ce } = req.body, o = /^[a-z0-9]{12}$/.test(omId || "") ? await omul(omId, true) : null, a = o && Object.hasOwn(o.albume || {}, String(album)) ? await T.albumul(o, album, true) : null;
    if (!a || !["plus", "mereu", "normal"].includes(ce)) return res.status(404).json({ ok: false, error: "Albumul nu mai e pe server." });
    const s = await T.stare(), t = T.termen(o, a, { ...s, pornit: true });
    await T.scrieT(o.id, album, (x) => {
      delete x.aviz; // orice schimbare de aici cere un e-mail nou inainte de stergere
      if (ce === "mereu") x.pastrat = true; else delete x.pastrat;
      if (ce === "plus") x.pana = new Date(Math.max(t ? t.sterge : 0, Date.now()) + s.zile * T.ZI).toISOString();
    });
    res.json({ ok: true });
  }));
  // Sterge un om care nu mai are niciun album; daca revine, primeste alt folder.
  api.delete("/om/:id", doarSef, prins(async (req, res) => {
    const id = req.params.id, o = /^[a-z0-9]{12}$/.test(id) ? await omul(id, true) : null;
    if (!o) return res.status(404).json({ ok: false, error: "Omul nu mai e pe server." });
    const f = await digi.folderFiles(RADACINA), { albume, fisiere } = await toateAlbumele(f);
    if ((await T.necitite(o, new Set(f.map((x) => x.name)))).length) return res.status(409).json({ ok: false, error: "Are un album care nu se poate citi acum. Încearcă mai târziu." });
    if ([...albume, ...fisiere].some((a) => a.omId === id)) return res.status(409).json({ ok: false, error: "Are albume. Șterge-le întâi pe ele." });
    await peRand(`om:${id}`, async () => { await digi.removeFile(`${RADACINA}/${numeOm(id)}`); oameni.delete(id); await digi.removeFile(`${RADACINA}/Albume/${o.folder}`); });
    res.json({ ok: true });
  }));
  api.post("/", prins(async (req, res) => {
    const nume = text(req.body.nume, 80);
    if (!nume) return res.status(400).json({ ok: false, error: "Scrie numele mirilor." });
    const a = await facut(req, nume);
    if (!a) return res.status(400).json(PREA_MULTE);
    res.json(await stare(a));
  }));
  // ---------- fisierele de tipar ----------
  // Aplicatia face un singur zip (deschiderile si coperta) si il urca direct pe Digi, fara sa treaca prin server.
  // Tipografia il ia de pe /tipar/<slug>?k=cheie. Inregistrarea sta ca a unui album, cu fel: "tipar".
  const stareTipar = async (a) => ({ ok: true, om: !!a.om, slug: a.slug, nume: a.nume, link: await linkMiri(a, "tipar"), zip: a.zip || null, sterge: await candSeSterge(a) });
  const nr = (v, max) => Math.min(max, Math.max(0, Number(v) || 0));
  api.post("/tipar", prins(async (req, res) => {
    const nume = text(req.body.nume, 80);
    if (!nume) return res.status(400).json({ ok: false, error: "Scrie numele mirilor." });
    if (SLUG.test(req.body.slug || "")) await T.noteaza(req.body.slug, req);
    let a = await tipar(req.body.slug);
    if (a && !req.sef && a.om !== req.om.id) a = null;
    if (!a) a = await facut(req, nume, "tipar");
    if (!a) return res.status(400).json(PREA_MULTE);
    let urca = await digi.uploadLinkFor(folder(a)).catch(async (e) => { if (await citeste(a.slug, true)) throw e; return null; }); // tocmai s-a sters la termen: fac altul
    if (!urca) { a = await facut(req, nume, "tipar"); if (!a) return res.status(400).json(PREA_MULTE); urca = await digi.uploadLinkFor(folder(a)); }
    const pag = String(req.body.pag || "").split("x").map((v) => Math.round(nr(v, 100) * 10) / 10); // „23x30” sau „21.5x28”; aplicatia mai veche trimitea doar latimea paginii patrate
    const f = `${digi.slugify(nume).slice(0, 60) || "album"}-${`${pag[0]}x${pag[1] || pag[0]}`.replace(/\./g, ",")}-varianta-${(a.zip ? a.zip.v : 0) + 1}.zip`;
    res.json({ ok: true, slug: a.slug, f, urca });
  }));
  api.post("/:slug/tipar", prins(async (req, res) => {
    const slug = req.params.slug, b = req.body, f = String(b.f || ""), marime = Number(b.marime);
    const t0 = await tipar(slug);
    if (!t0) return res.status(404).json({ ok: false, error: "Linkul nu mai e pe server." });
    const sus = await digi.folderFiles(folder(t0));
    if (!/\.zip$/.test(f) || !sus.some((x) => x.name === f && x.size === marime)) return res.status(409).json({ ok: false, error: "Fișierele nu au ajuns întregi pe Digi. Încearcă din nou." });
    if (marime > MAX_ZIP && !req.sef) { await digi.removeFile(`${folder(t0)}/${f}`); return res.status(413).json({ ok: false, error: "Fișierele sunt prea mari." }); }
    const a = await schimba(slug, (n) => {
      n.nume = text(b.nume, 80) || n.nume;
      n.zip = { f, marime, v: (n.zip ? n.zip.v : 0) + 1, la: new Date().toISOString(), deschideri: Math.round(nr(b.deschideri, 500)), coperta: !!b.coperta, W: nr(b.W, 300), H: nr(b.H, 300), bx: nr(b.bx, 10), by: nr(b.by, 10) };
    });
    res.json(await stareTipar(a));
    for (const x of sus) if (x.name !== f) await digi.removeFile(`${folder(t0)}/${x.name}`).catch((e) => console.error("Tipar, curatare:", e.message));
  }));
  api.get("/:slug", prins(async (req, res) => {
    if (req.query.fisiere) await T.noteaza(req.params.slug, req); // asa incepe trimiterea catre miri
    const a = await citeste(req.params.slug);
    if (!a) return res.status(404).json({ ok: false, error: "Albumul nu mai e pe server." });
    if (a.fel === "tipar") return res.json(await stareTipar(a));
    res.json({ ...(await stare(a)), fisiere: req.query.fisiere ? (await digi.folderFiles(folder(a))).map((f) => f.name) : undefined });
  }));
  api.post("/:slug/foto/:f", express.raw({ type: "image/jpeg", limit: "8mb" }), prins(async (req, res) => {
    const a = await citeste(req.params.slug), b = req.body;
    if (!a || !FISIER.test(req.params.f)) return res.status(404).json({ ok: false, error: "Albumul nu mai e pe server." });
    if (!Buffer.isBuffer(b) || b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8) return res.status(400).json({ ok: false, error: "Fișierul nu e o poză JPG." });
    if (!req.sef && !incape(`poze:${req.om.id}`, MAX_POZE_ZI)) return res.status(429).json({ ok: false, error: "Ai urcat foarte mult azi. Încearcă mâine." });
    await digi.saveFile(folder(a), req.params.f, b);
    res.json({ ok: true });
  }));
  // Abia acum mirii vad varianta noua: toate pozele sunt deja sus.
  api.post("/:slug/gata", prins(async (req, res) => {
    const D = Array.isArray(req.body.deschideri) ? req.body.deschideri : [];
    const curate = D.map((d) => ({ id: text(d && d.id, 20), f: String((d && d.f) || "") }));
    if (!curate.length || curate.length > MAX_DESCHIDERI || curate.some((d) => !/^[a-z0-9]{3,20}$/i.test(d.id) || !FISIER.test(d.f))) return res.status(400).json({ ok: false, error: "Lista de deschideri nu e bună." });
    // Coperta (daca e facuta): fata si spatele ca JPG patrate, plus culoarea muchiei pentru animatie.
    const c = req.body.coperta, coperta = c ? { fata: String(c.fata || ""), spate: String(c.spate || ""), muchie: [0, 1, 2].map((i) => Math.min(1, Math.max(0, Number(c.muchie && c.muchie[i]) || 0))) } : null;
    if (coperta && !(FISIER.test(coperta.fata) && FISIER.test(coperta.spate))) return res.status(400).json({ ok: false, error: "Coperta nu e bună." });
    const slug = req.params.slug;
    const a0 = await citeste(slug);
    if (!a0) return res.status(404).json({ ok: false, error: "Albumul nu mai e pe server." });
    const sus = new Set((await digi.folderFiles(folder(a0))).map((f) => f.name));
    if (curate.some((d) => !sus.has(d.f)) || (coperta && !(sus.has(coperta.fata) && sus.has(coperta.spate)))) return res.status(409).json({ ok: false, error: "Nu au ajuns toate deschiderile. Trimite din nou." });
    const a = await schimba(slug, (n) => {
      const vechi = new Map(n.deschideri.map((d) => [d.id, d.f]));
      n.deschideri = curate.map((d) => ({ ...d, noua: n.versiune > 0 && vechi.get(d.id) !== d.f }));
      const c0 = n.coperta;
      if (coperta) n.coperta = { ...coperta, noua: !!c0 && (c0.fata !== coperta.fata || c0.spate !== coperta.spate) };
      else delete n.coperta;
      n.versiune += 1;
      n.nume = text(req.body.nume, 80) || n.nume;
      n.raport = Math.min(4, Math.max(1, Number(req.body.raport) || 2));
      n.trimisLa = new Date().toISOString();
      delete n.tipar;
    });
    res.json(await stare(a));
    const folosite = new Set(pozele(a)); // pozele variantei vechi nu mai sunt vazute de nimeni
    for (const f of sus) if (!folosite.has(f)) await digi.removeFile(`${folder(a0)}/${f}`).catch((e) => console.error("Album, curatare:", e.message));
  }));
  api.delete("/:slug", prins(async (req, res) => {
    if (!SLUG.test(req.params.slug)) return res.status(404).json({ ok: false });
    await sterge(req.params.slug);
    res.json({ ok: true });
  }));
  app.use("/api/albume", api);

  // ---------- pentru miri ----------
  // Semnatura si oferta de albume in plus sunt ale lui Marian: apar doar la albumele trimise de el (si la cele de dinainte de foldere).
  const alLui = async (a) => { const o = a.om && (await omul(a.om)); return !a.om || !!(o && o.sef); };
  const alMirilor = async (req) => {
    const a = await citeste(req.params.slug);
    return a && a.versiune > 0 && egal(req.query.k, a.cheie) ? a : null;
  };
  // Linkul „Mai pastreaza-l” din e-mail. Deschiderea doar arata pagina; prelungirea se face la apasarea butonului, ca unele programe de e-mail deschid singure linkurile.
  const paginaPrelungire = (f) => async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      const p = await T.prelungire(req.params.om, req.params.cod, String(req.query.k || ""));
      if (p) await f(p, req);
      const acum = p && (await T.prelungire(req.params.om, req.params.cod, String(req.query.k || "")));
      res.status(p ? 200 : 404).render("prelungire", { nume: acum ? acum.a.nume : "", sterge: acum && acum.termen ? termene.zi(acum.termen.sterge) : "", folosit: !!(acum && acum.a.t.prelungit), acum: req.method === "POST", zile: p ? termene.deZile(p.s.zile) : "", settings: await getSettings() });
    } catch (err) {
      console.error("Prelungire:", err.message);
      res.status(500).send("Nu a mers acum. Încearcă din nou în câteva minute.");
    }
  };
  const PRELUNGIRE = "/album/prelungire-:om([a-z0-9]{12})-:cod([a-f0-9]{12})";
  app.get(PRELUNGIRE, paginaPrelungire(async () => {}));
  app.post(PRELUNGIRE, paginaPrelungire((p) => T.prelungeste(p)));
  app.get("/album/:slug", async (req, res) => {
    try {
      const a = await alMirilor(req);
      res.setHeader("Cache-Control", "no-store");
      if (!a) return res.status(404).send("Linkul nu este bun sau albumul nu mai este online. Cereți-i fotografului alt link.");
      const settings = await getSettings(), lui = await alLui(a);
      const date = { slug: a.slug, k: a.cheie, versiune: a.versiune, raport: a.raport || 2, trimiteri: a.trimiteri, deschideri: a.deschideri, coperta: a.coperta || null, extra: (lui && a.extra) || null, tipar: !!a.tipar, preturi: lui ? PRETURI : null };
      res.render("album", { nume: a.nume, semnatura: lui ? settings.fotograf : "", date: JSON.stringify(date).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, " ") });
    } catch (err) {
      console.error("Pagina albumului:", err.message);
      res.status(500).send("A apărut o eroare. Încercați din nou în câteva minute.");
    }
  });
  app.get("/album/:slug/foto/:f", async (req, res) => {
    try {
      const a = await alMirilor(req);
      if (!a || !pozele(a).includes(req.params.f)) return res.status(404).end();
      // Trec prin server, nu prin link Digi: animatia 3D nu are voie sa foloseasca poze de pe alt site.
      // Numele vine din continut, deci telefonul lor o poate tine minte.
      const b = await digi.getBuffer(`${folder(a)}/${req.params.f}`);
      res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
      res.type("jpg").send(b);
    } catch (err) {
      console.error("Poza din album:", err.message);
      res.status(404).end();
    }
  });
  // Raspunsul mirilor se anunta celui care a facut albumul; la albumele lui Marian, lui Marian.
  const anuntaCine = async (a, t) => {
    if (await alLui(a)) return anunta(a, t);
    const o = await omul(a.om, true);
    if (o && o.sef) return anunta(a, t);
    if (!o || !o.email) return; // vede raspunsul cand deschide programul
    if (!incape(`anunt:${o.id}`, MAX_ANUNTURI_OM) || !incape("anunturi", MAX_ANUNTURI_ZI)) throw new Error("prea multe anunturi azi");
    await T.anuntaOmul(o, a, t);
  };
  app.post("/album/:slug/trimite", prins(async (req, res) => {
    const a = await alMirilor(req), b = req.body || {};
    if (!a) return res.status(404).json({ ok: false, error: "Linkul nu mai e bun." });
    const tip = b.tip === "aprobat" ? "aprobat" : "observatii", obs = {};
    if (tip === "observatii") for (const d of [...(a.coperta ? [{ id: "coperta" }] : []), ...a.deschideri]) { const t = text(b.obs && b.obs[d.id], 1000); if (t) obs[d.id] = t; }
    const general = tip === "observatii" ? text(b.general, 2000) : "";
    if (tip === "observatii" && !general && !Object.keys(obs).length) return res.status(400).json({ ok: false, error: "Nu ați scris încă nicio observație." });
    let motiv = null, t = null;
    const n = await schimba(a.slug, (x) => {
      if (Number(b.versiune) !== x.versiune) motiv = "Între timp am trimis o variantă nouă a albumului. Reîncărcați pagina ca s-o vedeți; ce ați scris rămâne.";
      else if (aprobat(x)) motiv = "Albumul e deja aprobat.";
      else if (x.trimiteri.length >= MAX_TRIMITERI) motiv = "Sunt deja foarte multe observații. Scrieți-mi direct.";
      if (motiv) return false;
      t = { id: crypto.randomBytes(5).toString("hex"), v: x.versiune, la: new Date().toISOString(), tip, general, obs };
      x.trimiteri.push(t);
    });
    if (!n) return res.status(404).json({ ok: false, error: "Linkul nu mai e bun." });
    if (motiv) return res.status(409).json({ ok: false, error: motiv });
    res.json({ ok: true, trimiteri: n.trimiteri });
    anuntaCine(n, t).catch((e) => console.error("E-mail album:", e.message)); // observatia e salvata oricum
  }));

  // Albumele in plus: doar dupa aprobare si pana merge albumul la tipar. Nu se plateste nimic aici.
  app.post("/album/:slug/extra", prins(async (req, res) => {
    const a = await alMirilor(req);
    if (!a) return res.status(404).json({ ok: false, error: "Linkul nu mai e bun." });
    if (!(await alLui(a))) return res.status(409).json({ ok: false, error: "Aici nu se pot cere albume în plus." });
    const c = comanda(req.body || {});
    let motiv = null, t = null;
    const n = await schimba(a.slug, (x) => {
      const v = x.extra;
      if (!aprobat(x)) motiv = "Între timp am trimis o variantă nouă a albumului. Reîncărcați pagina ca s-o vedeți.";
      else if (x.tipar) motiv = "Albumul e deja la tipar. Dacă mai vreți unul, scrieți-mi.";
      else if (v && v.cate >= MAX_COMENZI) motiv = "V-ați răzgândit de multe ori. Scrieți-mi direct ce albume vreți.";
      if (motiv || (v && v.a20 === c.a20 && v.a30 === c.a30 && v.cutii === c.cutii)) return false;
      x.extra = { ...c, la: new Date().toISOString(), cate: ((v && v.cate) || 0) + 1 };
      if (c.total || (v && v.total)) t = { id: crypto.randomBytes(5).toString("hex"), tip: "extra", ...c }; // la „nu, mulțumim” nu trimit e-mail
    });
    if (!n) return res.status(404).json({ ok: false, error: "Linkul nu mai e bun." });
    if (motiv) return res.status(409).json({ ok: false, error: motiv });
    res.json({ ok: true, extra: n.extra });
    if (t) anunta(n, t).catch((e) => console.error("E-mail album:", e.message)); // alegerea e salvata oricum
  }));

  // ---------- pentru tipografie ----------
  const alTipografiei = async (req) => {
    const a = await tipar(req.params.slug);
    return a && a.zip && egal(req.query.k, a.cheie) ? a : null;
  };
  const pentruTipografie = (f) => async (req, res) => {
    try {
      const a = await alTipografiei(req);
      res.setHeader("Cache-Control", "no-store");
      if (!a) return res.status(404).send("Linkul nu mai e bun sau fișierele au fost șterse. Cereți-i fotografului alt link.");
      await f(a, res);
    } catch (err) {
      console.error("Tipar:", err.message);
      res.status(500).send("Fișierele nu pot fi deschise acum. Încercați din nou în câteva minute.");
    }
  };
  app.get("/tipar/:slug", pentruTipografie(async (a, res) => res.render("tipar", { a, z: a.zip, semnatura: (await alLui(a)) ? (await getSettings()).fotograf : "" })));
  app.get("/tipar/:slug/fisiere", pentruTipografie(async (a, res) => res.redirect(302, await digi.fileLink(`${folder(a)}/${a.zip.f}`))));

  // ---------- admin (parola se cere deja pe /admin) ----------
  app.get("/admin/albume", async (req, res) => {
    try {
      const { albume, fisiere } = await toateAlbumele(await digi.folderFiles(RADACINA));
      res.setHeader("Cache-Control", "no-store");
      res.render("admin-albume", { albume, fisiere, cheie: cheieAplicatie(), sters: text(req.query.sters, 80), stersTipar: req.query.fel === "tipar" });
    } catch (err) {
      console.error("Admin albume:", err.message);
      res.status(500).send("Nu am putut citi albumele de pe Digi. Încearcă din nou.");
    }
  });
  // Doar din pagina de admin: un alt site nu poate trimite formularul in numele lui Marian.
  const deAici = (req, res, next) => { const o = req.get("Origin"), sf = req.get("Sec-Fetch-Site"); return (sf ? sf === "same-origin" : !o || o.replace(/^https?:\/\//, "") === req.get("Host")) ? next() : res.status(403).send("Deschide pagina de admin și încearcă de acolo."); };
  const dinAdmin = (f) => (req, res) => (SLUG.test(req.params.slug) ? Promise.resolve(f(req, res)) : Promise.reject(new Error("album necunoscut"))).catch((err) => {
    console.error("Admin albume:", req.path, err.message);
    res.status(500).send("Nu a mers. Întoarce-te și încearcă din nou.");
  });
  app.post("/admin/albume/:slug/sterge", deAici, dinAdmin(async (req, res) => {
    const a = await citeste(req.params.slug);
    await sterge(req.params.slug);
    res.redirect(303, `/admin/albume?sters=${encodeURIComponent(a ? a.nume : "")}${a && a.fel === "tipar" ? "&fel=tipar" : ""}`);
  }));
  app.post("/admin/albume/:slug/tipar", deAici, dinAdmin(async (req, res) => {
    await schimba(req.params.slug, (x) => {
      if (x.tipar) delete x.tipar;
      else if (aprobat(x)) x.tipar = new Date().toISOString();
      else return false;
    });
    res.redirect(303, "/admin/albume");
  }));
};
module.exports.ANUNT_URL = ANUNT_URL;
