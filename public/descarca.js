// Pagina mirilor: „Descarca tot” si „Descarca” iau fisierele direct de pe Digi, niciodata prin server.
//   calculator, Android: o singura arhiva, facuta de arhiva-sw.js;
//   iPhone, iPad si browserele fara service worker: arhiva in parti; pe iPhone, pozele se salveaza din meniul telefonului;
//   Facebook, Instagram si celelalte browsere de pe iPhone: rugam omul sa deschida pagina in Safari sau in Chrome.
// Daca nu merge nici a doua oara, serverul il anunta pe fotograf, care le trimite mirilor un link.
(function () {
  var ua = navigator.userAgent, buton = document.querySelector("[data-tot]"), stare = document.getElementById("mers");
  if (!buton || !stare) return;
  var inceput = buton.getAttribute("data-tot"), scris = buton.textContent, fotograf = stare.getAttribute("data-fotograf");
  var ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var UNDE = "Aici descărcarea nu merge. Deschideți pagina în " + (ios ? "Safari" : "Chrome") + ": copiați adresa sau folosiți meniul de sus și alegeți „Deschide în browser”.";
  function mb(n) { return n >= 1e9 ? (n / 1e9).toFixed(1).replace(".", ",") + " GB" : Math.round(n / 1e6) + " MB"; }
  function scrie(t) { stare.textContent = t; stare.hidden = !t; }

  // Nu a mers: spunem „l-am anuntat” doar daca serverul chiar a trimis e-mailul.
  async function nuMerge(ce, arata) {
    var ok = false;
    try { ok = (await fetch(inceput.replace("tot.zip", "nu-merge") + "&ce=" + ce, { method: "POST" })).ok; } catch (e) { return arata("Descărcarea nu a mers. Verificați internetul și mai încercați o dată."); }
    arata(ok ? "Descărcarea nu a mers. L-am anunțat pe " + fotograf + " și vă trimite el un link de unde le puteți lua." : "Descărcarea nu a mers. Scrieți-i lui " + fotograf + " și vă trimite el un link de unde le puteți lua.");
  }
  var banda = null;
  function pesteTot(t) { // mesaj care se vede si peste poza deschisa mare
    if (banda) banda.remove();
    banda = document.createElement("p");
    banda.setAttribute("role", "alert");
    banda.textContent = t;
    banda.style.cssText = "position:fixed;left:16px;right:16px;top:calc(16px + env(safe-area-inset-top));z-index:100000;max-width:460px;margin:0 auto;padding:14px 18px;border-radius:12px;background:#fff;color:#1c2624;font-size:16px;line-height:1.4;box-shadow:0 10px 30px rgba(0,0,0,.3)";
    document.body.appendChild(banda);
    var b = banda;
    setTimeout(function () { b.remove(); }, 12000);
  }
  function linkDeFisier(a) { return a && a !== buton && a.origin === location.origin && /^\/m\/[^/]+\/(foto|video)\//.test(a.pathname) && /[?&]descarca=1/.test(a.search); }

  if (/[?&]altfel=1/.test(location.search)) scrie(UNDE);
  if (/; wv\)|FBAN|FBAV|Instagram/.test(ua) || (ios && !/Version\/.*Safari\//.test(ua)) || !window.ReadableStream) {
    buton.addEventListener("click", function (ev) { ev.preventDefault(); scrie(UNDE); });
    return;
  }
  if (ios || !("serviceWorker" in navigator)) { inParti(); return; }
  var reg = null, lucru = null, faraSw = null;
  var gataSw = navigator.serviceWorker.register("/arhiva-sw.js", { scope: "/m/" }).then(function (r) {
    return new Promise(function (da, nu) {
      if (r.active) return da(reg = r);
      var w = r.waiting || r.installing;
      w.addEventListener("statechange", function () { if (w.state === "activated") da(reg = r); else if (w.state === "redundant") nu(new Error("sw")); });
      setTimeout(function () { nu(new Error("sw")); }, 15000);
    });
  });
  gataSw.catch(function () {});

  // ---------- arhiva in parti (iPhone) ----------
  function inParti() {
    var PARTE = 200e6, MARE = 300e6, parti = null, nr = 0, gataParte = null, lucreaza = false, treaz = null;
    var cod = null, nota = stare.nextElementSibling;
    var inapoi = document.createElement("a");
    inapoi.className = "nota";
    inapoi.style.cssText = "display:none;margin-top:10px";
    stare.after(inapoi);
    if (nota) nota.textContent = "Dacă arhiva e mare, vine în mai multe părți, pe care le salvați pe rând. Are un folder pentru fiecare invitat și mesajele într-un PDF.";
    function incarca() { // codul arhivei se ia abia cand e nevoie de el
      cod = cod || new Promise(function (da, nu) {
        var s = document.createElement("script");
        s.src = "/arhiva-zip.js"; s.onload = da; s.onerror = function () { cod = null; nu(new Error("cod")); };
        document.head.appendChild(s);
      });
      return cod;
    }
    function spune(fel) { fetch(inceput.replace("tot.zip", "descarcat") + "&fel=" + fel, { method: "POST" }).catch(function () {}); }
    function numeParte() { return parti.length > 1 ? "partea " + (nr + 1) + " din " + parti.length : "arhiva"; }
    // semn ca pagina lucra: daca il gasim la incarcare, telefonul a inchis pagina (memorie putina), deci facem parti mai mici
    function semn(da) { try { if (da) sessionStorage.setItem("pm-arhiva", "1"); else sessionStorage.removeItem("pm-arhiva"); } catch (e) {} }
    try {
      var caderi = Number(sessionStorage.getItem("pm-caderi") || 0);
      if (sessionStorage.getItem("pm-arhiva")) {
        semn(false);
        sessionStorage.setItem("pm-caderi", ++caderi);
        if (caderi === 1) scrie("Pagina s-a închis în timpul descărcării. Apăsați din nou pe buton; arhiva vine acum în părți mai mici.");
        else nuMerge("arhiva", scrie);
      }
      if (caderi) { PARTE = 60e6; MARE = 100e6; }
    } catch (e) {}
    function stins() { if (treaz) treaz.release().catch(function () {}); treaz = null; }
    async function pregateste(aDoua) {
      lucreaza = true;
      semn(true);
      buton.setAttribute("aria-disabled", "true");
      try {
        // ecranul ramane aprins: daca telefonul se blocheaza, descarcarea se opreste
        try { treaz = treaz || (await navigator.wakeLock.request("screen")); } catch (e) {}
        await incarca();
        if (!parti) {
          scrie("Pregătesc arhiva…");
          var r = await fetch(inceput.replace("tot.zip", "lista.json"), { cache: "no-store" });
          if (!r.ok) throw new Error("lista");
          var d = await r.json(), cat = 0;
          parti = [];
          d.fisiere.forEach(function (x) {
            if (x.m > MARE) return parti.push({ mare: x });
            var p = parti[parti.length - 1];
            if (!p || p.mare || cat + x.m > PARTE) { parti.push(p = { L: [] }); cat = 0; }
            p.L.push(x);
            cat += x.m;
          });
          parti.nume = d.nume;
          spune("incepute");
        }
        var p = parti[nr];
        if (p.mare) gataParte = { url: p.mare.u, nume: p.mare.nume.split("/").pop(), video: true }; // o filmare foarte mare se deschide direct de pe Digi
        else {
          p.L.forEach(function (x) { x.r = null; }); // la a doua incercare se iau din nou
          var st = { facute: 0, octeti: 0, lipsa: 0 }, bucati = [], blob = [], n = 0, total = p.L.reduce(function (s, x) { return s + x.m; }, 0);
          var ceas = setInterval(function () { scrie("Pregătesc " + numeParte() + ": " + mb(st.octeti) + " din " + mb(total) + ". Nu închideți pagina."); }, 500);
          try {
            for await (var b of zip(p.L, st, new AbortController(), function () {})) {
              bucati.push(b); n += b.length;
              if (n > 8e6) { blob.push(new Blob(bucati)); bucati = []; n = 0; } // nu tinem totul in memoria paginii
            }
          } finally { clearInterval(ceas); }
          var tot = new Blob(blob.concat(bucati), { type: "application/zip" });
          gataParte = { url: URL.createObjectURL(tot), nume: parti.length > 1 ? parti.nume.replace(/\.zip$/, "-" + (nr + 1) + ".zip") : parti.nume, local: true, lipsa: st.lipsa };
        }
        buton.href = gataParte.url;
        buton.setAttribute("download", gataParte.nume);
        if (gataParte.video) buton.target = "_blank"; else buton.removeAttribute("target");
        buton.textContent = (gataParte.video ? "Deschide " : "Salvează ") + numeParte();
        if (gataParte.video) scrie(numeParte().replace(/^p|^a/, function (c) { return c.toUpperCase(); }) + " e o filmare mare. Se deschide separat, iar de acolo o salvați din butonul de distribuire.");
        else scrie("E gata " + numeParte() + ". Apăsați pe buton ca să o salvați." + (gataParte.lipsa ? " Fișierele care nu s-au putut lua sunt trecute în „Lipsesc.txt”." : ""));
      } catch (e) {
        gataParte = null;
        if (!aDoua) { await new Promise(function (r) { setTimeout(r, 3000); }); return pregateste(true); } // mai incercam o data, singuri
        stins();
        buton.href = inceput;
        buton.textContent = nr ? "Încearcă din nou " + numeParte() : scris;
        await nuMerge("arhiva", scrie);
      }
      semn(false);
      buton.removeAttribute("aria-disabled");
      lucreaza = false;
    }
    buton.addEventListener("click", function (ev) {
      if (lucreaza) return ev.preventDefault();
      if (gataParte) { // linkul e deja al fisierului gata; dupa salvare trecem la partea urmatoare
        // telefonul mai intreaba o data daca vrei fisierul; cine apasa X il poate lua din nou din linkul de sub buton
        if (inapoi.url) URL.revokeObjectURL(inapoi.url);
        inapoi.url = gataParte.local ? gataParte.url : "";
        inapoi.href = gataParte.url;
        inapoi.download = gataParte.nume;
        inapoi.textContent = "Nu s-a salvat? Ia din nou " + numeParte();
        inapoi.style.display = "table";
        gataParte = null;
        nr++;
        lucreaza = true;
        setTimeout(function () {
          if (nr < parti.length) return pregateste();
          stins();
          spune("tot");
          var cate = parti.length;
          parti = null; nr = 0; lucreaza = false;
          buton.href = inceput; buton.setAttribute("download", ""); buton.removeAttribute("target"); buton.textContent = scris;
          scrie((cate > 1 ? "Aceasta a fost ultima parte. Găsiți arhivele" : "Găsiți arhiva") + (ios ? " în aplicația Fișiere, la Descărcări." : " la Descărcări."));
        }, 1500);
        return;
      }
      ev.preventDefault();
      pregateste();
    });

    // o singura poza sau filmare: se deschide meniul telefonului, cu „Salveaza imaginea”
    if (!ios || !navigator.canShare) return pregateste;
    document.addEventListener("click", async function (ev) {
      var a = ev.target.closest && ev.target.closest("a[href]");
      if (!linkDeFisier(a) || ev.defaultPrevented) return;
      ev.preventDefault();
      if (a.pmLucreaza) return;
      var adresa = a.href, f = a.pmGata && a.pmGata.adresa === adresa ? a.pmGata.f : null, text = a.pmText || (a.pmText = a.textContent);
      a.pmLucreaza = true;
      // in galerie acelasi link trece de la o poza la alta
      if (!a.pmOchi) (a.pmOchi = new MutationObserver(function () { a.pmGata = null; a.textContent = text; })).observe(a, { attributes: true, attributeFilter: ["href"] });
      try {
        if (!f) {
          a.textContent = "Se pregătește…";
          var c = new AbortController(), r = await fetch(adresa.replace(/&descarca=1/, ""), { signal: c.signal });
          if (!r.ok) throw new Error(String(r.status));
          if (Number(r.headers.get("content-length")) > MARE) { c.abort(); location.href = adresa; a.textContent = text; a.pmLucreaza = false; return; } // se deschide direct de pe Digi
          var b = await r.blob();
          f = new File([b], decodeURIComponent(new URL(adresa).pathname.split("/").pop()), { type: b.type });
          if (!navigator.canShare({ files: [f] })) throw new Error("nu se poate");
        }
        if (a.href !== adresa) { a.pmLucreaza = false; return; }
        await navigator.share({ files: [f] });
        a.pmGata = null;
        a.textContent = text;
      } catch (e) {
        if (a.href !== adresa) a.textContent = text;
        else if (e.name === "NotAllowedError" && f) { a.pmGata = { adresa: adresa, f: f }; a.textContent = "Salvează"; } // a durat prea mult; mai e nevoie de o apasare
        else { a.pmGata = null; a.textContent = text; if (e.name !== "AbortError") nuMerge("fisier", pesteTot); }
      }
      a.pmLucreaza = false;
    });
  }

  function porneste(url) { // un cadru ascuns: pagina ramane pe loc, iar browserul salveaza fisierul
    var f = document.createElement("iframe");
    f.hidden = true;
    f.src = url;
    document.body.appendChild(f);
    return f;
  }
  function deCate(n) { return n + (n % 100 >= 20 || (n && n % 100 === 0) ? " de" : "") + " fișiere"; }
  function gata(t) { clearInterval(lucru.ceas); lucru = null; buton.removeAttribute("aria-disabled"); scrie(t); }
  function ia(aDoua) {
    if (lucru) clearInterval(lucru.ceas);
    lucru = { id: Math.random().toString(36).slice(2), de: Date.now(), vazut: false, aDoua: aDoua };
    porneste(inceput + "&id=" + lucru.id);
    lucru.ceas = setInterval(function () {
      reg.active.postMessage({ id: lucru.id });
      if (Date.now() - (lucru.raspuns || lucru.de) > 40000) pica(); // serviciul nu mai raspunde
    }, 2000);
  }
  function pica() { // prima oara mai incercam singuri; a doua oara anuntam
    clearInterval(lucru.ceas);
    if (!lucru.aDoua) { scrie("Descărcarea s-a întrerupt. Mai încerc o dată…"); lucru.id = ""; setTimeout(function () { ia(true); }, 3000); return; }
    gata("Descărcarea nu a mers.");
    nuMerge("arhiva", scrie);
  }

  // la prima descarcare de pe un site, Safari intreaba; arhiva ajunge pe disc abia dupa raspuns
  var PERMITE = /Version\/.*Safari\//.test(ua) ? " Dacă Safari vă întreabă, permiteți descărcarea." : "";
  var fisiere = {}; // pozele cerute pe rand: id -> true
  navigator.serviceWorker.addEventListener("message", function (ev) {
    var d = ev.data || {};
    if (d.nuMerge) { if (fisiere[d.id]) { delete fisiere[d.id]; nuMerge("fisier", pesteTot); } return; }
    if (!lucru || !d.id || d.id !== lucru.id) return;
    var m = d.mers;
    if (!m) { if (lucru.vazut) pica(); return; }
    lucru.raspuns = Date.now();
    lucru.vazut = true;
    if (m.stare === "merge") { if (m.total) scrie("Se descarcă: " + m.facute + " din " + deCate(m.total) + ", " + mb(m.octeti) + ". Nu închideți pagina până la final." + PERMITE); }
    else if (m.stare === "gata") gata("Gata, arhiva e descărcată." + (m.lipsa ? " " + (m.lipsa === 1 ? "Un fișier nu s-a putut lua; îl găsiți" : "Câteva fișiere nu s-au putut lua; le găsiți") + " în lista „Lipsesc.txt” din arhivă." : "") + PERMITE);
    else if (m.stare === "oprit") gata("Descărcarea a fost oprită.");
    else pica();
  });

  document.addEventListener("click", function (ev) {
    var a = ev.target.closest && ev.target.closest("a[href]");
    if (!a || faraSw || ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
    if (a === buton) {
      ev.preventDefault();
      if (lucru || buton.getAttribute("aria-disabled")) return;
      buton.setAttribute("aria-disabled", "true");
      scrie("Pregătesc arhiva…");
      gataSw.then(function () { ia(false); }, function () { (faraSw = inParti())(); }); // fara serviciu, arhiva vine in parti
    } else if (linkDeFisier(a) && reg) {
      ev.preventDefault();
      var id = Math.random().toString(36).slice(2);
      fisiere[id] = true;
      porneste(a.href + "&id=" + id);
    }
  });
  addEventListener("beforeunload", function (ev) { if (lucru) { ev.preventDefault(); ev.returnValue = ""; } });
})();
