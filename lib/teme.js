// Temele de culori ale unui eveniment: 4 gata facute + una cu culorile alese de Marian.
// Din 4 culori (fond, casete, accent, text) se calculeaza tot ce folosesc paginile.

const TEME = {
  verde: { nume: "Verde și vișiniu", fond: "#eef1ec", casete: "#f7f9f5", accent: "#6e1f24", text: "#1c2624", doi: "#8a6a2f", trei: "#3f5a4c", titlu: "gloock" },
  alb: { nume: "Alb și auriu", fond: "#ffffff", casete: "#f6f3ec", accent: "#8c6a2c", text: "#2b2b2b", doi: "#6b5a8e", trei: "#4f6b5c", titlu: "cormorant" },
  crem: { nume: "Crem și teracotă", fond: "#f3ebe0", casete: "#fbf7f1", accent: "#a5502f", text: "#3a2a20", doi: "#8a6a2f", trei: "#4f6a5a", titlu: "cormorant" },
  roz: { nume: "Roz pudrat și prună", fond: "#f5eeec", casete: "#fffaf8", accent: "#9c4f5a", text: "#3a2a2c", doi: "#8a6a2f", trei: "#5c6b5a", titlu: "cormorant" },
  bleumarin: { nume: "Bleumarin și argintiu", fond: "#eef1f5", casete: "#ffffff", accent: "#2f4a6e", text: "#1b2433", doi: "#7a5a3a", trei: "#3f6a63", titlu: "gloock" },
  salvie: { nume: "Salvie și in", fond: "#f1efe6", casete: "#fbfaf5", accent: "#56664a", text: "#2a2e24", doi: "#8a6a2f", trei: "#7a4f5a", titlu: "cormorant" },
  cupru: { nume: "Cupru și nisip", fond: "#f4ede4", casete: "#fffaf3", accent: "#94532a", text: "#2e241c", doi: "#5c6b4f", trei: "#4f5f7a", titlu: "gloock" },
  // premium: negru, gri și crem
  cremnegru: { nume: "Crem și negru", fond: "#f4efe6", casete: "#fdfaf4", accent: "#171512", text: "#1c1a17", doi: "#6f6253", trei: "#55524d", titlu: "gloock" },
  grafit: { nume: "Grafit și fildeș", fond: "#e9e8e4", casete: "#faf9f6", accent: "#2e2d2b", text: "#1a1a19", doi: "#6e6458", trei: "#4f5559", titlu: "cormorant" },
  sampanie: { nume: "Gri perlă și șampanie", fond: "#efedea", casete: "#fbfaf8", accent: "#6b5a3e", text: "#22211f", doi: "#3a3936", trei: "#6a6660", titlu: "cormorant" },
  onix: { nume: "Onix și crem", fond: "#131211", casete: "#1e1c1a", accent: "#e6d9c2", text: "#f1ece3", doi: "#b8a68a", trei: "#9a9894", titlu: "gloock" },
  negru: { nume: "Negru și auriu", fond: "#1c1c1c", casete: "#2a2a2a", accent: "#d2b36f", text: "#eeeeee", doi: "#c98f6a", trei: "#8fb39f", titlu: "gloock" },
};
const CULORI = ["fond", "casete", "accent", "text"];
const HEX = /^#[0-9a-f]{6}$/;

function curata(hex) {
  let h = String(hex || "").trim().toLowerCase();
  if (!h.startsWith("#")) h = "#" + h;
  if (/^#[0-9a-f]{3}$/.test(h)) h = "#" + h.slice(1).split("").map((c) => c + c).join("");
  return HEX.test(h) ? h : null;
}
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c) => "#" + c.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0")).join("");
// amesteca a cu b: p = cat din b (0..1)
const mix = (a, b, p) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * p)); };
function lum(h) {
  return rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
}
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// textul care se citeste cel mai bine pe culoarea data
const pe = (h) => (contrast(h, "#ffffff") >= contrast(h, "#1c1c1c") ? "#ffffff" : "#1c1c1c");
const rgba = (h, a) => `rgba(${rgb(h).join(",")},${a})`;

// rotim nuanta accentului, pentru blocurile cabina si mesaj la tema proprie
function nuanta(h, grade) {
  let [r, g, b] = rgb(h).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  let hu = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    hu = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hu /= 6;
  }
  hu = (hu + grade / 360 + 1) % 1;
  const f = (p, q, t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  if (s === 0) return h;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  return hex([f(p, q, hu + 1 / 3), f(p, q, hu), f(p, q, hu - 1 / 3)].map((v) => v * 255));
}

// cheia temei unui eveniment (evenimentele vechi: din stilul cabinei, altfel verde)
function cheieTema(event = {}) {
  if (event.tema === "proprie" && event.temaCulori) return "proprie";
  if (TEME[event.tema]) return event.tema;
  if (TEME[event.cabinaStil]) return event.cabinaStil;
  return "verde";
}

// culorile de baza ale temei
function baza(event = {}) {
  const k = cheieTema(event);
  if (k !== "proprie") return { cheie: k, ...TEME[k] };
  const c = event.temaCulori;
  const t = { cheie: "proprie", nume: "Culorile tale", titlu: "gloock" };
  for (const x of CULORI) t[x] = curata(c[x]) || TEME.verde[x];
  t.doi = nuanta(t.accent, 40);
  t.trei = nuanta(t.accent, -120);
  return t;
}

// tot ce folosesc paginile
function paleta(event) {
  const t = baza(event);
  const intunecat = lum(t.fond) < 0.2;
  return {
    ...t,
    intunecat,
    panou: mix(t.fond, t.text, 0.06),
    linie: mix(t.fond, t.text, 0.3),
    slab: mix(t.text, t.fond, 0.3),
    accentInchis: mix(t.accent, intunecat ? "#ffffff" : "#000000", 0.18),
    peAccent: pe(t.accent),
    peDoi: pe(t.doi),
    peTrei: pe(t.trei),
    doiFond: mix(t.casete, t.doi, 0.12),
    doiLinie: mix(t.casete, t.doi, 0.4),
    doiInchis: mix(t.doi, intunecat ? "#ffffff" : "#000000", 0.18),
    treiInchis: mix(t.trei, intunecat ? "#ffffff" : "#000000", 0.18),
    umbraAccent: rgba(t.accent, 0.25),
    fondSticla: rgba(t.fond, 0.94),
    acoperis: rgba(intunecat ? "#000000" : t.text, 0.55),
  };
}

// variabilele CSS, puse peste cele din guest.css
function css(event) {
  const p = paleta(event);
  const v = {
    "--fond": p.fond, "--panou": p.panou, "--hartie": p.casete, "--text": p.text, "--text-slab": p.slab, "--slab": p.slab,
    "--linie": p.linie, "--visiniu": p.accent, "--visiniu-inchis": p.accentInchis, "--pe-accent": p.peAccent,
    "--doi": p.doi, "--pe-doi": p.peDoi, "--doi-fond": p.doiFond, "--doi-linie": p.doiLinie, "--doi-inchis": p.doiInchis,
    "--trei": p.trei, "--pe-trei": p.peTrei, "--trei-inchis": p.treiInchis,
    "--umbra-accent": p.umbraAccent, "--fond-sticla": p.fondSticla, "--acoperis": p.acoperis,
  };
  if (p.titlu === "cormorant") v["--serif"] = '"Cormorant Garamond", Georgia, serif';
  return `:root{${Object.entries(v).map(([k, x]) => `${k}:${x}`).join(";")}}${p.intunecat ? "html{color-scheme:dark}" : ""}`;
}

// stilul pentru desenele cabinei (hartia pozelor ramane deschisa si la tema neagra)
function stilCabina(event) {
  const p = paleta(event);
  const hartie = lum(p.casete) < 0.5 ? "#f5f2ec" : p.casete;
  const textHartie = lum(p.casete) < 0.5 ? "#1c1c1c" : p.text;
  return {
    fond: p.fond,
    hartie,
    text: textHartie,
    slab: mix(textHartie, hartie, 0.4),
    accent: contrast(p.accent, hartie) >= 2.5 ? p.accent : mix(p.accent, "#000000", 0.35),
    peFond: p.intunecat ? p.text : textHartie,
    titlu: p.titlu === "cormorant" ? 'italic 500 {m}px "Cormorant Garamond"' : '400 {m}px "Gloock"',
    gol: mix(hartie, p.text === textHartie ? p.text : "#000000", 0.1),
  };
}

// citeste tema din formular (admin); intoarce { tema, temaCulori }
function dinFormular(body = {}) {
  const tema = body.tema === "proprie" || TEME[body.tema] ? body.tema : "verde";
  if (tema !== "proprie") return { tema, temaCulori: null };
  const temaCulori = {};
  for (const x of CULORI) temaCulori[x] = curata(body[`culoare_${x}`]) || TEME.verde[x];
  return { tema, temaCulori };
}

module.exports = { TEME, CULORI, cheieTema, paleta, css, stilCabina, dinFormular, contrast };
