// Setarile paginii invitatilor (textele despre fotograf etc.).
// Se schimba din admin si se pastreaza pe Digi, in /Evenimente/_setari.json.
const digi = require("./digiStore");

const DEFAULTS = {
  fotograf: "Marian Mătălică",
  despre:
    "Sunt fotograful nunții de azi. Pozele mele ajung la miri peste câteva săptămâni, ale voastre ajung acum.",
  instagram: "marianm.ro",
  site: "https://marianm.ro",
  acord: "Sunt de acord ca Marian Mătălică să poată folosi ce trimit.",
  indemn: "Ai prins un moment frumos? Trimite-l aici.",
  maxFotoMB: 40,
  maxVideoMB: 500,
  maxFisiere: 100,
  asteptare: "https://marianm.ro/poze",
};

// Textele care se pot schimba din Setari, pe grupuri. [cheie, text initial, unde apare]
// In texte merg {mireasa}, {mire}, {fotograf}, {site}, {instagram}. Gol = textul initial.
const TEXTE = [
  { grup: "Pagina invitaților", campuri: [
    ["ajungPoze", "Pozele ajung direct la {mireasa} și {mire}.", "După textul de sub nume, la nunțile doar cu poze"],
    ["ajungVideo", "Pozele și filmările ajung direct la {mireasa} și {mire}.", "După textul de sub nume, la nunțile cu video"],
    ["alegePoze", "Alege poze", "Butonul mare, la nunțile doar cu poze"],
    ["alegeVideo", "Alege poze și filmări", "Butonul mare, la nunțile cu video"],
    ["alegeDetalii", "din galeria telefonului, câte vrei", "Sub butonul mare"],
    ["numeEticheta", "Numele tău", "Deasupra câmpului pentru nume"],
    ["numeIndiciu", "ca să știe mirii de la cine sunt", "Scris gri în câmpul pentru nume"],
    ["butonTrimite", "Trimite", "Butonul de trimis pozele"],
    ["trimitereNota", "Lasă pagina deschisă până se termină.", "În fereastra care arată cât s-a trimis"],
    ["trimitereGata", "Mulțumim!", "După „3 poze au ajuns la [mireasă] și [mire].”"],
    ["trimitereInsta", "Între timp, vezi ce fotografiez:", "Sub mulțumire, înainte de @instagram"],
    ["mesajTitlu", "Câteva cuvinte pentru miri", "Titlul secțiunii de mesaje"],
    ["mesajIntro", "Un gând, o urare, o amintire cu ei. {mireasa} și {mire} le vor citi pe toate.", "Sub titlul secțiunii de mesaje"],
    ["mesajEticheta", "Mesajul tău", "Deasupra câmpului de mesaj"],
    ["semnaturaEticheta", "Semnătura", "Deasupra câmpului de semnătură"],
    ["semnaturaIndiciu", "de exemplu, Ana și Mihai, nașii", "Scris gri în câmpul de semnătură"],
    ["butonMesaj", "Trimite mesajul", "Butonul de trimis mesajul"],
    ["mesajAjuns", "Mesajul tău a ajuns. Mulțumim!", "După ce pleacă mesajul"],
    ["butonInstagram", "Urmărește-mă pe Instagram", "Butonul de jos, spre Instagram"],
  ]},
  { grup: "Pagina mirilor", campuri: [
    ["miriGol", "Aici apar pozele, filmările și mesajele pe care vi le trimit invitații. Încă n-a venit nimic.", "Sub nume, cât timp nu a venit nimic"],
    ["miriButonTot", "Descarcă tot", "Butonul mare; mărimea se adaugă singură"],
    ["miriButonPdf", "Doar mesajele, ca PDF", "Linkul de lângă butonul mare"],
    ["miriNota", "O singură arhivă cu pozele, filmările și mesajele într-un PDF. Pe telefon poate dura mult; mai bine de pe calculator.", "Sub butoane"],
    ["miriPozeTitlu", "Pozele invitaților", "Titlul secțiunii de poze"],
    ["miriPozeSub", "Apasă pe o poză ca s-o vezi mare și s-o descarci.", "Sub titlul secțiunii de poze"],
    ["miriFilmariTitlu", "Filmări", "Titlul secțiunii de filmări"],
    ["miriFilmariSub", "Din telefoanele invitaților, în ordinea în care au venit.", "Sub titlul secțiunii de filmări"],
    ["miriMesajeTitlu", "Mesaje pentru voi", "Titlul secțiunii de mesaje"],
    ["miriMesajeSub", "Ce v-au scris invitații în timpul nunții.", "Sub titlul secțiunii de mesaje"],
    ["miriJos", "Pozele mele de la nunta voastră vin separat.", "Jos, înainte de numele tău și linkuri"],
  ]},
  { grup: "Cartonașul pentru mese", campuri: [
    ["cartonasPoze", "Ați făcut poze azi? Trimiteți-ni-le aici,\nca să le avem și noi.", "Deasupra codului, la nunțile doar cu poze"],
    ["cartonasVideo", "Ați făcut poze sau filmări azi? Trimiteți-ni-le aici,\nca să le avem și noi.", "Deasupra codului, la nunțile cu video"],
    ["cartonasJos", "Scanați codul cu camera telefonului. Nu trebuie aplicație\nși nici cont. Ne puteți lăsa și un mesaj.", "Sub cod"],
    ["cartonasSemnatura", "Fotograf {fotograf}, {site}", "Jos, lângă siglă"],
  ]},
  { grup: "PDF-ul cu mesaje", campuri: [
    ["pdfTitlu", "Mesajele invitaților", "Titlul de pe copertă"],
    ["pdfFinal", "Fotografiile nunții: {fotograf}", "Pe ultima pagină, sub siglă"],
  ]},
];
const CHEI_TEXTE = [];
for (const g of TEXTE) for (const [cheie, initial] of g.campuri) {
  DEFAULTS[cheie] = initial;
  CHEI_TEXTE.push(cheie);
}

// pune numele in locul lui {mireasa}, {mire} etc.
function umple(sir, date = {}) {
  return String(sir || "").replace(/\{(\w+)\}/g, (tot, k) => (date[k] !== undefined && date[k] !== null ? String(date[k]) : tot));
}

let cache = null;

async function getSettings() {
  if (cache && cache.until > Date.now()) return cache.value;
  let saved = {};
  try {
    saved = (await digi.loadJson("_setari.json", {})) || {};
  } catch (e) {
    console.error("Setari:", e.message);
  }
  const value = { ...DEFAULTS, ...saved };
  cache = { value, until: Date.now() + 60 * 1000 };
  return value;
}

async function saveSettings(patch) {
  const current = await getSettings();
  const value = { ...current };
  for (const key of Object.keys(DEFAULTS)) {
    if (patch[key] === undefined) continue;
    value[key] = typeof DEFAULTS[key] === "number" ? Number(patch[key]) || DEFAULTS[key] : String(patch[key]).replace(/\r\n?/g, "\n").trim();
    if (CHEI_TEXTE.includes(key) && !value[key]) value[key] = DEFAULTS[key];
  }
  value.maxVideoMB = Math.min(4000, Math.max(50, Math.round(Number(value.maxVideoMB) || DEFAULTS.maxVideoMB)));
  value.maxFotoMB = Math.min(500, Math.max(5, Math.round(Number(value.maxFotoMB) || DEFAULTS.maxFotoMB)));
  value.maxFisiere = Math.min(500, Math.max(10, Math.round(Number(value.maxFisiere) || DEFAULTS.maxFisiere)));
  value.instagram = value.instagram.replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/$/, "");
  if (value.site && !/^https?:\/\//.test(value.site)) value.site = "https://" + value.site;
  if (value.asteptare && !/^https?:\/\//.test(value.asteptare)) value.asteptare = "https://" + value.asteptare;
  await digi.saveJson("_setari.json", value);
  cache = { value, until: Date.now() + 60 * 1000 };
  return value;
}

module.exports = { getSettings, saveSettings, DEFAULTS, TEXTE, umple };
