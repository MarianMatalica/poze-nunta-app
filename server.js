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

// --- upload (in memorie, apoi trimis pe Digi Storage) ---
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25MB / fisier
    files: 30, // max 30 poze per trimitere
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Doar imagini sunt acceptate."));
    }
  },
});

// =====================================================
// PAGINA PUBLICA DE UPLOAD (ce scaneaza invitatii)
// =====================================================
app.get("/u/:slug", async (req, res) => {
  try {
    const event = await digi.getEvent(req.params.slug);
    if (!event) {
      return res.status(404).send("Acest link nu mai este valabil.");
    }
    res.render("upload", { event });
  } catch (err) {
    console.error(err);
    res.status(500).send("A aparut o eroare. Incearca din nou in cateva minute.");
  }
});

app.post("/api/upload/:slug", (req, res) => {
  upload.array("poze", 30)(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    try {
      const event = await digi.getEvent(req.params.slug);
      if (!event) {
        return res.status(404).json({ ok: false, error: "Eveniment inexistent." });
      }
      const files = req.files || [];
      if (files.length === 0) {
        return res.status(400).json({ ok: false, error: "Nu a fost trimisa nicio poza." });
      }

      const numeRaw = (req.body.nume || "").trim();
      const numePrefix = numeRaw
        ? digi
            .slugify(numeRaw)
            .split("-")
            .filter(Boolean)
            .slice(0, 3)
            .join("-")
        : "anonim";

      for (const file of files) {
        const ext = path.extname(file.originalname) || ".jpg";
        const time = new Date().toISOString().replace(/[:.]/g, "-");
        const safeName = `${numePrefix}_${time}_${crypto.randomBytes(3).toString("hex")}${ext}`;
        await digi.uploadPhoto(event.photosFolder, safeName, file.buffer);
      }

      await digi.incrementUploads(event.slug, files.length);

      res.json({ ok: true, count: files.length });
    } catch (e) {
      console.error(e);
      res.status(500).json({ ok: false, error: "Nu am putut incarca pozele. Incearca din nou." });
    }
  });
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
        "Nu am putut citi evenimentele de pe Digi Storage. Verifica DIGI_WEBDAV_URL / DIGI_USER / DIGI_APP_PASSWORD. Detaliu: " +
          err.message
      );
  }
});

app.post("/admin/events", async (req, res) => {
  try {
    const { mireasa, mire, data } = req.body;
    if (!mireasa || !mire || !data) {
      return res.status(400).send("Completeaza toate campurile.");
    }
    await digi.createEvent({ mireasa, mire, data });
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
