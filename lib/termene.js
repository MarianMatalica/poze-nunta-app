// Cat stau albumele pe Digi. La 30 de zile de la ultima trimitere se sterg singure, iar cu 5 zile inainte omul primeste un e-mail.
// Reguli: nu se sterge nimic fara un e-mail plecat cu cel putin „avert” zile inainte; albumele lui Marian si cele dinainte de foldere nu se ating.
// Termenul fiecarui album sta langa om, in _om_<id>.json, la albume[<id>].t = { cod, k, pastrat, pana, prelungit, aviz, eroare }.
const crypto = require("crypto");
const digi = require("./digiStore");

const RADACINA = "/Evenimente", STARE = "_albume-termene.json", CHEI = "_albume-chei.json";
const ZI = 24 * 3600 * 1000, IMPLICIT = { zile: 30, avert: 5, pornit: true, ultima: null, istoric: [] };
const RAGAZ = 30 * ZI; // serverul poate dormi mai multe zile: e-mailul ramane bun inca 30 de zile dupa data din el
const LUCRU = 12 * 3600 * 1000; // cat e ferit un album pe care omul tocmai il trimite din nou
const MAX_EMAILURI = 40; // pe rulare; Gmail lasa cam 100 pe zi, iar scriptul trimite si contractele
const curatMail = (v) => { const t = String(v || "").trim().toLowerCase(); return t.length <= 120 && /^[^\s@<>"(),;:\\]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(t) ? t : ""; };
const zi = (d) => new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", day: "numeric", month: "long", ...(new Date(d).getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) }).format(new Date(d));
const deZile = (n) => (n === 1 ? "o zi" : `${n}${n % 100 >= 20 || (n && n % 100 === 0) ? " de" : ""} zile`);
const html = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const faraLinkuri = (s) => String(s).replace(/\.(?=\S)/g, " ").replace(/\bwww\b/gi, "").trim(); // numele le scriu oamenii; in e-mail nu trebuie sa devina linkuri

let stareM = null;
async function stare(proaspat) {
  if (stareM && !proaspat) return stareM;
  const s = await digi.loadJson(STARE, null);
  if (!s && (await digi.folderFiles(RADACINA)).some((f) => f.name === STARE)) throw new Error("setarile albumelor nu se pot citi"); // mai bine nu sterg nimic
  return (stareM = { ...IMPLICIT, ...(s || {}) });
}
let randS = Promise.resolve();
// peste: din Admin se poate salva si peste un fisier stricat
const schimbaStare = (f, peste) => (randS = randS.catch(() => {}).then(async () => { const s = structuredClone(await stare(true).catch((e) => { if (peste) return IMPLICIT; throw e; })); f(s); await digi.saveJson(STARE, s); return (stareM = s); }));

// ---------- semnatura: scriptul Google trimite doar e-mailurile cerute de serverul acesta ----------
let chei = null;
async function cheile() {
  if (chei) return chei;
  let c = await digi.loadJson(CHEI, null);
  if (!c) {
    if ((await digi.folderFiles(RADACINA)).some((f) => f.name === CHEI)) throw new Error("cheile nu se pot citi");
    const p = crypto.generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
    c = { publica: p.publicKey, privata: p.privateKey };
    await digi.saveJson(CHEI, c);
  }
  return (chei = c);
}
const modulul = async () => Buffer.from(crypto.createPublicKey((await cheile()).publica).export({ format: "jwk" }).n, "base64url").toString("hex");
async function trimiteMail(url, m) {
  const mesaj = JSON.stringify({ ...m, id: crypto.randomBytes(8).toString("hex"), la: Date.now() });
  const semn = crypto.sign("sha256", Buffer.from(mesaj, "utf8"), (await cheile()).privata).toString("hex");
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ actiune: "album_mail", mesaj, semn }), signal: AbortSignal.timeout(60000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.eroare || `scriptul de e-mailuri a raspuns ${r.status}`);
}

module.exports = function termene({ omul, tineOm, peRand, citeste, sterge, linkMiri, ANUNT_URL, listaOameni }) {
  // Un album al omului: ce a trimis mirilor si fisierele de tipar au acelasi termen.
  async function albumul(o, id, proaspat) {
    const x = o.albume && o.albume[id];
    if (!x) return null;
    const L = (await Promise.all(["Pentru miri", "Tipar"].map((f) => x[f] && citeste(x[f], proaspat)))).filter((a) => a && a.om === o.id);
    if (!L.length) return null;
    const t = x.t || {}, ultima = Math.max(...L.map((a) => Date.parse((a.zip && a.zip.la) || a.trimisLa || a.creat) || Date.now()));
    return { id, nume: x.f, L, t, ultima };
  }
  function termen(o, a, s) { // null = nu se sterge singur
    if (o.sef || a.t.pastrat || !s.pornit) return null;
    const T = Math.max(a.ultima + s.zile * ZI, Date.parse(a.t.pana) || 0), w = a.t.aviz;
    const v = w && w.pentru === T && w.catre === o.email && Date.parse(w.la) > (Date.parse(s.schimbat) || 0) && Date.now() < Date.parse(w.sterge) + RAGAZ ? w : null; // alt termen, alta adresa, alte setari de atunci sau prea vechi = trebuie alt e-mail
    return { T, avizat: v, sterge: v ? Date.parse(v.sterge) : Math.max(T, Date.now() + s.avert * ZI) };
  }
  const inLucru = (a) => Date.now() - (Date.parse(a.t.lucru) || 0) < LUCRU;
  // O fisa care e pe Digi, dar nu se poate citi: nu stim ce e in ea, deci albumul nu se atinge.
  const stricat = async (o, id, nume) => { for (const f of ["Pentru miri", "Tipar"]) { const s = o.albume[id][f]; if (s && nume.has(`_album_${s}.json`) && !(await citeste(s, true))) return true; } return false; };
  const necitite = async (o, nume) => (await Promise.all(Object.values(o.albume || {}).flatMap((x) => ["Pentru miri", "Tipar"].map(async (f) => { const n = x[f] && `_album_${x[f]}.json`; return n && nume.has(n) && !(await citeste(x[f])) ? { om: o.nume, nume: x.f, fisier: n } : null; })))).filter(Boolean);
  const fisele = async () => new Set((await digi.folderFiles(RADACINA)).map((f) => f.name));
  async function noteaza(slug, req) { // omul incepe sa trimita albumul din nou
    const r = await citeste(slug), o = r && r.om && (await omul(r.om)), id = o && Object.keys(o.albume || {}).find((i) => Object.values(o.albume[i]).includes(slug));
    if (!req.sef && (!req.om || (r && r.om) !== req.om.id)) return; // doar albumele lui
    if (id && Date.now() - (Date.parse((o.albume[id].t || {}).lucru) || 0) > 3600 * 1000) await scrieT(o.id, id, (t) => { t.lucru = new Date().toISOString(); });
  }
  const scrieT = (omId, id, f) => peRand(`om:${omId}`, async () => { const o = structuredClone(await omul(omId, true)); if (!o || !o.albume[id]) return null; const t = (o.albume[id].t = o.albume[id].t || {}); f(t, o); await tineOm(o); return o; });

  function scrisoare(o, L, s) { // L: [{ a, sterge, miri, tipar, inca }]
    const unul = L.length === 1, prima = Math.min(...L.map((x) => x.sterge)), N = (x) => faraLinkuri(x.a.nume), om = faraLinkuri(o.nume);
    const areFisiere = L.some((x) => x.tipar || x.miri), cap = `Țin albumele pe server ${deZile(s.zile)} de la ultima trimitere, apoi se șterg singure. ${unul ? "Al tău se apropie de termen" : "Ale tale se apropie de termen"}${areFisiere ? ", așa că descarcă fișierele de care mai ai nevoie" : ""}.`, neterminat = (x) => (x.tipar || x.miri ? "" : " Trimiterea nu s-a terminat, așa că nu ai fișiere de descărcat.");
    const coada = "După ștergere, linkurile nu mai merg. Macheta rămâne în browserul în care ai lucrat și poți trimite albumul din nou oricând.";
    const linkuri = (x) => [x.tipar && ["Descarcă fișierele de tipar", x.tipar], x.miri && ["Vezi albumul trimis mirilor", x.miri], x.inca && [`Mai păstrează-l ${deZile(s.zile)}`, x.inca]].filter(Boolean);
    return {
      catre: o.email,
      subiect: unul ? `Albumul „${N(L[0])}” se șterge pe ${zi(L[0].sterge)}` : `${L.length}${L.length % 100 >= 20 ? " de" : ""} albume se șterg începând cu ${zi(prima)}`,
      text: [`Bună, ${om}!`, cap, ...L.map((x) => [`„${N(x)}” se șterge pe ${zi(x.sterge)}.${neterminat(x)}`, ...linkuri(x).map(([t, u]) => `${t}: ${u}`)].join("\n")), coada, "Marian"].join("\n\n"),
      html: `<div style="font:16px/1.55 -apple-system,Segoe UI,Arial,sans-serif;color:#23272c;max-width:560px"><p>Bună, ${html(om)}!</p><p>${cap}</p>${L.map((x) => `<div style="margin:22px 0;padding:18px 20px;border:1px solid #d5dbe0;border-radius:14px"><p style="margin:0 0 12px"><b>${html(N(x))}</b><br>Se șterge pe ${zi(x.sterge)}.${neterminat(x)}</p>${linkuri(x).map(([t, u]) => `<p style="margin:8px 0"><a href="${html(u)}" style="color:#1d5f8a">${html(t)}</a></p>`).join("")}</div>`).join("")}<p>${coada}</p><p>Marian</p></div>`,
    };
  }

  // Mirii au raspuns la albumul altcuiva: e-mailul merge la cel care l-a facut. Textul observatiilor nu e in e-mail; il vede in program.
  async function anuntaOmul(o, a, t) {
    const n = Object.keys(t.obs || {}).length + (t.general ? 1 : 0), N = faraLinkuri(a.nume), om = faraLinkuri(o.nume), da = t.tip === "aprobat", ce = n === 1 ? "o observație" : `${n}${n % 100 >= 20 || n % 100 === 0 ? " de" : ""} observații`;
    const P = [`Bună, ${om}!`, da ? `Albumul pentru ${N} e aprobat și poate merge la tipar.` : `${N} au trimis ${ce} la album.`, da ? "Înainte să-l trimiți la tipar, deschide-l în program și verifică dacă scrie „Aprobat de miri”." : "Deschide albumul în program, în browserul în care l-ai lucrat. Observațiile apar la fiecare deschidere."], u = "https://marianm.ro/album";
    await trimiteMail(ANUNT_URL, {
      catre: o.email, subiect: da ? `${N} au aprobat albumul` : `${N} au trimis ${ce} la album`,
      text: [...P, `Deschide programul: ${u}`, "Marian"].join("\n\n"),
      html: `<div style="font:16px/1.55 -apple-system,Segoe UI,Arial,sans-serif;color:#23272c;max-width:560px">${P.map((x) => `<p>${html(x)}</p>`).join("")}<p><a href="${u}" style="color:#1d5f8a">Deschide programul</a></p><p>Marian</p></div>`,
    });
  }

  // O sugestie scrisa in program. Adresa lui Marian sta in setarile serverului (SUGESTII_CATRE), nu in cod.
  async function anuntaSugestia(x) {
    const catre = curatMail(process.env.SUGESTII_CATRE);
    if (!catre) return; // o vede in Admin
    const de = `${faraLinkuri(x.nume)}${x.email ? `, ${x.email}` : ""}`;
    await trimiteMail(ANUNT_URL, {
      catre, subiect: `Sugestie pentru programul de albume, de la ${faraLinkuri(x.nume)}`,
      text: [`De la ${de}:`, x.text, x.email ? `Ca să răspunzi, scrie la ${x.email}.` : "Nu a lăsat o adresă de e-mail.", "O găsești și în Admin, în program."].join("\n\n"),
      html: `<div style="font:16px/1.55 -apple-system,Segoe UI,Arial,sans-serif;color:#23272c;max-width:560px"><p>De la <b>${html(faraLinkuri(x.nume))}</b>:</p><p style="white-space:pre-wrap;margin:18px 0;padding:16px 18px;border:1px solid #d5dbe0;border-radius:14px">${html(x.text)}</p><p>${x.email ? `Ca să răspunzi, scrie la <a href="mailto:${html(x.email)}" style="color:#1d5f8a">${html(x.email)}</a>.` : "Nu a lăsat o adresă de e-mail."}</p><p>O găsești și în Admin, în program.</p></div>`,
    });
  }

  async function ruleaza() {
    const s = await stare(true), facut = { emailuri: 0, sterse: 0, erori: 0 }, nume = await fisele();
    if (s.pornit) for (const id0 of await listaOameni()) {
      const o = await omul(id0, true);
      if (!o || o.sef || !o.email) continue; // fara e-mail nu am cum sa anunt, deci nu sterg
      const deAnuntat = [];
      for (const id of Object.keys(o.albume || {})) {
        const a = await albumul(o, id, true), t = a && termen(o, a, s);
        if (!t || inLucru(a) || (await stricat(o, id, nume))) continue;
        if (t.avizat) { if (Date.now() >= t.sterge) await stergeAlbum(o.id, id).then((da) => da && facut.sterse++, (e) => { facut.erori++; console.error("Albume, stergere la termen:", e.message); }); }
        else if (Date.now() >= t.T - s.avert * ZI) deAnuntat.push({ a, T: t.T, sterge: Math.max(t.T, Date.now() + s.avert * ZI) });
      }
      if (!deAnuntat.length || facut.emailuri >= MAX_EMAILURI) continue;
      try {
        for (const x of deAnuntat) {
          const n = await scrieT(o.id, x.a.id, (t) => { t.cod = t.cod || crypto.randomBytes(6).toString("hex"); t.k = t.k || crypto.randomBytes(12).toString("hex"); }), t = n.albume[x.a.id].t;
          for (const r of x.a.L) { if (r.fel === "tipar") { if (r.zip) x.tipar = await linkMiri(r, "tipar"); } else if (r.versiune) x.miri = await linkMiri(r); }
          if (!t.prelungit) x.inca = await linkMiri({ slug: `prelungire-${o.id}-${t.cod}`, cheie: t.k });
        }
        await trimiteMail(ANUNT_URL, scrisoare(o, deAnuntat, s));
        facut.emailuri++;
        for (const x of deAnuntat) await scrieT(o.id, x.a.id, (t) => { t.aviz = { la: new Date().toISOString(), catre: o.email, pentru: x.T, sterge: new Date(x.sterge).toISOString() }; delete t.eroare; });
      } catch (e) {
        facut.erori++;
        console.error("Albume, e-mail de termen:", e.message);
        for (const x of deAnuntat) await scrieT(o.id, x.a.id, (t) => { t.eroare = new Date().toISOString(); }).catch(() => {});
      }
    }
    await schimbaStare((n) => { n.ultima = new Date().toISOString(); });
    return facut;
  }
  // Verific totul inca o data chiar inainte. Pe rand cu celelalte schimbari ale omului, ca o trimitere noua sa nu nimereasca la mijloc.
  const stergeAlbum = (omId, id) => peRand(`om:${omId}`, async () => {
    const o = await omul(omId, true), a = o && (await albumul(o, id, true)), t = a && termen(o, a, await stare(true));
    if (!t || !t.avizat || Date.now() < t.sterge || inLucru(a) || (await stricat(o, id, await fisele()))) return false;
    for (const r of a.L) await sterge(r.slug);
    const x = o.albume[id];
    await digi.removeFile(`${RADACINA}/Albume/${x.d}/${x.f}`);
    const n = structuredClone(o); delete n.albume[id]; await tineOm(n);
    await schimbaStare((n) => { n.istoric = [{ album: a.nume, om: o.nume, la: new Date().toISOString() }, ...n.istoric].slice(0, 100); });
    return true;
  });

  // O data pe zi, orice l-ar fi trezit: programarea din GitHub sau cineva care lucreaza la un album.
  let lucrez = null, incercat = 0;
  async function zilnic() {
    if (lucrez) return lucrez;
    const s = await stare(), acum = Date.now();
    if (acum - (Date.parse(s.ultima) || 0) < 20 * 3600 * 1000 || acum - incercat < 3600 * 1000) return null;
    incercat = acum;
    return (lucrez = ruleaza().finally(() => { lucrez = null; }));
  }

  async function prelungire(omId, cod, k) { // linkul din e-mail
    const o = await omul(omId, true), id = o && Object.keys(o.albume || {}).find((i) => o.albume[i].t && o.albume[i].t.cod === cod);
    const t = id && o.albume[id].t;
    if (!t || !k || k.length !== t.k.length || !crypto.timingSafeEqual(Buffer.from(k), Buffer.from(t.k))) return null;
    const a = await albumul(o, id, true), s = await stare();
    return a ? { o, id, a, s, termen: termen(o, a, s) } : null;
  }
  const prelungeste = async (p) => { await scrieT(p.o.id, p.id, (t) => { if (t.prelungit) return; const d = Math.max(p.termen ? p.termen.sterge : 0, Date.now()); t.prelungit = new Date().toISOString(); t.pana = new Date(d + p.s.zile * ZI).toISOString(); }); };

  return { anuntaOmul, anuntaSugestia, noteaza, necitite, IMPLICIT, stare, schimbaStare, modulul, albumul, termen, zilnic, ruleaza, prelungire, prelungeste, scrieT, probaMail: (o, L, s) => trimiteMail(ANUNT_URL, scrisoare(o, L, s)), ZI };
};
Object.assign(module.exports, { trimiteMail, html, curatMail, zi, deZile });
