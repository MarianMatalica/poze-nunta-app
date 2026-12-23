require("dotenv").config();
const express = require("express");
const multer = require("multer");
const basicAuth = require("express-basic-auth");
const QRCode = require("qrcode");
const { qrMarca } = require("./lib/qr-marca");
const path = require("path");
const crypto = require("crypto");

const digi = require("./lib/digiStore");

// plasa de siguranta: o eroare neprinsă nu trebuie sa opreasca tot serverul
process.on("unhandledRejection", (err) => {
  console.error("Unhandled rejection:", err);
});

const app = express();
// textul din Setari, cu numele mirilor si ale fotografului puse in locul lui {mireasa} etc.
app.locals.text = (s, cheie, event = {}) =>
  umple(s[cheie], { mireasa: event.mireasa, mire: event.mire, fotograf: s.fotograf, site: String(s.site || "").replace(/^https?:\/\//, "").replace(/\/$/, ""), instagram: s.instagram });
const teme = require("./lib/teme");
app.locals.temaCss = teme.css;
app.locals.temaPaleta = teme.paleta;
app.locals.temaStilCabina = teme.stilCabina;
app.locals.TEME = teme.TEME;
app.locals.cheieTema = teme.cheieTema;
const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.static(path.join(__dirname, "public")));
// biblioteca 3D pentru cabina (se incarca doar la modelele 3D)
app.get("/vendor/three.module.min.js", (req, res) => {
  res.setHeader("Cache-Control", "public, max-age=604800");
  res.type("application/javascript").sendFile(path.join(__dirname, "node_modules/three/build/three.module.min.js"));
});
app.use(express.urlencoded({ extended: true }));

app.use(express.json({ limit: "100kb" }));

const { getSettings, saveSettings, TEXTE, umple, POT_FI_GOALE } = require("./lib/settings");
const os = require("os");
const fs = require("fs");

// --- reguli pentru fisiere ---
function fileKind(mime, name) {
  const ext = (path.extname(name || "") || "").toLowerCase();
  if ((mime || "").startsWith("image/") || [".heic", ".heif", ".jpg", ".jpeg", ".png", ".webp"].includes(ext)) return "foto";
  if ((mime || "").startsWith("video/") || [".mov", ".mp4", ".m4v", ".3gp", ".webm"].includes(ext)) return "video";
  return null;
}

function namePrefix(nume) {
  const raw = (nume || "").trim();
  if (!raw) return "anonim";
  return digi.slugify(raw).split("-").filter(Boolean).slice(0, 3).join("-") || "anonim";
}

function safeFilename(nume, originalName, kind) {
  let ext = (path.extname(originalName || "") || "").toLowerCase().replace(/[^.a-z0-9]/g, "");
  if (!ext || ext.length > 6) ext = kind === "video" ? ".mp4" : ".jpg";
  const time = new Date().toISOString().replace(/[:.]/g, "-");
  return `${namePrefix(nume)}_${time}_${crypto.randomBytes(3).toString("hex")}${ext}`;
}

// Spatiu rezervat de trimiterile in curs (ca limita sa tina si cand trimit mai multi deodata).
const pending = new Map(); // slug -> [{ bytes, until }]
function pendingBytes(slug) {
  const now = Date.now();
  const list = (pending.get(slug) || []).filter((r) => r.until > now);
  pending.set(slug, list);
  return list.reduce((s, r) => s + r.bytes, 0);
}
function reserve(slug, bytes) {
  const list = pending.get(slug) || [];
  list.push({ bytes, until: Date.now() + 30 * 60 * 1000 });
  pending.set(slug, list);
}

// Folosirea spatiului, tinuta 30 de secunde ca sa nu intrebam Digi la fiecare cerere.
const usageCache = new Map();
async function cachedUsage(event) {
  const hit = usageCache.get(event.slug);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = await digi.eventUsage(event);
  usageCache.set(event.slug, { value, until: Date.now() + 30 * 1000 });
  return value;
}

// Verifica fisierele inainte de trimitere. Intoarce eroare sau null.
async function checkFiles(event, files) {
  const settings = await getSettings();
  let total = 0;
  for (const f of files) {
    const kind = fileKind(f.type, f.name);
    if (!kind) return `„${f.name}” nu e poză sau video.`;
    if (kind === "video" && !event.allowVideo) return "La acest eveniment se pot trimite doar poze.";
    const maxMB = kind === "video" ? settings.maxVideoMB : settings.maxFotoMB;
    if (f.size > maxMB * 1024 * 1024) {
      return `„${f.name}” are peste ${maxMB} MB. ${kind === "video" ? "Încearcă un video mai scurt." : ""}`.trim();
    }
    total += f.size || 0;
  }
  if (event.quotaGB) {
    const used = (await cachedUsage(event)).bytes + pendingBytes(event.slug);
    const limit = event.quotaGB * 1024 ** 3;
    if (used + total > limit) {
      const left = limit - used;
      if (left < 20 * 1024 * 1024) {
        return "Spațiul pentru acest eveniment s-a umplut. Mulțumim că ai vrut să trimiți!";
      }
      const loc = left >= 1024 ** 3 ? `${(left / 1024 ** 3).toFixed(1).replace(".", ",")} GB` : `${Math.floor(left / 1024 ** 2)} MB`;
      return `Mai e loc doar pentru ${loc}. Alege mai puține fișiere sau filmări mai scurte.`;
    }
  }
  return null;
}

// Evenimentele arhivate (materialele sterse de pe Digi) nu mai sunt deschise publicului.
async function eventPublic(slug) {
  const ev = await digi.getEvent(slug);
  return ev && !ev.arhivat ? ev : null;
}

// =====================================================
// PAGINA PUBLICA (ce scaneaza invitatii)
// =====================================================
app.get("/u/:slug", async (req, res) => {
  try {
    const event = await eventPublic(req.params.slug);
    if (!event) {
      return res.status(404).send("Acest link nu mai este valabil.");
    }
    const settings = await getSettings();
    res.setHeader("Cache-Control", "no-store");
    res.render("upload", { event, settings });
  } catch (err) {
    console.error(err);
    res.status(500).send("A aparut o eroare. Incearca din nou in cateva minute.");
  }
});

// 1. Telefonul spune ce vrea sa trimita; primeste nume de fisier si link de incarcare direct pe Digi.
app.post("/api/prepare/:slug", async (req, res) => {
  try {
    const event = await eventPublic(req.params.slug);
    if (!event) return res.status(404).json({ ok: false, error: "Linkul nu mai este valabil." });
    const files = Array.isArray(req.body.files) ? req.body.files : [];
    if (!files.length) return res.status(400).json({ ok: false, error: "Alege cel puțin un fișier." });
    const maxFisiere = (await getSettings()).maxFisiere;
    if (files.length > maxFisiere) {
      return res.status(400).json({ ok: false, error: `Poți trimite cel mult ${maxFisiere}${maxFisiere % 100 >= 20 || maxFisiere % 100 === 0 ? " de" : ""} fișiere o dată.` });
    }
    const problem = await checkFiles(event, files);
    if (problem) return res.status(400).json({ ok: false, error: problem });

    const folders = digi.eventFolders(event);
    // Linkurile de incarcare se cer cate 6 deodata, ca pregatirea sa nu dureze la multe fisiere.
    const out = new Array(files.length);
    let urmatorul = 0;
    const lucrator = async () => {
      while (urmatorul < files.length) {
        const i = urmatorul++;
        const f = files[i];
        const kind = fileKind(f.type, f.name);
        const folder = kind === "video" ? folders.video : folders.foto;
        const filename = safeFilename(req.body.nume, f.name, kind);
        let link = null;
        try {
          link = await digi.uploadLinkFor(folder);
        } catch (e) {
          console.error("Link de incarcare:", e.message);
        }
        out[i] = { kind, filename, link };
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, files.length) }, lucrator));
    reserve(event.slug, files.reduce((s, f) => s + (f.size || 0), 0));
    res.json({ ok: true, files: out });
  } catch (err) {
    console.error("Eroare /api/prepare:", err);
    res.status(500).json({ ok: false, error: "Nu am putut pregăti trimiterea. Încearcă din nou." });
  }
});

// 1b. Dupa trimitere, telefonul spune ce poze au ajuns; facem miniaturile in fundal,
// ca pagina mirilor sa le aiba gata.
app.post("/api/gata/:slug", async (req, res) => {
  res.json({ ok: true });
  try {
    const event = await eventPublic(req.params.slug);
    if (!event) return;
    const max = (await getSettings()).maxFisiere;
    const nume = (Array.isArray(req.body.files) ? req.body.files : [])
      .slice(0, max)
      .filter((n) => typeof n === "string" && /^[a-z0-9-]+_[0-9TZ-]+_[a-f0-9]{6}\.[a-z0-9]{1,6}$/.test(n));
    for (const n of nume) miniatura(event, n).catch((e) => console.error("Miniatura in fundal:", n, e.message));
    // acordul invitatului pentru fotograf: un fisier mic in folderul Acorduri al nuntii
    const reNume = /^[a-z0-9-]+_[0-9TZ-]+_[a-f0-9]{6}\.[a-z0-9]{1,6}$/;
    const toate = (Array.isArray(req.body.toate) ? req.body.toate : []).slice(0, max).filter((n) => typeof n === "string" && reNume.test(n));
    if (req.body.acord === true && toate.length) {
      const cine = String(req.body.nume || "").trim().slice(0, 60) || "Fără nume";
      const acum = new Date();
      const ora = new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(acum);
      const text = `${cine} a fost de acord ca fotograful să folosească fișierele de mai jos (${ora}):\n\n${toate.join("\n")}\n`;
      const fisier = safeFilename(cine, "acord.txt", "foto");
      await digi.saveFile(`${digi.eventFolders(event).base}/Acorduri`, fisier, Buffer.from(text, "utf8"));
    }
  } catch (e) {
    console.error("Eroare /api/gata:", e.message);
  }
});

// 2. Daca trimiterea directa n-a mers, verificam daca fisierul a ajuns totusi.
app.get("/api/exists/:slug", async (req, res) => {
  try {
    const event = await eventPublic(req.params.slug);
    if (!event) return res.status(404).json({ ok: false });
    const kind = req.query.kind === "video" ? "video" : "foto";
    const name = String(req.query.f || "");
    if (!/^[a-z0-9-]+_[0-9TZ-]+_[a-f0-9]{6}\.[a-z0-9]{1,6}$/.test(name)) return res.json({ ok: true, exists: false });
    const folders = digi.eventFolders(event);
    const exists = await digi.fileExists(kind === "video" ? folders.video : folders.foto, name);
    res.json({ ok: true, exists });
  } catch (err) {
    res.json({ ok: true, exists: false });
  }
});

// 3. Varianta de rezerva: fisierul trece prin server (salvat pe disc, nu in memorie).
const diskUpload = multer({
  storage: multer.diskStorage({ destination: os.tmpdir() }),
  limits: { fileSize: 2 * 1024 * 1024 * 1024, files: 1 },
});

app.post("/api/upload-file/:slug", (req, res) => {
  diskUpload.single("file")(req, res, async (err) => {
    const tmp = req.file && req.file.path;
    const cleanup = () => tmp && fs.promises.unlink(tmp).catch(() => {});
    if (err) {
      cleanup();
      return res.status(400).json({ ok: false, error: "Fișierul e prea mare." });
    }
    try {
      const event = await eventPublic(req.params.slug);
      if (!event) return res.status(404).json({ ok: false, error: "Linkul nu mai este valabil." });
      if (!req.file) return res.status(400).json({ ok: false, error: "Nu a ajuns niciun fișier." });
      const f = { name: req.file.originalname, type: req.file.mimetype, size: req.file.size };
      const kind = fileKind(f.type, f.name);
      if (!kind || (kind === "video" && !event.allowVideo)) {
        return res.status(400).json({ ok: false, error: "Tipul fișierului nu e acceptat." });
      }
      const s = await getSettings();
      const maxMB = kind === "video" ? s.maxVideoMB : s.maxFotoMB;
      if (f.size > maxMB * 1024 * 1024) {
        return res.status(400).json({ ok: false, error: `Fișierul are peste ${maxMB} MB.` });
      }
      const wanted = String(req.body.filename || "");
      const filename = /^[a-z0-9-]+_[0-9TZ-]+_[a-f0-9]{6}\.[a-z0-9]{1,6}$/.test(wanted)
        ? wanted
        : safeFilename(req.body.nume, f.name, kind);
      const folders = digi.eventFolders(event);
      const blob = await fs.openAsBlob(tmp);
      await digi.saveFile(kind === "video" ? folders.video : folders.foto, filename, blob);
      res.json({ ok: true });
    } catch (e) {
      console.error("Eroare /api/upload-file:", e);
      res.status(500).json({ ok: false, error: "Nu am putut salva fișierul. Încearcă din nou." });
    } finally {
      cleanup();
    }
  });
});

// Mesaje pentru miri: fiecare mesaj e un fisier separat in folderul Mesaje.
app.post("/api/message/:slug", async (req, res) => {
  try {
    const event = await eventPublic(req.params.slug);
    if (!event) return res.status(404).json({ ok: false, error: "Linkul nu mai este valabil." });
    const text = String(req.body.text || "").trim().slice(0, 2000);
    const nume = String(req.body.nume || "").trim().slice(0, 80);
    if (text.length < 2) return res.status(400).json({ ok: false, error: "Scrie câteva cuvinte înainte să trimiți." });
    const time = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `${time}_${namePrefix(nume)}_${crypto.randomBytes(3).toString("hex")}.json`;
    const body = JSON.stringify({ nume, text, data: new Date().toISOString() }, null, 2);
    await digi.saveFile(digi.eventFolders(event).mesaje, filename, body);
    res.json({ ok: true });
  } catch (err) {
    console.error("Eroare /api/message:", err);
    res.status(500).json({ ok: false, error: "Mesajul nu a putut fi trimis. Încearcă din nou." });
  }
});

// =====================================================
// ADMIN (protejat cu user/parola din .env)
// =====================================================
const adminAuth = basicAuth({
  users: { [process.env.ADMIN_USER || "admin"]: process.env.ADMIN_PASSWORD || "schimba-asta" },
  challenge: true,
  realm: "Poze Nunta Admin",
});

app.use("/admin", adminAuth);

// --- ajutoare pentru admin ---
const TZ = "Europe/Bucharest";
function oraRo(ms) {
  return new Intl.DateTimeFormat("ro-RO", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", hour12: false }).format(new Date(ms));
}
function marime(b) {
  if (!b) return "0 MB";
  return b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2).replace(".", ",")} GB` : `${Math.max(1, Math.round(b / 1024 ** 2))} MB`;
}
function invitatDin(nume, esteMesaj) {
  const parti = nume.split("_");
  return (esteMesaj ? parti[1] : parti[0]) || "anonim";
}
// "a-b" -> "A B"
function numeFrumos(prefix) {
  if (prefix === "anonim") return "Fără nume";
  return prefix.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

async function rezumat(event) {
  const c = await digi.eventContents(event);
  const sum = (l) => l.reduce((s, x) => s + (x.size || 0), 0);
  const invitati = new Map();
  const adauga = (prefix, camp, bytes) => {
    const r = invitati.get(prefix) || { nume: numeFrumos(prefix), foto: 0, video: 0, mesaje: 0, bytes: 0 };
    r[camp]++;
    r.bytes += bytes || 0;
    invitati.set(prefix, r);
  };
  c.foto.forEach((f) => adauga(invitatDin(f.name), "foto", f.size));
  c.video.forEach((f) => adauga(invitatDin(f.name), "video", f.size));
  c.mesaje.forEach((f) => adauga(invitatDin(f.name, true), "mesaje", 0));
  const peOre = new Map();
  [...c.foto, ...c.video].forEach((f) => {
    if (!f.modified) return;
    const k = oraRo(f.modified);
    peOre.set(k, (peOre.get(k) || 0) + 1);
  });
  const ore = [...peOre.entries()].sort((a, b) => {
    const p = (s) => s.replace(/(\d+)\.(\d+),? (\d+)/, "$2$1$3");
    return p(a[0]).localeCompare(p(b[0]));
  });
  const bytes = sum(c.foto) + sum(c.video);
  return {
    foto: c.foto.length,
    video: c.video.length,
    mesaje: c.mesaje.length,
    bytes,
    marime: marime(bytes),
    fotoMarime: marime(sum(c.foto)),
    videoMarime: marime(sum(c.video)),
    procent: event.quotaGB ? Math.min(100, Math.round((bytes / (event.quotaGB * 1024 ** 3)) * 100)) : null,
    invitati: [...invitati.values()].sort((a, b) => b.foto + b.video - (a.foto + a.video) || b.mesaje - a.mesaje),
    ore,
    maxOra: Math.max(1, ...ore.map((o) => o[1])),
    ultimul: Math.max(0, ...[...c.foto, ...c.video].map((f) => f.modified || 0)),
  };
}

// Serverul e treaz in ziua nuntii si a doua zi (de la 00:00 la 24:00, ora Romaniei).
// Ultima zi se poate prelungi din setarile nuntii (treazPana), cel mult 30 de zile dupa nunta.
const PRELUNGIRE_MAX = 30;
function ziDupa(data, n) {
  return new Date(new Date(`${data}T12:00:00Z`).getTime() + n * 24 * 3600 * 1000).toISOString().slice(0, 10);
}
function perioadaImplicita(data, treazPana) {
  const ultima = /^\d{4}-\d{2}-\d{2}$/.test(treazPana || "") && treazPana > data ? treazPana : ziDupa(data, 1);
  return { activDe: `${data}T00:00`, activPana: `${ziDupa(ultima, 1)}T00:00`, ziuaUrmatoare: ziDupa(data, 1), ultimaZi: ultima, maxZi: ziDupa(data, PRELUNGIRE_MAX) };
}

// Linkurile date invitatilor si mirilor trec prin pagina de asteptare (daca e setata),
// care arata un mesaj cat timp porneste serverul.
function linkPublic(settings, cale) {
  const a = String(settings.asteptare || "").trim();
  return a ? `${a.replace(/#.*$/, "")}#${cale}` : `${BASE_URL}/${cale}`;
}

function cheieNoua() {
  return crypto.randomBytes(9).toString("base64url");
}

function eroareAdmin(res, err, ce) {
  console.error(`Eroare admin (${ce}):`, err);
  res.status(500).send(`Nu am putut ${ce}. Detaliu: ${err.message}`);
}

app.get("/admin", async (req, res) => {
  try {
    const events = [...(await digi.loadEvents())];
    events.sort((a, b) => String(b.data).localeCompare(String(a.data)));
    const active = events.filter((e) => !e.arhivat);
    const arhivate = events.filter((e) => e.arhivat).sort((a, b) => String(b.arhivat.la).localeCompare(String(a.arhivat.la)));
    const rezumate = await Promise.all(active.map((ev) => rezumat(ev).catch(() => null)));
    res.render("admin", { events: active, rezumate, arhivate, marime, arhivatAcum: req.query.arhivat === "1", scosAcum: req.query.scos === "1", baseUrl: BASE_URL });
  } catch (err) {
    eroareAdmin(res, err, "citi evenimentele de pe Digi Storage");
  }
});

app.post("/admin/events", async (req, res) => {
  try {
    const { mireasa, mire, data, allowVideo, quotaGB } = req.body;
    if (!mireasa || !mire || !data) {
      return res.status(400).send("Completeaza toate campurile.");
    }
    const ev = await digi.createEvent({ mireasa: mireasa.trim(), mire: mire.trim(), data, allowVideo: allowVideo === "on", quotaGB });
    await digi.updateEvent(ev.slug, { ...teme.dinFormular(req.body), cabinaPornita: true });
    res.redirect(`/admin/events/${ev.slug}#cabina`);
  } catch (err) {
    eroareAdmin(res, err, "crea evenimentul pe Digi Storage");
  }
});

app.get("/admin/events/:slug", async (req, res) => {
  try {
    let event = await digi.getEvent(req.params.slug);
    if (!event) return res.status(404).send("Nu exista.");
    if (!event.cheieMiri) event = await digi.updateEvent(event.slug, { cheieMiri: cheieNoua() });
    const r = await rezumat(event);
    const settings = await getSettings();
    res.render("admin-event", {
      event,
      r,
      settings,
      baseUrl: BASE_URL,
      linkInvitati: linkPublic(settings, `u/${event.slug}`),
      linkMiri: linkPublic(settings, `miri/${event.slug}?k=${event.cheieMiri}`),
      perioada: perioadaImplicita(event.data, event.treazPana),
      salvat: req.query.salvat === "1",
      curatat: req.query.curatat === "1",
      marime,
    });
  } catch (err) {
    eroareAdmin(res, err, "deschide evenimentul");
  }
});

app.post("/admin/events/:slug", async (req, res) => {
  try {
    const b = req.body;
    const patch = {
      allowVideo: b.allowVideo === "on",
      quotaGB: Number(b.quotaGB) > 0 ? Number(b.quotaGB) : null,
      indemn: String(b.indemn || "").trim().slice(0, 400),
    };
    // pana cand sta serverul treaz: gol sau ziua de dupa nunta = implicit
    const ev0 = await digi.getEvent(req.params.slug);
    if (!ev0) return res.status(404).send("Nu exista.");
    const tp = String(b.treazPana || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(tp) && tp > ziDupa(ev0.data, 1)) {
      patch.treazPana = tp > ziDupa(ev0.data, PRELUNGIRE_MAX) ? ziDupa(ev0.data, PRELUNGIRE_MAX) : tp;
    } else {
      patch.treazPana = null;
    }
    const ev = await digi.updateEvent(req.params.slug, patch);
    if (!ev) return res.status(404).send("Nu exista.");
    res.redirect(`/admin/events/${ev.slug}?salvat=1`);
  } catch (err) {
    eroareAdmin(res, err, "salva evenimentul");
  }
});

// Poza de coperta (micsorata in browser inainte de trimitere)
const copertaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
});
app.post("/admin/events/:slug/coperta", copertaUpload.single("coperta"), async (req, res) => {
  try {
    const event = await digi.getEvent(req.params.slug);
    if (!event) return res.status(404).send("Nu exista.");
    const folders = digi.eventFolders(event);
    if (req.body.sterge === "1") {
      if (event.coperta) await digi.removeFile(`${folders.base}/${event.coperta}`).catch(() => {});
      await digi.updateEvent(event.slug, { coperta: null });
      return res.redirect(`/admin/events/${event.slug}?salvat=1`);
    }
    if (!req.file || !req.file.mimetype.startsWith("image/")) {
      return res.status(400).send("Alege o poza.");
    }
    const name = `coperta-${crypto.randomBytes(4).toString("hex")}.jpg`;
    await digi.saveFile(folders.base, name, req.file.buffer);
    if (event.coperta) await digi.removeFile(`${folders.base}/${event.coperta}`).catch(() => {});
    await digi.updateEvent(event.slug, { coperta: name });
    copertaCache.delete(event.slug);
    res.redirect(`/admin/events/${event.slug}?salvat=1`);
  } catch (err) {
    eroareAdmin(res, err, "salva poza de copertă");
  }
});

// Cabina foto: poza mirilor (alta decat coperta, daca vrei), stilul si daca e pornita.
// tema de culori a nuntii (pagina invitatilor, cabina, pagina mirilor)
app.post("/admin/events/:slug/tema", async (req, res) => {
  try {
    const event = await digi.getEvent(req.params.slug);
    if (!event) return res.status(404).send("Nu exista.");
    await digi.updateEvent(event.slug, teme.dinFormular(req.body));
    res.redirect(`/admin/events/${event.slug}?salvat=1#culori`);
  } catch (err) {
    eroareAdmin(res, err, "salva culorile");
  }
});

app.post("/admin/events/:slug/cabina", copertaUpload.single("poza"), async (req, res) => {
  try {
    const event = await digi.getEvent(req.params.slug);
    if (!event) return res.status(404).send("Nu exista.");
    const folders = digi.eventFolders(event);
    const patch = { cabinaPornita: req.body.pornita === "on" };
    if (req.body.sterge === "1") {
      if (event.cabinaPoza) await digi.removeFile(`${folders.base}/${event.cabinaPoza}`).catch(() => {});
      patch.cabinaPoza = null;
    } else if (req.file) {
      if (!req.file.mimetype.startsWith("image/")) return res.status(400).send("Alege o poza.");
      const name = `cabina-${crypto.randomBytes(4).toString("hex")}.jpg`;
      await digi.saveFile(folders.base, name, req.file.buffer);
      if (event.cabinaPoza) await digi.removeFile(`${folders.base}/${event.cabinaPoza}`).catch(() => {});
      patch.cabinaPoza = name;
    }
    await digi.updateEvent(event.slug, patch);
    copertaCache.delete(`${event.slug}#cabina`);
    res.redirect(`/admin/events/${event.slug}?salvat=1#cabina`);
  } catch (err) {
    eroareAdmin(res, err, "salva cabina foto");
  }
});

app.post("/admin/events/:slug/cheie", async (req, res) => {
  try {
    const ev = await digi.updateEvent(req.params.slug, { cheieMiri: cheieNoua() });
    if (!ev) return res.status(404).send("Nu exista.");
    galerieCache.delete(ev.slug);
    res.redirect(`/admin/events/${ev.slug}?salvat=1#miri`);
  } catch (err) {
    eroareAdmin(res, err, "schimba linkul mirilor");
  }
});

app.get("/admin/events/:slug/qr.png", async (req, res) => {
  try {
    const event = await digi.getEvent(req.params.slug);
    if (!event) return res.status(404).send("Nu exista.");
    const url = linkPublic(await getSettings(), `u/${event.slug}`);
    const marca = req.query.marca === "1";
    const buffer = marca
      ? await qrMarca(url)
      : await QRCode.toBuffer(url, { width: 1200, margin: 2, color: { dark: "#1c2624", light: "#ffffff" } });
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Content-Disposition", `attachment; filename="cod-${marca ? "marianm-" : ""}${event.slug}.png"`);
    res.send(buffer);
  } catch (err) {
    eroareAdmin(res, err, "genera codul QR");
  }
});

// Sterge tot ce e pe Digi pentru un eveniment si il trece la arhivate.
// Evenimentul ramane in lista, cu ce a avut si cand a fost sters.
app.post("/admin/events/:slug/sterge", async (req, res) => {
  try {
    const event = await digi.getEvent(req.params.slug);
    if (!event) return res.status(404).send("Nu exista.");
    if (String(req.body.confirmare || "").trim().toLowerCase() !== "sterge") {
      return res.status(400).send("Scrie „sterge” în căsuță ca să confirmi.");
    }
    const f = digi.eventFolders(event);
    // siguranta: stergem doar in folderul acestei nunti, niciodata /Evenimente intreg
    const sigur = (cale) => typeof cale === "string" && /^\/Evenimente\/[^/_][^/]*(\/|$)/.test(cale) && !cale.includes("..");
    if (!event.folderName || !String(event.folderName).trim() || ![f.foto, f.video, f.mesaje, f.miniaturi, f.base].every(sigur)) {
      return res.status(400).send("Nu șterg: folderul acestui eveniment nu arată cum mă aștept. Șterge-l de mână din Digi.");
    }
    // la un eveniment deja arhivat doar mai stergem ce a ramas, fara sa schimbam jurnalul
    const r = event.arhivat ? null : await rezumat(event);
    // intai folderele (unele evenimente vechi le pot avea in alta parte), apoi folderul nuntii
    for (const cale of [f.foto, f.video, f.mesaje, f.miniaturi, f.base]) {
      await digi.removeFile(cale);
    }
    galerieCache.delete(event.slug);
    copertaCache.delete(event.slug);
    for (const [k, v] of [...miniCache.entries()]) {
      if (!k.startsWith(`${event.slug}/`)) continue;
      if (Buffer.isBuffer(v)) miniBytes -= v.length;
      miniCache.delete(k);
    }
    if (event.arhivat) return res.redirect(`/admin/events/${event.slug}?curatat=1`);
    await digi.updateEvent(event.slug, {
      arhivat: {
        la: new Date().toISOString(),
        foto: r.foto,
        video: r.video,
        mesaje: r.mesaje,
        bytes: r.bytes,
        invitati: r.invitati.length,
        folder: event.folderName,
      },
      coperta: null,
    });
    res.redirect("/admin?arhivat=1#arhivate");
  } catch (err) {
    eroareAdmin(res, err, "șterge materialele de pe Digi");
  }
});

// Scoate o nunta din lista de arhivate (jurnalul ei dispare definitiv).
app.post("/admin/events/:slug/scoate", async (req, res) => {
  try {
    const event = await digi.getEvent(req.params.slug);
    if (!event) return res.redirect("/admin#arhivate");
    if (!event.arhivat) return res.status(400).send("Se pot scoate doar nunțile arhivate. Șterge întâi materialele de pe Digi.");
    await digi.removeEvent(event.slug);
    res.redirect("/admin?scos=1#arhivate");
  } catch (err) {
    eroareAdmin(res, err, "scoate nunta din arhivă");
  }
});

// Cartonas pentru mese, 9x13 cm, cu codul QR mare
const { cartonas } = require("./lib/cartonas");
app.get("/admin/events/:slug/cartonas.jpg", async (req, res) => {
  try {
    const event = await digi.getEvent(req.params.slug);
    if (!event) return res.status(404).send("Nu exista.");
    const s = await getSettings();
    const marca = req.query.marca === "1";
    const buf = await cartonas({ event, url: linkPublic(s, `u/${event.slug}`), s, marca });
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Content-Disposition", `attachment; filename="cartonas-9x13-${marca ? "marianm-" : ""}${event.slug}.jpg"`);
    res.send(buf);
  } catch (err) {
    eroareAdmin(res, err, "face cartonașul");
  }
});

app.get("/admin/setari", async (req, res) => {
  try {
    res.render("admin-setari", { s: await getSettings(), salvat: req.query.salvat === "1", TEXTE, POT_FI_GOALE });
  } catch (err) {
    eroareAdmin(res, err, "citi setările");
  }
});

app.post("/admin/setari", async (req, res) => {
  try {
    const salvat = await saveSettings(req.body);
    // citim inapoi de pe Digi, ca sa stim sigur ca s-a salvat ce se vede pe pagini
    const pePagina = (await digi.loadJson("_setari.json", {})) || {};
    const diferite = Object.keys(req.body).filter((k) => k in salvat && String(pePagina[k] ?? "") !== String(salvat[k] ?? ""));
    if (diferite.length) {
      console.error("Setari nesalvate pe Digi:", diferite.join(", "));
      return res.status(500).send(`Digi Storage n-a salvat toate setările (${diferite.length}). Încearcă din nou peste un minut.`);
    }
    res.redirect("/admin/setari?salvat=1");
  } catch (err) {
    eroareAdmin(res, err, "salva setările");
  }
});

// =====================================================
// POZA DE COPERTA (publica, tinuta in memorie 30 de minute)
// =====================================================
const copertaCache = new Map();
async function trimitePozaEveniment(res, event, name, cheie) {
  if (!name) return res.status(404).end();
  let hit = copertaCache.get(cheie);
  if (!hit || hit.name !== name || hit.until < Date.now()) {
    const link = await digi.fileLink(`${digi.eventFolders(event).base}/${name}`);
    const r = await fetch(link);
    if (!r.ok) return res.status(404).end();
    hit = { name, buf: Buffer.from(await r.arrayBuffer()), until: Date.now() + 30 * 60 * 1000 };
    copertaCache.set(cheie, hit);
  }
  res.setHeader("Content-Type", "image/jpeg");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.send(hit.buf);
}
app.get("/c/:slug", async (req, res) => {
  try {
    const event = await eventPublic(req.params.slug);
    if (!event) return res.status(404).end();
    await trimitePozaEveniment(res, event, event.coperta, event.slug);
  } catch (err) {
    console.error("Coperta:", err.message);
    res.status(404).end();
  }
});

// =====================================================
// CABINA FOTO: invitatul isi lipeste pozele langa miri, pentru story
// =====================================================
const pozaCabina = (event) => event.cabinaPoza || event.coperta || null;
const cabinaDeschisa = (event) => !!(event && event.cabinaPornita && pozaCabina(event));

app.get("/cb/:slug", async (req, res) => {
  try {
    const event = await eventPublic(req.params.slug);
    if (!cabinaDeschisa(event)) return res.status(404).end();
    await trimitePozaEveniment(res, event, pozaCabina(event), `${event.slug}#cabina`);
  } catch (err) {
    console.error("Poza cabina:", err.message);
    res.status(404).end();
  }
});

app.get("/cabina/:slug", async (req, res) => {
  try {
    const event = await eventPublic(req.params.slug);
    if (!event) return res.status(404).send("Acest link nu mai este valabil.");
    if (!cabinaDeschisa(event)) return res.redirect(`/u/${event.slug}`);
    const settings = await getSettings();
    res.setHeader("Cache-Control", "no-store");
    res.render("cabina", { event, settings });
  } catch (err) {
    console.error(err);
    res.status(500).send("A aparut o eroare. Incearca din nou in cateva minute.");
  }
});

// Imaginea facuta in cabina ajunge si la miri, langa celelalte poze.
const cabinaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 40 * 1024 * 1024, files: 1 },
});
app.post("/api/cabina/:slug", (req, res) => {
  cabinaUpload.single("poza")(req, res, async (err) => {
    try {
      if (err) return res.status(400).json({ ok: false, error: "Imaginea e prea mare." });
      const event = await eventPublic(req.params.slug);
      if (!cabinaDeschisa(event)) return res.status(404).json({ ok: false, error: "Linkul nu mai este valabil." });
      // o imagine (JPG) sau clipul animat (MP4 sau WebM, doar la nuntile cu filmari)
      const tipuri = { "image/jpeg": ["foto", "cabina.jpg"], "video/mp4": ["video", "cabina.mp4"], "video/webm": ["video", "cabina.webm"] };
      const tip = req.file && tipuri[req.file.mimetype];
      if (!tip) return res.status(400).json({ ok: false, error: "Nu a ajuns imaginea." });
      const [kind, numeOriginal] = tip;
      if (kind === "foto" && req.file.size > 8 * 1024 * 1024) return res.status(400).json({ ok: false, error: "Imaginea e prea mare." });
      const greseala = await checkFiles(event, [{ name: numeOriginal, type: req.file.mimetype, size: req.file.size }]);
      if (greseala) return res.status(400).json({ ok: false, error: greseala });
      const filename = safeFilename(req.body.nume || "cabina", numeOriginal, kind);
      const folders = digi.eventFolders(event);
      await digi.saveFile(kind === "video" ? folders.video : folders.foto, filename, req.file.buffer);
      galerieCache.delete(event.slug);
      usageCache.delete(event.slug);
      res.json({ ok: true });
      if (kind === "foto") miniatura(event, filename).catch((e) => console.error("Miniatura cabina:", e.message));
    } catch (e) {
      console.error("Eroare /api/cabina:", e);
      if (!res.headersSent) res.status(500).json({ ok: false, error: "Nu am putut trimite imaginea." });
    }
  });
});

// =====================================================
// PAGINA MIRILOR (link privat cu cheie) + datele pentru blocurile din Wfolio
// =====================================================
const sharp = require("sharp");
sharp.cache(false);
sharp.concurrency(1);

function cheieBuna(event, k) {
  if (!event || !event.cheieMiri || typeof k !== "string" || k.length !== event.cheieMiri.length) return false;
  return crypto.timingSafeEqual(Buffer.from(k), Buffer.from(event.cheieMiri));
}
function numeBun(n) {
  return typeof n === "string" && n.length > 0 && n.length < 200 && !/[\/\\]/.test(n) && !n.startsWith(".");
}
function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
}

// Tot ce s-a primit la un eveniment, tinut un minut in memorie.
const galerieCache = new Map();
async function galerie(event) {
  const hit = galerieCache.get(event.slug);
  if (hit && hit.until > Date.now()) return hit.value;
  const c = await digi.eventContents(event);
  const mesaje = await digi.readMessages(event);
  const dupaTimp = (a, b) => (a.modified || 0) - (b.modified || 0);
  const element = (f) => ({ n: f.name, de: numeFrumos(invitatDin(f.name)), t: f.modified || 0, m: f.size || 0 });
  const value = {
    foto: c.foto.slice().sort(dupaTimp).map(element),
    video: c.video.slice().sort(dupaTimp).map(element),
    mesaje: mesaje.map((m) => ({ nume: m.nume || "", text: m.text || "", data: m.data || "" })),
  };
  galerieCache.set(event.slug, { value, until: Date.now() + 60 * 1000 });
  return value;
}

async function evenimentCuCheie(req, res) {
  const event = await digi.getEvent(req.params.slug);
  if (!cheieBuna(event, req.query.k)) {
    res.status(404).send("Linkul nu este bun sau a fost schimbat.");
    return null;
  }
  if (event.arhivat) {
    res.status(410).send("Pozele, filmările și mesajele de la această nuntă au fost șterse.");
    return null;
  }
  return event;
}

// Contor de descarcari pe eveniment (arhiva completa si PDF-ul cu mesaje).
async function numaraDescarcare(slug, fel) {
  try {
    const ev = await digi.getEvent(slug);
    if (!ev) return;
    const d = { ...(ev.descarcari || {}) };
    d[fel] = (d[fel] || 0) + 1;
    d[`${fel}Ultima`] = new Date().toISOString();
    await digi.updateEvent(slug, { descarcari: d });
  } catch (e) {
    console.error("Contor descarcari:", e.message);
  }
}

app.get("/api/miri/:slug", async (req, res) => {
  cors(res);
  try {
    const event = await eventPublic(req.params.slug);
    if (!cheieBuna(event, req.query.k)) return res.status(404).json({ ok: false });
    const g = await galerie(event);
    const k = encodeURIComponent(event.cheieMiri);
    const baza = `${BASE_URL}/m/${event.slug}`;
    const f = (tip, n, extra = "") => `${baza}/${tip}/${encodeURIComponent(n)}?k=${k}${extra}`;
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      mireasa: event.mireasa,
      mire: event.mire,
      data: event.data,
      foto: g.foto.map((x) => ({ mini: f("foto", x.n, "&mini=1"), mare: f("foto", x.n), de: x.de, t: x.t })),
      video: g.video.map((x) => ({ src: f("video", x.n), de: x.de, t: x.t })),
      mesaje: g.mesaje,
      mesajeTxt: `${baza}/mesaje.txt?k=${k}`,
      mesajePdf: `${baza}/mesaje.pdf?k=${k}`,
      arhiva: `${baza}/tot.zip?k=${k}`,
    });
  } catch (err) {
    console.error("Eroare /api/miri:", err);
    res.status(500).json({ ok: false });
  }
});

// Miniaturi: facute o singura data (cate doua deodata), pastrate in folderul
// Miniaturi de pe Digi si tinute in memorie (pana la ~60 MB).
const miniCache = new Map();
let miniBytes = 0;
const inLucru = new Map();
const coada = [];
let lucreaza = 0;
function inCoada(fn) {
  return new Promise((resolve, reject) => {
    coada.push({ fn, resolve, reject });
    urmatorul();
  });
}
function urmatorul() {
  while (lucreaza < 2 && coada.length) {
    const j = coada.shift();
    lucreaza++;
    j.fn().then(j.resolve, j.reject).finally(() => {
      lucreaza--;
      urmatorul();
    });
  }
}
function pastreazaMini(key, buf) {
  miniCache.set(key, buf);
  miniBytes += buf.length;
  for (const [k, b] of miniCache) {
    if (miniBytes <= 60 * 1024 * 1024) break;
    miniCache.delete(k);
    miniBytes -= b.length;
  }
}
async function miniatura(event, name) {
  const key = `${event.slug}/${name}`;
  const hit = miniCache.get(key);
  if (hit) {
    miniCache.delete(key);
    miniCache.set(key, hit);
    return hit;
  }
  if (inLucru.has(key)) return inLucru.get(key);
  const p = (async () => {
    const f = digi.eventFolders(event);
    const numeMini = name.replace(/\.[^.]+$/, "") + ".jpg";
    let buf;
    if (await digi.fileExists(f.miniaturi, numeMini)) {
      buf = await digi.getBuffer(`${f.miniaturi}/${numeMini}`);
    } else {
      buf = await inCoada(async () => {
        const orig = await digi.getBuffer(`${f.foto}/${name}`);
        const out = await sharp(orig, { failOn: "none", limitInputPixels: 120e6 })
          .rotate()
          .resize(440, 440, { fit: "outside", withoutEnlargement: true })
          .jpeg({ quality: 76, mozjpeg: true })
          .toBuffer();
        digi.saveFile(f.miniaturi, numeMini, out).catch((e) => console.error("Miniatura pe Digi:", e.message));
        return out;
      });
    }
    pastreazaMini(key, buf);
    return buf;
  })().finally(() => inLucru.delete(key));
  inLucru.set(key, p);
  return p;
}

// Pozele si filmarile nu trec niciodata prin server: orice cerere pentru un fisier primeste linkul de pe Digi.
// 404 = fisierul nu mai exista; 502 = Digi nu raspunde (atunci descarcarea mai incearca si, daca nu merge, ma anunta).
const codDigi = (err) => (/\(404\)/.test(err.message) ? 404 : 502);

app.get("/m/:slug/foto/:name", async (req, res) => {
  cors(res);
  try {
    const event = await eventPublic(req.params.slug);
    const name = req.params.name;
    if (!cheieBuna(event, req.query.k) || !numeBun(name)) return res.status(404).end();
    if (req.query.mini) {
      try {
        const buf = await miniatura(event, name);
        res.setHeader("Content-Type", "image/jpeg");
        res.setHeader("Cache-Control", "private, max-age=604800");
        return res.send(buf);
      } catch (e) {
        console.error("Miniatura:", name, e.message);
        // daca nu se poate micsora (ex. HEIC), trimitem originalul
      }
    }
    res.setHeader("Cache-Control", "no-store");
    res.redirect(302, await digi.fileLink(`${digi.eventFolders(event).foto}/${name}`));
  } catch (err) {
    console.error("Poza miri:", err.message);
    res.status(codDigi(err)).end();
  }
});

app.get("/m/:slug/video/:name", async (req, res) => {
  cors(res);
  try {
    const event = await eventPublic(req.params.slug);
    const name = req.params.name;
    if (!cheieBuna(event, req.query.k) || !numeBun(name)) return res.status(404).end();
    res.setHeader("Cache-Control", "no-store");
    res.redirect(302, await digi.fileLink(`${digi.eventFolders(event).video}/${name}`));
  } catch (err) {
    console.error("Video miri:", err.message);
    res.status(codDigi(err)).end();
  }
});

app.get("/m/:slug/mesaje.txt", async (req, res) => {
  try {
    const event = await evenimentCuCheie(req, res);
    if (!event) return;
    const g = await galerie(event);
    const ora = (d) => {
      const t = Date.parse(d);
      return isNaN(t) ? "" : new Intl.DateTimeFormat("ro-RO", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(t));
    };
    const text = [
      `Mesaje pentru ${event.mireasa} și ${event.mire}`,
      "",
      ...g.mesaje.map((m) => `${m.text}\n${m.nume || "Fără nume"}${ora(m.data) ? `, ora ${ora(m.data)}` : ""}\n`),
    ].join("\n");
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="mesaje-${event.slug}.txt"`);
    res.send("﻿" + text);
  } catch (err) {
    console.error("Mesaje txt:", err);
    res.status(500).send("Nu am putut pregăti mesajele.");
  }
});

// ---------- descarcare: PDF cu mesajele si arhiva cu tot ----------
const { pdfMesaje } = require("./lib/pdfMesaje");

function numeFisier(event, coada) {
  const curat = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${curat(event.mireasa)}-si-${curat(event.mire)}-${coada}`;
}
async function pdfPentru(event) {
  const g = await galerie(event);
  let coperta = null;
  if (event.coperta) {
    try {
      coperta = await digi.getBuffer(`${digi.eventFolders(event).base}/${event.coperta}`);
    } catch (e) {}
  }
  return pdfMesaje({ event, mesaje: g.mesaje, coperta, s: await getSettings() });
}

app.get("/m/:slug/mesaje.pdf", async (req, res) => {
  try {
    const event = await evenimentCuCheie(req, res);
    if (!event) return;
    const buf = await pdfPentru(event);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Disposition", `attachment; filename="${numeFisier(event, "mesaje.pdf")}"`);
    res.send(buf);
    if (!req.query.arhiva) numaraDescarcare(event.slug, "pdf");
  } catch (err) {
    console.error("Mesaje pdf:", err);
    res.status(500).send("Nu am putut pregăti mesajele.");
  }
});

// fiecare invitat are folderul lui, cu pozele si filmarile lui; cei fara nume stau in „Fara nume”
const dosarInvitat = (x) => (x.de === "Fără nume" ? "Fara nume" : x.de).replace(/[\\/:*?"<>|]/g, "").trim() || "Fara nume";

// Ce intra in arhiva, pentru varianta facuta in browser (public/arhiva-sw.js), care ia fisierele direct de pe Digi.
app.get("/m/:slug/lista.json", async (req, res) => {
  try {
    const event = await evenimentCuCheie(req, res);
    if (!event) return;
    const g = await galerie(event), baza = `/m/${event.slug}`, k = `?k=${encodeURIComponent(event.cheieMiri)}`;
    const L = (tip, lista) => lista.map((x) => ({ u: `${baza}/${tip}/${encodeURIComponent(x.n)}${k}`, nume: `${dosarInvitat(x)}/${x.n}`, t: x.t, m: x.m, digi: true }));
    res.setHeader("Cache-Control", "no-store");
    res.json({ nume: numeFisier(event, "de-la-invitati.zip"), fisiere: [{ u: `${baza}/mesaje.pdf${k}&arhiva=1`, nume: "Mesaje.pdf", t: 0, m: 0 }, ...L("foto", g.foto), ...L("video", g.video)] });
  } catch (err) {
    console.error("Lista arhivei:", err);
    res.status(500).json({ ok: false });
  }
});
app.post("/m/:slug/descarcat", async (req, res) => {
  try {
    const event = await evenimentCuCheie(req, res);
    if (!event) return;
    if (!["incepute", "tot"].includes(req.query.fel)) return res.status(400).end();
    await numaraDescarcare(event.slug, req.query.fel);
    res.status(204).end();
  } catch (err) {
    res.status(500).end();
  }
});

// Arhiva se face doar in browserul mirilor. Cine ajunge aici (browser vechi, fara JavaScript) se intoarce pe pagina, cu explicatia.
app.get("/m/:slug/tot.zip", async (req, res) => {
  try {
    const event = await evenimentCuCheie(req, res);
    if (event) res.redirect(302, `/miri/${event.slug}?k=${encodeURIComponent(event.cheieMiri)}&altfel=1`);
  } catch (err) {
    res.status(500).send("A apărut o eroare. Încearcă din nou în câteva minute.");
  }
});

// Descarcarea nu a mers nici a doua oara: primesc un e-mail cu linkul de pe Digi, gata de dat mirilor. Cel mult unul pe zi de nunta.
const { trimiteMail, html: curatHtml, curatMail } = require("./lib/termene");
const { ANUNT_URL } = require("./lib/albume");
const anunturi = new Map(); // slug -> promisiunea e-mailului in lucru
function aparat(ua) {
  const tel = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "dispozitiv necunoscut";
  const nav = /Instagram/.test(ua) ? "Instagram" : /FBAN|FBAV/.test(ua) ? "Facebook" : /Edg/.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "browser necunoscut";
  return `${tel}, ${nav}`;
}
async function anuntaDescarcarea(event, ce, ua) {
  const catre = curatMail(process.env.SUGESTII_CATRE);
  if (!catre) throw new Error("lipseste SUGESTII_CATRE");
  const g = await galerie(event).catch(() => null), f = digi.eventFolders(event);
  const linkuri = [], fara = [];
  for (const [nume, folder, are] of [["Poze", f.foto, !g || g.foto.length], ["Filmări", f.video, g && g.video.length]]) {
    if (!are) continue;
    try { linkuri.push([nume, await digi.linkFolder(folder)]); } catch (e) { console.error("Link Digi:", e.message); fara.push([nume, folder]); }
  }
  const miri = `${event.mireasa} și ${event.mire}`, data = /^\d{4}-\d{2}-\d{2}$/.test(event.data || "") ? event.data.split("-").reverse().join(".") : "";
  const inceput = `${miri}${data ? ` (${data})` : ""} au încercat să descarce ${ce === "fisier" ? "o poză sau o filmare" : "arhiva cu tot"} și nu a mers. Foloseau: ${aparat(ua)}.`;
  const deTrimis = linkuri.length ? `De aici puteți descărca tot ce v-au trimis invitații:\n${linkuri.map(([n, l]) => `${n}: ${l.url}${l.parola ? ` (parola: ${l.parola})` : ""}`).join("\n")}` : "";
  const manual = fara.length ? `Digi nu m-a lăsat să fac linkul pentru ${fara.map(([n]) => n.toLowerCase()).join(" și ")}. Îl faci tu în Digi Storage, la ${fara.map(([, d]) => d).join(" și ")}.` : "";
  const nota = `${linkuri.some(([, l]) => l.parola) ? "Digi cere parola la deschidere, așa că trimite-o împreună cu linkul." : "Oricine are linkul poate vedea folderul."} Pagina le-a spus mirilor că le trimiți tu un link.`;
  await trimiteMail(ANUNT_URL, {
    catre, subiect: `Nu merge descărcarea la ${miri}`,
    text: [inceput, deTrimis && `Le poți trimite asta:\n\n${deTrimis}`, manual, nota].filter(Boolean).join("\n\n"),
    html: `<div style="font:16px/1.55 -apple-system,Segoe UI,Arial,sans-serif;color:#23272c;max-width:560px"><p>${curatHtml(inceput)}</p>${deTrimis ? `<p>Le poți trimite asta:</p><p style="white-space:pre-wrap;margin:18px 0;padding:16px 18px;border:1px solid #d5dbe0;border-radius:14px">${curatHtml(deTrimis)}</p>` : ""}${manual ? `<p>${curatHtml(manual)}</p>` : ""}<p style="color:#66707a;font-size:14px">${curatHtml(nota)}</p></div>`,
  });
}
app.post("/m/:slug/nu-merge", async (req, res) => {
  try {
    const event = await evenimentCuCheie(req, res);
    if (!event) return;
    if (!(Date.now() - Date.parse(event.anuntDescarcare || 0) < 24 * 3600 * 1000)) {
      if (!anunturi.has(event.slug)) {
        anunturi.set(event.slug, anuntaDescarcarea(event, req.query.ce, String(req.headers["user-agent"] || ""))
          .then(() => digi.updateEvent(event.slug, { anuntDescarcare: new Date().toISOString() }).catch((e) => console.error("Anunt descarcare:", e.message)))
          .finally(() => anunturi.delete(event.slug)));
      }
      await anunturi.get(event.slug);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error("Anunt descarcare:", err.message);
    res.status(502).json({ ok: false });
  }
});

app.get("/miri/:slug", async (req, res) => {
  try {
    const event = await evenimentCuCheie(req, res);
    if (!event) return;
    const g = await galerie(event);
    const settings = await getSettings();
    res.render("miri", { event, settings, g, baseUrl: BASE_URL });
  } catch (err) {
    console.error("Pagina mirilor:", err);
    res.status(500).send("A apărut o eroare. Încearcă din nou în câteva minute.");
  }
});

// =====================================================
// SERVER TREAZ DOAR IN PERIOADA EVENIMENTELOR
// Un workflow GitHub Actions citeste /api/perioade de cateva ori pe zi si,
// cat timp un eveniment e in desfasurare, apeleaza /api/ping la 5 minute.
// =====================================================
// "2027-06-12T12:00" (ora Romaniei) -> secunde UTC
function bucurestiLaUtc(local) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local || "");
  if (!m) return null;
  const ca = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let t = ca;
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(new Date(t))
        .map((x) => [x.type, x.value])
    );
    const vazut = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
    t += ca - vazut;
  }
  return Math.round(t / 1000);
}

// albumele trimise mirilor spre verificare, din aplicatia de machetat
require("./lib/albume")(app, { BASE_URL, cors });

app.get("/api/ping", (req, res) => {
  cors(res);
  res.setHeader("Cache-Control", "no-store");
  res.send("ok");
});

app.get("/api/perioade", async (req, res) => {
  try {
    const acum = Math.floor(Date.now() / 1000);
    const perioade = (await digi.loadEvents())
      .filter((ev) => !ev.arhivat)
      .map((ev) => {
        const p = perioadaImplicita(ev.data, ev.treazPana);
        return { de: bucurestiLaUtc(p.activDe), pana: bucurestiLaUtc(p.activPana) };
      })
      .filter((p) => p.de && p.pana && p.pana > acum && p.pana > p.de)
      .sort((a, b) => a.de - b.de);
    res.setHeader("Cache-Control", "no-store");
    res.json({ actualizat: acum, perioade });
  } catch (err) {
    console.error("Eroare /api/perioade:", err);
    res.status(500).json({ ok: false });
  }
});

app.get("/", (req, res) => {
  res.send("Aplicatie poze nunta - foloseste /admin pentru panoul de control.");
});

app.listen(PORT, () => {
  console.log(`Server pornit pe portul ${PORT}`);
});
