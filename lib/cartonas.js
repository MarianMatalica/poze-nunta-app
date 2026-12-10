// Cartonas pentru mese, 9x13 cm (89 x 127 mm) la 300 dpi, gata de dus la printat.
// Culori neutre (hartie, grafit, gri cald), ca sa mearga pe orice decor.
const path = require("path");
const sharp = require("sharp");
const QRCode = require("qrcode");
const opentype = require("opentype.js");

const A = path.join(__dirname, "..", "assets");
const GLOOCK = path.join(A, "fonturi", "Gloock-Regular.ttf");
const HANKEN = path.join(A, "fonturi", "HankenGrotesk-Regular.ttf");
const LOGO = path.join(A, "logo-simplu.png");

const W = 1051;
const H = 1500;
const C = { hartie: "#F0EFEB", cerneala: "#262624", slab: "#6E6B65", linie: "#BDB8AE" };
const LUNI = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];

function dataLunga(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || "");
  return m ? `${Number(m[3])} ${LUNI[Number(m[2]) - 1]} ${m[1]}` : d || "";
}

// Textul e desenat ca forme, direct din fisierele de font, ca sa arate la fel
// pe orice calculator (pe Mac, sharp nu foloseste fonturile din fisier).
const fonturi = {};
function font(fisier) {
  if (!fonturi[fisier]) fonturi[fisier] = opentype.loadSync(fisier);
  return fonturi[fisier];
}
// randuri centrate; "\n" forteaza rand nou, altfel se rupe la latimea data
function text(sir, { fontfile, size, color, width = Infinity, lineHeight = 1.35 }) {
  const f = font(fontfile);
  const lat = (t) => f.getAdvanceWidth(t, size, { kerning: true });
  const randuri = [];
  for (const par of String(sir).split("\n")) {
    let rand = "";
    for (const cuv of par.split(/\s+/).filter(Boolean)) {
      const nou = rand ? `${rand} ${cuv}` : cuv;
      if (rand && lat(nou) > width) {
        randuri.push(rand);
        rand = cuv;
      } else rand = nou;
    }
    randuri.push(rand);
  }
  const asc = (f.ascender / f.unitsPerEm) * size;
  const desc = (-f.descender / f.unitsPerEm) * size;
  const pas = size * lineHeight;
  const w = Math.ceil(Math.max(...randuri.map(lat))) + 4;
  const h = Math.ceil(asc + desc + pas * (randuri.length - 1)) + 4;
  const cai = randuri
    .map((r, i) => f.getPath(r, (w - lat(r)) / 2, 2 + asc + i * pas, size, { kerning: true }).toPathData(2))
    .join(" ");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><path d="${cai}" fill="${color}"/></svg>`;
  return { input: Buffer.from(svg), w, h };
}

// logo in culoarea textului
async function logo(inaltime, culoare) {
  const { data, info } = await sharp(LOGO).resize({ height: inaltime }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(culoare.slice(i, i + 2), 16));
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
  return { input: await sharp(data, { raw: info }).png().toBuffer(), w: info.width, h: info.height };
}

async function cartonas({ event, url, s, marca = false }) {
  const { umple } = require("./settings");
  const T = (k) => umple(s[k], { mireasa: event.mireasa, mire: event.mire, fotograf: s.fotograf, site: (s.site || "").replace(/^https?:\/\//, "").replace(/\/$/, ""), instagram: s.instagram });
  const site = (s.site || "").replace(/^https?:\/\//, "").replace(/\/$/, "");
  const piese = [];
  // blocurile de sus se aseaza unul sub altul, apoi tot grupul se centreaza pe verticala
  const bloc = [];
  const adauga = (p, dupa) => bloc.push({ p, dupa });

  // numele mirilor: pe un rand daca incap mari, altfel pe doua
  const unRand = `${event.mireasa} & ${event.mire}`;
  const doua = `${event.mireasa}\n& ${event.mire}`;
  const nume = (sir, m) => text(sir, { fontfile: GLOOCK, size: m, color: C.cerneala, lineHeight: 1.02 });
  let marime = 118;
  let n = nume(unRand, marime);
  while (n.w > W - 160 && marime > 92) n = nume(unRand, (marime -= 4));
  if (n.w > W - 160) {
    marime = 100;
    n = nume(doua, marime);
    while (n.w > W - 160 && marime > 50) n = nume(doua, (marime -= 4));
  }
  adauga(n, 8);
  adauga(text(dataLunga(event.data), { fontfile: HANKEN, size: 31, color: C.slab }), 34);
  adauga({ input: { create: { width: 110, height: 2, channels: 4, background: C.linie } }, w: 110, h: 2 }, 36);

  adauga(text(T(event.allowVideo ? "cartonasVideo" : "cartonasPoze"), { fontfile: HANKEN, size: 38, color: C.cerneala, width: W - 150 }), 46);

  // codul QR, mare
  const qr = marca
    ? await require("./qr-marca").qrMarca(url, { width: 580, margin: 0, dark: C.cerneala, light: C.hartie })
    : await QRCode.toBuffer(url, { width: 580, margin: 0, errorCorrectionLevel: "M", color: { dark: C.cerneala, light: C.hartie } });
  const qm = await sharp(qr).metadata();
  adauga({ input: qr, w: qm.width, h: qm.height }, 36);
  adauga(text(T("cartonasJos"), { fontfile: HANKEN, size: 28, color: C.slab, width: W - 150 }), 0);

  // jos, discret: sigla si numele fotografului
  const lg = await logo(64, C.slab);
  const semn = text(T("cartonasSemnatura"), { fontfile: HANKEN, size: 22, color: C.slab, width: W - 260 });
  const jos = H - 72;
  const latJos = lg.w + 26 + semn.w;
  const x0 = Math.round((W - latJos) / 2);
  piese.push({ input: lg.input, left: x0, top: Math.round(jos - lg.h) });
  piese.push({ input: semn.input, left: x0 + lg.w + 26, top: Math.round(jos - lg.h / 2 - semn.h / 2) });

  const total = bloc.reduce((t, b) => t + b.p.h + b.dupa, 0);
  let y = Math.max(70, (jos - lg.h - 40 - total) / 2);
  for (const b of bloc) {
    piese.push({ input: b.p.input, left: Math.round((W - b.p.w) / 2), top: Math.round(y) });
    y += b.p.h + b.dupa;
  }

  return sharp({ create: { width: W, height: H, channels: 3, background: C.hartie } })
    .composite(piese)
    .jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
    .withMetadata({ density: 300 })
    .toBuffer();
}

module.exports = { cartonas };
