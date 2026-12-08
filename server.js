require("dotenv").config();
const express = require("express");
const multer = require("multer");
const basicAuth = require("express-basic-auth");
const QRCode = require("qrcode");
const path = require("path");
const crypto = require("crypto");

const digi = require("./lib/digiStore");

// plasa de siguranta: o eroare neprinsă nu trebuie sa opreasca tot serverul
process.on("unhandledRejection", (err) => {
  console.error("Unhandled rejection:", err);
});

const app = express();
const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.static(path.join(__dirname, "public")));
app.use(express.urlencoded({ extended: true }));

app.use(express.json({ limit: "100kb" }));

const settings = require("./lib/settings");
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
  let total = 0;
  for (const f of files) {
    const kind = fileKind(f.type, f.name);
    if (!kind) return `„${f.name}” nu e poză sau video.`;
    if (kind === "video" && !event.allowVideo) return "La acest eveniment se pot trimite doar poze.";
    const maxMB = kind === "video" ? event.maxVideoMB || 500 : settings.maxFotoMB;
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

// =====================================================
// PAGINA PUBLICA (ce scaneaza invitatii)
// =====================================================
app.get("/u/:slug", async (req, res) => {
  try {
    const event = await digi.getEvent(req.params.slug);
    if (!event) {
      return res.status(404).send("Acest link nu mai este valabil.");
    }
    res.render("upload", { event, settings });
  } catch (err) {
    console.error(err);
    res.status(500).send("A aparut o eroare. Incearca din nou in cateva minute.");
  }
});

// 1. Telefonul spune ce vrea sa trimita; primeste nume de fisier si link de incarcare direct pe Digi.
app.post("/api/prepare/:slug", async (req, res) => {
  try {
    const event = await digi.getEvent(req.params.slug);
    if (!event) return res.status(404).json({ ok: false, error: "Linkul nu mai este valabil." });
    const files = Array.isArray(req.body.files) ? req.body.files.slice(0, 100) : [];
    if (!files.length) return res.status(400).json({ ok: false, error: "Alege cel puțin un fișier." });
    const problem = await checkFiles(event, files);
    if (problem) return res.status(400).json({ ok: false, error: problem });

    const folders = digi.eventFolders(event);
    const out = [];
    for (const f of files) {
      const kind = fileKind(f.type, f.name);
      const folder = kind === "video" ? folders.video : folders.foto;
      const filename = safeFilename(req.body.nume, f.name, kind);
      let link = null;
      try {
        link = await digi.uploadLinkFor(folder);
      } catch (e) {
        console.error("Link de incarcare:", e.message);
      }
      out.push({ kind, filename, link });
    }
    reserve(event.slug, files.reduce((s, f) => s + (f.size || 0), 0));
    res.json({ ok: true, files: out });
  } catch (err) {
    console.error("Eroare /api/prepare:", err);
    res.status(500).json({ ok: false, error: "Nu am putut pregăti trimiterea. Încearcă din nou." });
  }
});

// 2. Daca trimiterea directa n-a mers, verificam daca fisierul a ajuns totusi.
app.get("/api/exists/:slug", async (req, res) => {
  try {
    const event = await digi.getEvent(req.params.slug);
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
      const event = await digi.getEvent(req.params.slug);
      if (!event) return res.status(404).json({ ok: false, error: "Linkul nu mai este valabil." });
      if (!req.file) return res.status(400).json({ ok: false, error: "Nu a ajuns niciun fișier." });
      const f = { name: req.file.originalname, type: req.file.mimetype, size: req.file.size };
      const kind = fileKind(f.type, f.name);
      if (!kind || (kind === "video" && !event.allowVideo)) {
        return res.status(400).json({ ok: false, error: "Tipul fișierului nu e acceptat." });
      }
      const maxMB = kind === "video" ? event.maxVideoMB || 500 : settings.maxFotoMB;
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
    const event = await digi.getEvent(req.params.slug);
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

app.get("/admin", async (req, res) => {
  try {
    const events = await digi.loadEvents();
    events.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.render("admin", { events, baseUrl: BASE_URL });
  } catch (err) {
    console.error("Eroare /admin:", err);
    res
      .status(500)
      .send(
        "Nu am putut citi evenimentele de pe Digi Storage. Verifica DIGI_USER / DIGI_APP_PASSWORD. Detaliu: " +
          err.message
      );
  }
});

app.post("/admin/events", async (req, res) => {
  try {
    const { mireasa, mire, data, allowVideo, quotaGB, maxVideoMB } = req.body;
    if (!mireasa || !mire || !data) {
      return res.status(400).send("Completeaza toate campurile.");
    }
    await digi.createEvent({ mireasa, mire, data, allowVideo: allowVideo === "on", quotaGB, maxVideoMB });
    res.redirect("/admin");
  } catch (err) {
    console.error("Eroare POST /admin/events:", err);
    res
      .status(500)
      .send("Nu am putut crea evenimentul pe Digi Storage. Detaliu: " + err.message);
  }
});

app.get("/admin/events/:slug/qr.png", async (req, res) => {
  try {
    const event = await digi.getEvent(req.params.slug);
    if (!event) return res.status(404).send("Nu exista.");
    const url = `${BASE_URL}/u/${event.slug}`;
    const buffer = await QRCode.toBuffer(url, { width: 600, margin: 2 });
    res.setHeader("Content-Type", "image/png");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="cod-${event.slug}.png"`
    );
    res.send(buffer);
  } catch (err) {
    console.error("Eroare /admin/events/:slug/qr.png:", err);
    res.status(500).send("Nu am putut genera codul QR. Detaliu: " + err.message);
  }
});

app.get("/", (req, res) => {
  res.send("Aplicatie poze nunta - foloseste /admin pentru panoul de control.");
});

app.listen(PORT, () => {
  console.log(`Server pornit pe portul ${PORT}`);
});
