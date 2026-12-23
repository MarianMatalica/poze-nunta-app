// Pagina mirilor: „Descarca tot” si „Descarca” merg direct de pe Digi acolo unde browserul poate (arhiva-sw.js).
// Pe iPhone, iPad, Safari si in browserele din Facebook sau Instagram ramane descarcarea prin server.
(function () {
  var ua = navigator.userAgent, buton = document.querySelector("[data-tot]"), stare = document.getElementById("mers");
  var apple = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) || (/Safari\//.test(ua) && !/Chrom(e|ium)\/|Firefox\//.test(ua));
  if (!buton || !stare || apple || /; wv\)|FBAN|FBAV|Instagram/.test(ua) || !("serviceWorker" in navigator) || !window.ReadableStream) return;
  var reg = null, lucru = null;
  navigator.serviceWorker.register("/arhiva-sw.js", { scope: "/m/" }).then(function (r) {
    var w = r.active || r.waiting || r.installing;
    if (r.active) { reg = r; return; }
    w.addEventListener("statechange", function () { if (w.state === "activated") reg = r; });
  }).catch(function () {});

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
