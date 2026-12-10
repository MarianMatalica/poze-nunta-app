// Cod QR cu numele site-ului scris mare in mijloc, pe o banda inchisa la culoare.
// Codul e facut cu corectie mare de erori (H), ca sa se citeasca si cu banda peste el.
const path = require("path");
const sharp = require("sharp");
const QRCode = require("qrcode");
const opentype = require("opentype.js");

const GLOOCK = path.join(__dirname, "..", "assets", "fonturi", "Gloock-Regular.ttf");
let font;

async function qrMarca(url, { width = 1200, margin = 2, dark = "#1c2624", light = "#ffffff", eticheta = "www.MarianM.ro" } = {}) {
  const qr = await QRCode.toBuffer(url, { width, margin, errorCorrectionLevel: "H", color: { dark, light } });
  const { width: S } = await sharp(qr).metadata();
  if (!font) font = opentype.loadSync(GLOOCK);

  // textul ocupa cam 60% din latimea codului
  const proba = font.getAdvanceWidth(eticheta, 100, { kerning: true });
  const size = Math.round((S * 0.6 * 100) / proba);
  const w = font.getAdvanceWidth(eticheta, size, { kerning: true });
  const asc = (font.ascender / font.unitsPerEm) * size;
  const desc = (-font.descender / font.unitsPerEm) * size;
  const px = Math.round(size * 0.42);
  const py = Math.round(size * 0.26);
  const bw = Math.round(w + 2 * px);
  const bh = Math.round(asc + desc + 2 * py);
  const chenar = Math.round(size * 0.14); // margine deschisa in jurul benzii
  const cale = font.getPath(eticheta, chenar + px, chenar + py + asc, size, { kerning: true }).toPathData(2);
  const tw = bw + 2 * chenar;
  const th = bh + 2 * chenar;
  const r = Math.round(bh * 0.18);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${th}">
<rect x="0" y="0" width="${tw}" height="${th}" rx="${r + chenar}" fill="${light}"/>
<rect x="${chenar}" y="${chenar}" width="${bw}" height="${bh}" rx="${r}" fill="${dark}"/>
<path d="${cale}" fill="${light}"/></svg>`;

  return sharp(qr)
    .composite([{ input: Buffer.from(svg), left: Math.round((S - tw) / 2), top: Math.round((S - th) / 2) }])
    .png()
    .toBuffer();
}

module.exports = { qrMarca };
