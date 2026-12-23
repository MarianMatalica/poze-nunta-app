// Pagina mirilor: „Descarca tot” si „Descarca” merg direct de pe Digi acolo unde browserul poate (arhiva-sw.js).
// Pe iPhone si iPad, in Safari, arhiva vine in parti, iar pozele se salveaza din meniul telefonului.
// In browserele din Facebook sau Instagram si in celelalte browsere de pe iPhone ramane descarcarea prin server.
(function () {
  var ua = navigator.userAgent, buton = document.querySelector("[data-tot]"), stare = document.getElementById("mers");
  var ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (!buton || !stare || /; wv\)|FBAN|FBAV|Instagram/.test(ua) || !window.ReadableStream) return;
  if (ios) { if (/Version\/.*Safari\//.test(ua)) peIphone(); return; }
  if (!("serviceWorker" in navigator)) return;
  var reg = null, lucru = null;
  navigator.serviceWorker.register("/arhiva-sw.js", { scope: "/m/" }).then(function (r) {
    var w = r.active || r.waiting || r.installing;
    if (r.active) { reg = r; return; }
    w.addEventListener("statechange", function () { if (w.state === "activated") reg = r; });
  }).catch(function () {});

  // ---------- iPhone ----------
  function peIphone() {
    var PARTE = 200e6, MARE = 300e6, parti = null, nr = 0, gataParte = null, lucreaza = false, treaz = null, esec = false, scris = buton.textContent, inceput = buton.getAttribute("data-tot");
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
    function prinServer() { buton.href = inceput + "&server=1"; buton.setAttribute("download", ""); buton.textContent = scris; }
    // semn ca pagina lucra: daca il gasim la incarcare, telefonul a inchis pagina (memorie putina) si arhiva se ia prin server
    function semn(da) { try { if (da) sessionStorage.setItem("pm-arhiva", "1"); else sessionStorage.removeItem("pm-arhiva"); } catch (e) {} }
    try { if (sessionStorage.getItem("pm-arhiva")) { semn(false); prinServer(); } } catch (e) {}
    function stins() { if (treaz) treaz.release().catch(function () {}); treaz = null; }
    async function pregateste() {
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
        if (p.mare) gataParte = { url: p.mare.u + "&descarca=1", nume: p.mare.nume.split("/").pop() }; // o filmare foarte mare vine separat, prin server
        else {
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
        esec = false;
        buton.href = gataParte.url;
        buton.setAttribute("download", gataParte.nume);
        buton.textContent = "Salvează " + numeParte();
        scrie("E gata " + numeParte() + ". Apăsați pe buton ca să o salvați." + (gataParte.lipsa ? " Fișierele care nu s-au putut lua sunt trecute în „Lipsesc.txt”." : ""));
      } catch (e) {
        gataParte = null;
        stins();
        // o parte de mai tarziu se mai incearca o data; altfel, apasarea urmatoare ia toata arhiva prin server
        if (nr && !esec) { esec = true; buton.textContent = "Încearcă din nou " + numeParte(); }
        else { parti = null; nr = 0; esec = false; prinServer(); }
        scrie("Descărcarea s-a întrerupt. Apăsați încă o dată pe buton.");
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
          buton.href = inceput; buton.setAttribute("download", ""); buton.textContent = scris;
          scrie((cate > 1 ? "Aceasta a fost ultima parte. Găsiți arhivele" : "Găsiți arhiva") + " în aplicația Fișiere, la Descărcări.");
        }, 1500);
        return;
      }
      if (/&server=1/.test(buton.href)) return setTimeout(function () { buton.href = inceput; scrie(""); }, 0);
      ev.preventDefault();
      pregateste();
    });

    // o singura poza sau filmare: se deschide meniul telefonului, cu „Salveaza imaginea”
    if (!navigator.canShare) return;
    document.addEventListener("click", async function (ev) {
      var a = ev.target.closest && ev.target.closest("a[href]");
      if (!a || a === buton || ev.defaultPrevented || a.origin !== location.origin || !/^\/m\/[^/]+\/(foto|video)\//.test(a.pathname) || !/[?&]descarca=1/.test(a.search)) return;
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
          if (Number(r.headers.get("content-length")) > MARE) { c.abort(); throw new Error("prea mare"); }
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
        else { a.pmGata = null; a.textContent = text; if (e.name !== "AbortError") location.href = adresa; } // prin server, ca inainte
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
  function mb(n) { return n >= 1e9 ? (n / 1e9).toFixed(1).replace(".", ",") + " GB" : Math.round(n / 1e6) + " MB"; }
  function scrie(t) { stare.textContent = t; stare.hidden = !t; }
  function deCate(n) { return n + (n % 100 >= 20 || (n && n % 100 === 0) ? " de" : "") + " fișiere"; }
  function gata(t) { clearInterval(lucru.ceas); lucru = null; buton.removeAttribute("aria-disabled"); scrie(t); }

  navigator.serviceWorker.addEventListener("message", function (ev) {
    if (!lucru || !ev.data || ev.data.id !== lucru.id) return;
    var m = ev.data.mers;
    lucru.raspuns = Date.now();
    if (!m) {
      if (lucru.vazut) { gata("Descărcarea s-a întrerupt. Apăsați încă o dată pe buton."); buton.href = buton.getAttribute("data-tot") + "&server=1"; }
      else if (Date.now() - lucru.de > 60000) gata(""); // a luat-o prin server; de aici se ocupa browserul
      return;
    }
    lucru.vazut = true;
    if (m.stare === "merge") scrie("Se descarcă: " + m.facute + " din " + deCate(m.total) + ", " + mb(m.octeti) + ". Nu închideți pagina până la final.");
    else if (m.stare === "gata") gata("Gata, arhiva e descărcată." + (m.lipsa ? " " + (m.lipsa === 1 ? "Un fișier nu s-a putut lua; îl găsiți" : "Câteva fișiere nu s-au putut lua; le găsiți") + " în lista „Lipsesc.txt” din arhivă." : ""));
    else if (m.stare === "oprit") gata("Descărcarea a fost oprită.");
    else { gata("Descărcarea s-a întrerupt. Apăsați încă o dată pe buton."); buton.href = buton.getAttribute("data-tot") + "&server=1"; } // a doua oara, prin server
  });

  document.addEventListener("click", function (ev) {
    var a = ev.target.closest && ev.target.closest("a[href]");
    if (!a || !reg || !reg.active || ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
    if (a === buton) {
      if (lucru) return ev.preventDefault();
      if (/&server=1/.test(a.href)) return setTimeout(function () { a.href = a.getAttribute("data-tot"); scrie(""); }, 0);
      ev.preventDefault();
      lucru = { id: Math.random().toString(36).slice(2), de: Date.now(), vazut: false };
      buton.setAttribute("aria-disabled", "true");
      scrie("Pregătesc arhiva…");
      porneste(a.href + "&id=" + lucru.id);
      lucru.ceas = setInterval(function () { reg.active.postMessage({ id: lucru.id }); }, 2000);
    } else if (/^\/m\/[^/]+\/(foto|video)\//.test(a.pathname) && /[?&]descarca=1/.test(a.search) && a.origin === location.origin) {
      ev.preventDefault();
      porneste(a.href);
    }
  });
  addEventListener("beforeunload", function (ev) { if (lucru) { ev.preventDefault(); ev.returnValue = ""; } });
})();
