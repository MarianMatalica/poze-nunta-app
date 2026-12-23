// Albumele trimise mirilor spre verificare, din aplicatia de machetat (album-studio).
// Fiecare album are un fisier /Evenimente/_album_<slug>.json si un folder /Evenimente/Albume/<slug>
// cu deschiderile ca JPG de ecran. Mirii vad /album/<slug>?k=cheie, scriu observatii sau aproba.
const crypto = require("crypto");
const express = require("express");
const digi = require("./digiStore");
const { getSettings } = require("./settings");

const RADACINA = "/Evenimente";
const FISIER = /^[a-f0-9]{20}\.jpg$/;
const SLUG = /^[a-z0-9-]{3,120}$/;
const MAX_DESCHIDERI = 120;
const MAX_TRIMITERI = 60;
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

const folder = (slug) => `${RADACINA}/Albume/${slug}`;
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

  // ---------- pentru aplicatia de albume ----------
  const api = express.Router();
  api.use((req, res, next) => {
    cors(res);
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Album-Cheie");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE");
    res.setHeader("Access-Control-Max-Age", "86400");
    res.setHeader("Cache-Control", "no-store");
    if (req.method === "OPTIONS") return res.status(204).end();
    if (!cheieAplicatie()) return res.status(503).json({ ok: false, error: "Pe server lipsește parola de admin." });
    if (!egal(req.get("X-Album-Cheie"), cheieAplicatie())) return res.status(401).json({ ok: false, error: "Cheia nu e bună." });
    next();
  });
  const stare = async (a) => ({ ok: true, slug: a.slug, nume: a.nume, versiune: a.versiune, trimisLa: a.trimisLa, link: await linkMiri(a), trimiteri: a.trimiteri, aprobat: aprobat(a), extra: spusExtra(a.extra), deschideri: a.deschideri });

  api.get("/", (req, res) => res.json({ ok: true }));
  api.post("/", prins(async (req, res) => {
    const nume = text(req.body.nume, 80);
    if (!nume) return res.status(400).json({ ok: false, error: "Scrie numele mirilor." });
    const slug = `${digi.slugify(nume).slice(0, 60) || "album"}-${crypto.randomBytes(3).toString("hex")}`;
    const a = { slug, cheie: crypto.randomBytes(12).toString("hex"), nume, versiune: 0, creat: new Date().toISOString(), deschideri: [], trimiteri: [] };
    await digi.saveJson(numeJson(slug), a);
    memorie.set(slug, { a, pana: Date.now() + 60 * 1000 });
    res.json(await stare(a));
  }));
  // ---------- fisierele de tipar ----------
  // Aplicatia face un singur zip (deschiderile si coperta) si il urca direct pe Digi, fara sa treaca prin server.
  // Tipografia il ia de pe /tipar/<slug>?k=cheie. Inregistrarea sta ca a unui album, cu fel: "tipar".
  const stareTipar = async (a) => ({ ok: true, slug: a.slug, nume: a.nume, link: await linkMiri(a, "tipar"), zip: a.zip || null });
  const nr = (v, max) => Math.min(max, Math.max(0, Number(v) || 0));
  api.post("/tipar", prins(async (req, res) => {
    const nume = text(req.body.nume, 80);
    if (!nume) return res.status(400).json({ ok: false, error: "Scrie numele mirilor." });
    let a = await tipar(req.body.slug);
    if (!a) {
      const slug = `${digi.slugify(nume).slice(0, 60) || "album"}-${crypto.randomBytes(3).toString("hex")}`;
      a = { slug, fel: "tipar", cheie: crypto.randomBytes(12).toString("hex"), nume, versiune: 0, creat: new Date().toISOString(), deschideri: [], trimiteri: [] };
      await digi.saveJson(numeJson(slug), a);
      memorie.set(slug, { a, pana: Date.now() + 60 * 1000 });
    }
    const pag = String(req.body.pag || "").split("x").map((v) => Math.round(nr(v, 100))); // „23x30”; aplicatia mai veche trimitea doar latimea paginii patrate
    const f = `${digi.slugify(nume).slice(0, 60) || "album"}-${pag[0]}x${pag[1] || pag[0]}-varianta-${(a.zip ? a.zip.v : 0) + 1}.zip`;
    res.json({ ok: true, slug: a.slug, f, urca: await digi.uploadLinkFor(folder(a.slug)) });
  }));
  api.post("/:slug/tipar", prins(async (req, res) => {
    const slug = req.params.slug, b = req.body, f = String(b.f || ""), marime = Number(b.marime);
    if (!(await tipar(slug))) return res.status(404).json({ ok: false, error: "Linkul nu mai e pe server." });
    const sus = await digi.folderFiles(folder(slug));
    if (!/\.zip$/.test(f) || !sus.some((x) => x.name === f && x.size === marime)) return res.status(409).json({ ok: false, error: "Fișierele nu au ajuns întregi pe Digi. Încearcă din nou." });
    const a = await schimba(slug, (n) => {
      n.nume = text(b.nume, 80) || n.nume;
      n.zip = { f, marime, v: (n.zip ? n.zip.v : 0) + 1, la: new Date().toISOString(), deschideri: Math.round(nr(b.deschideri, 500)), coperta: !!b.coperta, W: nr(b.W, 300), H: nr(b.H, 300), bx: nr(b.bx, 10), by: nr(b.by, 10) };
    });
    res.json(await stareTipar(a));
    for (const x of sus) if (x.name !== f) await digi.removeFile(`${folder(slug)}/${x.name}`).catch((e) => console.error("Tipar, curatare:", e.message));
  }));
  api.get("/:slug", prins(async (req, res) => {
    const a = await citeste(req.params.slug);
    if (!a) return res.status(404).json({ ok: false, error: "Albumul nu mai e pe server." });
    if (a.fel === "tipar") return res.json(await stareTipar(a));
    res.json({ ...(await stare(a)), fisiere: req.query.fisiere ? (await digi.folderFiles(folder(a.slug))).map((f) => f.name) : undefined });
  }));
  api.post("/:slug/foto/:f", express.raw({ type: "image/jpeg", limit: "8mb" }), prins(async (req, res) => {
    const a = await citeste(req.params.slug), b = req.body;
    if (!a || !FISIER.test(req.params.f)) return res.status(404).json({ ok: false, error: "Albumul nu mai e pe server." });
    if (!Buffer.isBuffer(b) || b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8) return res.status(400).json({ ok: false, error: "Fișierul nu e o poză JPG." });
    await digi.saveFile(folder(a.slug), req.params.f, b);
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
    if (!(await citeste(slug))) return res.status(404).json({ ok: false, error: "Albumul nu mai e pe server." });
    const sus = new Set((await digi.folderFiles(folder(slug))).map((f) => f.name));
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
    for (const f of sus) if (!folosite.has(f)) await digi.removeFile(`${folder(slug)}/${f}`).catch((e) => console.error("Album, curatare:", e.message));
  }));
  const sterge = (slug) => peRand(slug, async () => {
    for (const f of await digi.folderFiles(RADACINA)) if (f.name === numeJson(slug)) await digi.removeFile(`${RADACINA}/${f.name}`);
    memorie.delete(slug);
    await digi.removeFile(folder(slug));
  });
  api.delete("/:slug", prins(async (req, res) => {
    if (!SLUG.test(req.params.slug)) return res.status(404).json({ ok: false });
    await sterge(req.params.slug);
    res.json({ ok: true });
  }));
  app.use("/api/albume", api);

  // ---------- pentru miri ----------
  const alMirilor = async (req) => {
    const a = await citeste(req.params.slug);
    return a && a.versiune > 0 && egal(req.query.k, a.cheie) ? a : null;
  };
  app.get("/album/:slug", async (req, res) => {
    try {
      const a = await alMirilor(req);
      res.setHeader("Cache-Control", "no-store");
      if (!a) return res.status(404).send("Linkul nu este bun sau albumul nu mai este online. Scrieți-mi și vă trimit altul. Marian");
      const settings = await getSettings();
      const date = { slug: a.slug, k: a.cheie, versiune: a.versiune, raport: a.raport || 2, trimiteri: a.trimiteri, deschideri: a.deschideri, coperta: a.coperta || null, extra: a.extra || null, tipar: !!a.tipar, preturi: PRETURI };
      res.render("album", { nume: a.nume, settings, date: JSON.stringify(date).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, " ") });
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
      const b = await digi.getBuffer(`${folder(a.slug)}/${req.params.f}`);
      res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
      res.type("jpg").send(b);
    } catch (err) {
      console.error("Poza din album:", err.message);
      res.status(404).end();
    }
  });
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
    anunta(n, t).catch((e) => console.error("E-mail album:", e.message)); // observatia e salvata oricum
  }));

  // Albumele in plus: doar dupa aprobare si pana merge albumul la tipar. Nu se plateste nimic aici.
  app.post("/album/:slug/extra", prins(async (req, res) => {
    const a = await alMirilor(req);
    if (!a) return res.status(404).json({ ok: false, error: "Linkul nu mai e bun." });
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
  app.get("/tipar/:slug", pentruTipografie(async (a, res) => res.render("tipar", { a, z: a.zip, settings: await getSettings() })));
  app.get("/tipar/:slug/fisiere", pentruTipografie(async (a, res) => res.redirect(302, await digi.fileLink(`${folder(a.slug)}/${a.zip.f}`))));

  // ---------- admin (parola se cere deja pe /admin) ----------
  app.get("/admin/albume", async (req, res) => {
    try {
      const nume = (await digi.folderFiles(RADACINA)).map((f) => /^_album_([a-z0-9-]+)\.json$/.exec(f.name)).filter(Boolean).map((m) => m[1]);
      const albume = [], fisiere = [];
      for (const s of nume) { const a = await citeste(s); if (a && a.fel === "tipar") fisiere.push({ slug: s, nume: a.nume, creat: a.creat, zip: a.zip || null, link: await linkMiri(a, "tipar") }); else if (a) albume.push({ slug: s, extra: spusExtra(a.extra), tipar: a.tipar || null, nume: a.nume, versiune: a.versiune, trimisLa: a.trimisLa, link: await linkMiri(a), aprobat: aprobat(a), observatii: a.trimiteri.filter((t) => t.tip === "observatii").length }); }
      albume.sort((a, b) => String(b.trimisLa || "").localeCompare(String(a.trimisLa || "")));
      const cand = (x) => String((x.zip && x.zip.la) || x.creat);
      fisiere.sort((a, b) => cand(b).localeCompare(cand(a)));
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
