// PDF cu mesajele invitatilor, in stilul marianm.ro: Gloock + Hanken Grotesk,
// verde inchis + visiniu, sigla MM pe copertă și în subsolul fiecărei pagini.
const path = require("path");
const PDFDocument = require("pdfkit");
const sharp = require("sharp");

const A = path.join(__dirname, "..", "assets");
const F = {
  serif: path.join(A, "fonturi", "Gloock-Regular.ttf"),
  sans: path.join(A, "fonturi", "HankenGrotesk-Regular.ttf"),
  sansBold: path.join(A, "fonturi", "HankenGrotesk-SemiBold.ttf"),
};
const LOGO = path.join(A, "logo-simplu.png");
const C = {
  fond: "#F7F9F5",
  coperta: "#EEF1EC",
  text: "#1C2624",
  slab: "#56625E",
  linie: "#A9B59A",
  visiniu: "#6E1F24",
};
const LUNI = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];

function dataLunga(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || "");
  return m ? `${Number(m[3])} ${LUNI[Number(m[2]) - 1]} ${m[1]}` : d || "";
}
function ora(d) {
  const t = Date.parse(d);
  if (isNaN(t)) return "";
  return new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", hour: "2-digit", minute: "2-digit" }).format(new Date(t));
}
function cate(n, unu, multe) {
  if (n === 1) return `un ${unu}`;
  return `${n}${n % 100 >= 20 || (n % 100 === 0 && n) ? " de" : ""} ${multe}`;
}

// event: {mireasa, mire, data}; mesaje: [{nume, text, data}]; coperta: Buffer|null; s: setarile
async function pdfMesaje({ event, mesaje, coperta, s }) {
  const { umple } = require("./settings");
  const T = (k) => umple(s[k], { mireasa: event.mireasa, mire: event.mire, fotograf: s.fotograf, site: (s.site || "").replace(/^https?:\/\//, "").replace(/\/$/, ""), instagram: s.instagram });
  const W = 595.28;
  const H = 841.89;
  const M = { st: 78, dr: 78, sus: 92, jos: 96 };
  const lat = W - M.st - M.dr;

  const doc = new PDFDocument({
    size: "A4",
    margin: 0,
    autoFirstPage: false,
    info: {
      Title: `Mesaje pentru ${event.mireasa} și ${event.mire}`,
      Author: s.fotograf,
      Creator: s.site,
    },
  });
  doc.registerFont("serif", F.serif);
  doc.registerFont("sans", F.sans);
  doc.registerFont("sansBold", F.sansBold);

  const bucati = [];
  doc.on("data", (b) => bucati.push(b));
  const gata = new Promise((res, rej) => {
    doc.on("end", () => res(Buffer.concat(bucati)));
    doc.on("error", rej);
  });

  const miri = `${event.mireasa} & ${event.mire}`;
  const site = (s.site || "").replace(/^https?:\/\//, "").replace(/\/$/, "");

  // ---------- coperta ----------
  doc.addPage();
  doc.rect(0, 0, W, H).fill(C.coperta);
  // sus in stanga: titlul; sus in dreapta: poza de coperta (daca exista)
  const bw = 262;
  const bh = 340;
  let areCoperta = false;
  if (coperta) {
    try {
      const img = await sharp(coperta).rotate().resize(1400, 1400, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer();
      const meta = await sharp(img).metadata();
      const x = W - 56 - bw;
      doc.save().rect(x, 56, bw, bh).clip();
      const sc = Math.max(bw / meta.width, bh / meta.height);
      doc.image(img, x + (bw - meta.width * sc) / 2, 56 + (bh - meta.height * sc) / 2, { width: meta.width * sc });
      doc.restore();
      areCoperta = true;
    } catch (e) {}
  }
  const colTitlu = areCoperta ? W - 56 - bw - 56 - 28 : W - 112;
  doc.font("serif").fontSize(22).fillColor(C.visiniu).text(T("pdfTitlu"), 56, 60, { width: colTitlu });
  doc.font("sans").fontSize(10.5).fillColor(C.slab).text(
    mesaje.length ? `${cate(mesaje.length, "mesaj", "mesaje")} scrise în timpul nunții` : "Încă nu a venit niciun mesaj.",
    56,
    doc.y + 6,
    { width: colTitlu }
  );
  // numele mirilor, mari; se micsoreaza daca nu incap
  let fs = 66;
  doc.font("serif");
  while (fs > 34 && Math.max(doc.fontSize(fs).widthOfString(event.mireasa), doc.widthOfString(`& ${event.mire}`) + 38) > W - 112) fs -= 2;
  const y = areCoperta ? 56 + bh + 58 : 300;
  doc.fillColor(C.text).fontSize(fs);
  doc.text(event.mireasa, 56, y, { width: W - 112, lineGap: -fs * 0.2, lineBreak: false });
  doc.text(`& ${event.mire}`, 56 + 38, y + fs * 0.98, { width: W - 150, lineBreak: false });
  doc.font("sans").fontSize(11.5).fillColor(C.slab).text(dataLunga(event.data), 56, y + fs * 2.15);
  // sigla jos
  doc.image(LOGO, 56, H - 56 - 52, { height: 52 });
  doc.font("sans").fontSize(9).fillColor(C.slab).text(site, W - 56 - 200, H - 56 - 14, { width: 200, align: "right" });

  // ---------- mesajele ----------
  let pagina = 1;
  const antet = () => {
    doc.rect(0, 0, W, H).fill(C.fond);
    doc.font("sans").fontSize(8.5).fillColor(C.slab).text(miri, M.st, 44, { width: lat / 2, lineBreak: false });
    doc.text(String(pagina), M.st + lat / 2, 44, { width: lat / 2, align: "right", lineBreak: false });
    doc.moveTo(M.st, 62).lineTo(W - M.dr, 62).lineWidth(0.5).strokeColor(C.linie).stroke();
    // subsol: sigla si numele fotografului
    doc.image(LOGO, M.st, H - 52 - 32, { height: 32 });
    doc.font("sans").fontSize(8).fillColor(C.slab)
      .text(`${s.fotograf}, fotograf    ${site}    @${s.instagram}`, M.st + 70, H - 52 - 14, { width: lat - 70, align: "right", lineBreak: false });
  };
  const paginaNoua = () => {
    doc.addPage();
    pagina++;
    antet();
    return M.sus;
  };

  if (mesaje.length) {
    let cy = paginaNoua();
    const lim = H - M.jos - 20;
    for (const m of mesaje) {
      const text = String(m.text || "").trim();
      if (!text) continue;
      const cine = (m.nume || "").trim() || "Un invitat";
      const cand = ora(m.data);
      const lung = text.length > 280;
      const marime = lung ? 13.5 : 17;
      doc.font("serif").fontSize(marime);
      const hText = doc.heightOfString(text, { width: lat, lineGap: lung ? 4 : 5 });
      const hBloc = 36 + hText + 14 + 16 + 34;
      if (cy + Math.min(hBloc, lim - M.sus) > lim && cy > M.sus) cy = paginaNoua();
      // ghilimea mare, in visiniu
      doc.font("serif").fontSize(40).fillColor(C.visiniu).text("\u201C", M.st - 2, cy - 6, { lineBreak: false });
      doc.font("serif").fontSize(marime).fillColor(C.text).text(text, M.st, cy + 32, { width: lat, lineGap: lung ? 4 : 5 });
      doc.font("sansBold").fontSize(9.5).fillColor(C.text).text(cine, M.st, doc.y + 12, { continued: !!cand });
      if (cand) doc.font("sans").fillColor(C.slab).text(`, ora ${cand}`);
      cy = doc.y + 18;
      doc.moveTo(M.st, cy).lineTo(M.st + 36, cy).lineWidth(0.7).strokeColor(C.linie).stroke();
      cy += 30;
    }
  }

  // ---------- ultima pagina ----------
  doc.addPage();
  doc.rect(0, 0, W, H).fill(C.coperta);
  const lw = 210;
  doc.image(LOGO, (W - lw) / 2, H / 2 - 150, { width: lw });
  doc.font("sans").fontSize(10.5).fillColor(C.slab)
    .text(T("pdfFinal"), 90, H / 2 + 20, { width: W - 180, align: "center", lineGap: 4 });
  doc.font("sans").fontSize(10.5).fillColor(C.visiniu)
    .text(`${site}    @${s.instagram}`, 90, doc.y + 14, { width: W - 180, align: "center" });

  doc.end();
  return gata;
}

module.exports = { pdfMesaje };
