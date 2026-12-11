// Setarile paginii invitatilor (textele despre fotograf etc.).
// Se schimba din admin si se pastreaza pe Digi, in /Evenimente/_setari.json.
const digi = require("./digiStore");

const DEFAULTS = {
  fotograf: "Marian Mătălică",
  despre:
    "Sunt fotograful nunții de azi. Pozele mele ajung la miri peste câteva săptămâni, ale voastre ajung acum.",
  instagram: "marianm.ro",
  site: "https://marianm.ro",
  maxFotoMB: 40,
  maxVideoMB: 500,
  maxFisiere: 100,
  asteptare: "https://marianm.ro/poze",
};

// Textele care se pot schimba din Setari, pe grupuri. [cheie, text initial, unde apare]
// In texte merg {mireasa}, {mire}, {fotograf}, {site}, {instagram}. Gol = textul initial.
const TEXTE = [
  { grup: "Invitați · începutul paginii", despre: "Ce vede invitatul imediat după ce scanează codul.", campuri: [
    ["indemn", "Ai prins un moment frumos? Trimite-l aici.", "Textul de sub numele mirilor (fiecare nuntă poate avea textul ei, din pagina nunții)"],
    ["ajungPoze", "Pozele ajung direct la {mireasa} și {mire}.", "După textul de sub nume, la nunțile doar cu poze"],
    ["ajungVideo", "Pozele și filmările ajung direct la {mireasa} și {mire}.", "După textul de sub nume, la nunțile cu video"],
    ["intrebare", "Ce vrei să faci?", "Deasupra celor trei blocuri de alegere"],
    ["blocPozeTitlu", "Trimite pozele tale", "Primul bloc, la nunțile doar cu poze"],
    ["blocVideoTitlu", "Trimite poze și filmări", "Primul bloc, la nunțile cu video"],
    ["blocPozeSub", "ajung direct la {mireasa} și {mire}", "Sub titlul primului bloc"],
    ["blocCabinaTitlu", "Cabina foto virtuală", "Al doilea bloc (apare doar dacă cabina e pornită)"],
    ["blocCabinaSub", "o poză lângă miri, gata de story", "Sub titlul blocului de cabină"],
    ["blocMesajTitlu", "Lasă-le un gând", "Al treilea bloc"],
    ["blocMesajSub", "îl citesc după nuntă", "Sub titlul blocului de mesaj"],
  ]},
  { grup: "Invitați · pozele", despre: "Partea în care invitatul își alege și trimite pozele.", campuri: [
    ["pozeTitlu", "Pozele tale", "Titlul părții cu poze"],
    ["alegePoze", "Alege poze", "Butonul mare, la nunțile doar cu poze"],
    ["alegeVideo", "Alege poze și filmări", "Butonul mare, la nunțile cu video"],
    ["alegeDetalii", "din galeria telefonului, câte vrei", "Sub butonul mare"],
    ["adaugaAltele", "Mai adaug", "Pătratul de după poze, pentru încă una"],
    ["ideiTitlu", "Mirii nu au poze cu:", "Deasupra ideilor de poze"],
    ["ideiIndemn", "Ai una? Apasă și caut-o în telefon.", "Sub ideile de poze"],
    ["ideiPoze", "masa ta\nringul de dans\nun selfie cu ei\ntortul\nbunicii la dans", "Ideile de poze, câte una pe rând (la apăsare se deschide galeria)"],
    ["numeEticheta", "Numele tău", "Deasupra câmpului pentru nume"],
    ["numeIndiciu", "ca să știe mirii de la cine sunt", "Scris gri în câmpul pentru nume"],
    ["acord", "Sunt de acord ca Marian Mătălică să poată folosi ce trimit.", "Acordul pe care îl bifează invitații"],
    ["butonTrimite", "Trimite", "Butonul de trimis pozele; numărul se adaugă singur („Trimite 7 poze”)"],
  ]},
  { grup: "Invitați · fereastra de trimitere", despre: "Fereastra care apare cât se trimit pozele și la final.", campuri: [
    ["trimitereNota", "Lasă pagina deschisă până se termină.", "Sub bara care arată cât s-a trimis"],
    ["trimitereMesajTitlu", "Scrie-le ceva cât aștepți", "Titlul mesajului din fereastră, cât se trimit pozele"],
    ["trimitereMesajDupa", "Vrei să le scrii și câteva cuvinte?", "Titlul mesajului din fereastră, după ce au ajuns pozele"],
    ["trimitereMesajGata", "Mesajul a ajuns. Mulțumim!", "După ce pleacă mesajul din fereastră"],
    ["trimitereGata", "Mulțumim!", "După „3 poze au ajuns la [mireasă] și [mire].”"],
    ["gataCabina", "Fă-ți și o poză la cabină", "Butonul de la final spre cabină"],
    ["gataMaiTrimite", "Mai trimite", "Butonul de la final pentru alte poze"],
    ["trimitereInsta", "Între timp, vezi ce fotografiez:", "Sub mulțumire, înainte de @instagram"],
  ]},
  { grup: "Invitați · cabina foto", despre: "Blocul de pe pagina invitaților și pagina cabinei.", campuri: [
    ["cabinaText", "Fă-ți 1–3 poze și le lipim lângă {mireasa} și {mire}. Gata de pus în story.", "Textul blocului de pe pagina invitaților"],
    ["cabinaButon", "Intră în cabină", "Butonul blocului"],
    ["cabinaSub", "Fă-ți poze sau alege-le din telefon. Le lipim lângă {mireasa} și {mire} și le poți pune direct în story.", "Pagina cabinei, sub titlu"],
    ["cabinaCum", "Cum să arate?", "Pagina cabinei, deasupra modelelor"],
    ["cabinaCamera", "Fă pozele acum", "Butonul pentru cameră"],
    ["cabinaGalerie", "Alege din telefon", "Butonul pentru galerie"],
    ["cabinaLocuri", "Apasă pe fiecare loc și alege o poză, sau fă-le pe toate cu camera.", "Sub numele modelului, deasupra locurilor pentru poze"],
    ["cabinaMasa", "La ce masă stai?", "Câmpul pentru masă, la „Bilet de îmbarcare”"],
    ["cabinaGata", "Gata, fă imaginea", "Butonul de după ce sunt puse toate pozele"],
    ["cabinaGataClip", "Gata, fă clipul", "Același buton, la „Clip animat”"],
    ["cabinaClipLucru", "Se face clipul. Ține pagina deschisă, durează câteva secunde.", "Cât se face clipul animat"],
    ["cabinaAlta", "Fă alta", "Linkul de sub imagine, pentru încă una"],
    ["cabinaStory", "Pune în story", "Butonul de pus în story"],
    ["cabinaSalveaza", "Salvează în telefon", "Butonul de salvat imaginea"],
    ["cabinaCopie", "Trimite o copie și lui {mireasa} și {mire}", "Bifa de lângă imagine"],
    ["cabinaAmFost", "Am fost și noi", "Scris pe al doilea polaroid, când invitatul nu și-a pus numele"],
  ]},
  { grup: "Invitați · mesajul pentru miri", despre: "Partea de mesaje de pe pagina invitaților.", campuri: [
    ["mesajTitlu", "Câteva cuvinte pentru miri", "Titlul părții de mesaje"],
    ["mesajIntro", "Un gând, o urare, o amintire cu ei. {mireasa} și {mire} le vor citi pe toate.", "Sub titlu"],
    ["ideiMesaj", "o urare|Vă doresc \no amintire cu ei|Țin minte când \nun sfat|Un sfat de la mine: ", "Butoanele de început, câte unul pe rând: ce scrie pe buton | cu ce începe mesajul"],
    ["mesajEticheta", "Mesajul tău", "Deasupra câmpului de mesaj"],
    ["semnaturaEticheta", "Semnătura", "Deasupra câmpului de semnătură"],
    ["semnaturaIndiciu", "de exemplu, Ana și Mihai, nașii", "Scris gri în câmpul de semnătură"],
    ["butonMesaj", "Trimite mesajul", "Butonul de trimis mesajul"],
    ["mesajAjuns", "Mesajul tău a ajuns. Mulțumim!", "După ce pleacă mesajul"],
    ["mesajIncaUnul", "Mai scriu unul", "Linkul de sub mulțumire"],
    ["butonInstagram", "Urmărește-mă pe Instagram", "Jos pe pagină, butonul spre Instagram"],
  ]},
  { grup: "Pagina mirilor", campuri: [
    ["miriGol", "Aici apar pozele, filmările și mesajele pe care vi le trimit invitații. Încă n-a venit nimic.", "Sub nume, cât timp nu a venit nimic"],
    ["miriButonTot", "Descarcă tot", "Butonul mare; mărimea se adaugă singură"],
    ["miriButonPdf", "Doar mesajele, ca PDF", "Linkul de lângă butonul mare"],
    ["miriNota", "O singură arhivă, cu un folder pentru fiecare invitat și mesajele într-un PDF. Pe telefon poate dura mult; mai bine de pe calculator.", "Sub butoane"],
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

// textele care pot ramane goale (atunci nu mai apar pe pagina); celelalte revin la textul initial
const POT_FI_GOALE = new Set(["ideiTitlu", "ideiIndemn", "ideiPoze", "ideiMesaj"]);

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
    if (CHEI_TEXTE.includes(key) && !value[key] && !POT_FI_GOALE.has(key)) value[key] = DEFAULTS[key];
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

module.exports = { getSettings, saveSettings, DEFAULTS, TEXTE, umple, POT_FI_GOALE };
