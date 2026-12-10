/* Blocuri cu pozele, filmările și mesajele invitaților.
   Se pun în orice pagină (Wfolio sau pagina mirilor) așa:
   <div data-pm-eveniment="slug" data-pm-cheie="cheie" data-pm-arata="poze"></div>
   <script src="https://poze.marianm.ro/bloc.js" async></script>
   data-pm-arata: poze | filmari | mesaje
   Culorile și fontul se iau din pagină; se pot schimba cu variabilele --pm-*. */
(function () {
  var script = document.currentScript;
  var ORIGIN = script && script.src ? new URL(script.src).origin : location.origin;
  if (window.__pmBloc) {
    window.__pmBloc.porneste();
    return;
  }

  var CSS =
    ".pm-bloc{--pm-spatiu:8px;--pm-linie:rgba(0,0,0,.14);--pm-card:rgba(0,0,0,.035);--pm-slab:.68;font:inherit;color:inherit}" +
    ".pm-bloc *{box-sizing:border-box}.pm-bloc [hidden]{display:none!important}" +
    ".pm-gol{opacity:var(--pm-slab);margin:0}" +
    ".pm-grila{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:var(--pm-spatiu)}" +
    "@media(min-width:900px){.pm-grila{grid-template-columns:repeat(auto-fill,minmax(210px,1fr))}}" +
    ".pm-poza{display:block;padding:0;border:0;margin:0;background:var(--pm-card);aspect-ratio:4/5;overflow:hidden;cursor:zoom-in}" +
    ".pm-poza img{width:100%;height:100%;object-fit:cover;display:block;transition:opacity .4s;opacity:0}" +
    ".pm-poza img.pm-ok{opacity:1}" +
    ".pm-poza{position:relative}" +
    ".pm-cine{position:absolute;left:0;right:0;bottom:0;padding:18px 8px 6px;font-size:12px;line-height:1.2;text-align:left;color:#fff;background:linear-gradient(transparent,rgba(0,0,0,.55));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".pm-filtru{display:flex;gap:8px;overflow-x:auto;padding:2px 2px 14px;margin:0 0 4px;-webkit-overflow-scrolling:touch}" +
    ".pm-filtru-b{flex:none;font:inherit;font-size:14px;color:inherit;background:none;border:1px solid var(--pm-linie);border-radius:18px;padding:7px 14px;cursor:pointer;white-space:nowrap}" +
    ".pm-filtru-b[aria-pressed=true]{color:inherit;background:var(--pm-card);border-color:currentColor;font-weight:600}" +
    ".pm-poza:focus-visible{outline:2px solid currentColor;outline-offset:2px}" +
    ".pm-mai{display:block;margin:24px auto 0;font:inherit;color:inherit;background:none;border:1px solid currentColor;padding:12px 22px;cursor:pointer}" +
    ".pm-filmari{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:20px}" +
    ".pm-filmari figure{margin:0}" +
    ".pm-filmari video{width:100%;aspect-ratio:9/16;max-height:70vh;background:#000;display:block;object-fit:contain}" +
    ".pm-filmari figcaption,.pm-mesaj p.pm-de{font-size:.85em;opacity:var(--pm-slab);margin:8px 0 0}" +
    ".pm-mesaje{columns:3 260px;column-gap:20px}" +
    ".pm-mesaj{break-inside:avoid;margin:0 0 20px;padding:22px 22px 18px;background:var(--pm-card);border-top:1px solid var(--pm-linie)}" +
    ".pm-mesaj blockquote{margin:0;font-size:1.12em;line-height:1.5;white-space:pre-line}" +
    ".pm-descarca{display:inline-block;margin-top:8px;color:inherit}" +
    ".pm-lumina{position:fixed;inset:0;z-index:99999;background:#131917;color:#eef1ec;display:flex;flex-direction:column;font-family:inherit}" +
    ".pm-lumina[hidden]{display:none}" +
    ".pm-scena{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:12px;touch-action:pan-y}" +
    ".pm-scena img{max-width:100%;max-height:100%;object-fit:contain;display:block}" +
    ".pm-bara{display:flex;align-items:center;gap:16px;padding:12px 16px calc(12px + env(safe-area-inset-bottom));font-size:14px}" +
    ".pm-bara span{flex:1;opacity:.75}" +
    ".pm-bara a,.pm-bara button{color:inherit;font:inherit;background:none;border:1px solid rgba(238,241,236,.35);padding:9px 14px;cursor:pointer;text-decoration:none}" +
    ".pm-sageata{position:absolute;top:50%;transform:translateY(-50%);width:48px;height:64px;font-size:28px;line-height:1;color:#eef1ec;background:rgba(19,25,23,.4);border:0;cursor:pointer}" +
    ".pm-st{left:0}.pm-dr{right:0}" +
    "@media(hover:none){.pm-sageata{display:none}}";

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function ora(t) {
    var d = typeof t === "number" ? new Date(t) : new Date(Date.parse(t));
    if (isNaN(d)) return "";
    return d.toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Bucharest" });
  }
  function plural(n, unu, multe) {
    if (n === 1) return "o " + unu;
    return n + (n % 100 >= 20 || n % 100 === 0 ? " de " : " ") + multe;
  }

  // ---------- fereastra pentru poze mari ----------
  var lumina, lImg, lText, lDesc, lista = [], poz = 0;
  function faLumina() {
    if (lumina) return;
    lumina = el("div", "pm-lumina");
    lumina.hidden = true;
    lumina.setAttribute("role", "dialog");
    lumina.setAttribute("aria-modal", "true");
    lumina.setAttribute("aria-label", "Poză mărită");
    var scena = el("div", "pm-scena");
    lImg = el("img");
    lImg.alt = "";
    scena.appendChild(lImg);
    var st = el("button", "pm-sageata pm-st", "‹");
    st.setAttribute("aria-label", "Poza de dinainte");
    var dr = el("button", "pm-sageata pm-dr", "›");
    dr.setAttribute("aria-label", "Poza următoare");
    st.onclick = function () { arata(poz - 1); };
    dr.onclick = function () { arata(poz + 1); };
    var bara = el("div", "pm-bara");
    lText = el("span");
    lDesc = el("a", null, "Descarcă");
    var inchide = el("button", null, "Închide");
    inchide.onclick = ascunde;
    bara.appendChild(lText);
    bara.appendChild(lDesc);
    bara.appendChild(inchide);
    lumina.appendChild(scena);
    lumina.appendChild(st);
    lumina.appendChild(dr);
    lumina.appendChild(bara);
    scena.addEventListener("click", function (e) { if (e.target === scena) ascunde(); });
    var x0 = null;
    scena.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    scena.addEventListener("touchend", function (e) {
      if (x0 == null) return;
      var dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 50) arata(poz + (dx < 0 ? 1 : -1));
    });
    document.addEventListener("keydown", function (e) {
      if (lumina.hidden) return;
      if (e.key === "Escape") ascunde();
      if (e.key === "ArrowRight") arata(poz + 1);
      if (e.key === "ArrowLeft") arata(poz - 1);
    });
    document.body.appendChild(lumina);
  }
  var deUnde = null;
  function deschide(l, i, buton) {
    faLumina();
    lista = l;
    deUnde = buton;
    lumina.hidden = false;
    document.documentElement.style.overflow = "hidden";
    arata(i);
    lumina.querySelector(".pm-bara button").focus();
  }
  function ascunde() {
    lumina.hidden = true;
    document.documentElement.style.overflow = "";
    lImg.removeAttribute("src");
    if (deUnde) deUnde.focus();
  }
  function arata(i) {
    if (!lista.length) return;
    poz = (i + lista.length) % lista.length;
    var p = lista[poz];
    lImg.src = p.mini;
    var mare = new Image();
    mare.onload = function () { if (lista[poz] === p) lImg.src = p.mare; };
    mare.src = p.mare;
    lText.textContent = (poz + 1) + " din " + lista.length + (p.de && p.de !== "Fără nume" ? ", de la " + p.de : "");
    lDesc.href = p.mare + "&descarca=1";
  }

  // ---------- cele trei feluri de blocuri ----------
  function poze(loc, d) {
    if (!d.foto.length) return loc.appendChild(el("p", "pm-gol", "Încă nu au venit poze."));
    // filtrul pe invitati: apare cand pozele vin de la cel putin doi oameni
    var cati = {};
    d.foto.forEach(function (p) { cati[p.de] = (cati[p.de] || 0) + 1; });
    var nume = Object.keys(cati).sort(function (x, y) {
      if (x === "Fără nume") return 1;
      if (y === "Fără nume") return -1;
      return cati[y] - cati[x] || x.localeCompare(y, "ro");
    });
    var lista = d.foto;
    if (nume.length > 1) {
      var filtru = el("div", "pm-filtru");
      filtru.setAttribute("role", "group");
      filtru.setAttribute("aria-label", "Arată pozele de la");
      var butoane = [];
      var buton = function (text, cine) {
        var x = el("button", "pm-filtru-b", text);
        x.type = "button";
        x.setAttribute("aria-pressed", cine === null ? "true" : "false");
        x.onclick = function () {
          butoane.forEach(function (y) { y.setAttribute("aria-pressed", y === x ? "true" : "false"); });
          lista = cine === null ? d.foto : d.foto.filter(function (p) { return p.de === cine; });
          grila.innerHTML = "";
          aratate = 0;
          inca();
        };
        butoane.push(x);
        filtru.appendChild(x);
      };
      buton("Toți (" + d.foto.length + ")", null);
      nume.forEach(function (n) { buton(n + " (" + cati[n] + ")", n); });
      loc.appendChild(filtru);
    }
    var grila = el("div", "pm-grila");
    loc.appendChild(grila);
    var pas = Number(loc.getAttribute("data-pm-cate")) || 60;
    var aratate = 0;
    var mai = el("button", "pm-mai");
    function inca() {
      var l = lista;
      var pana = Math.min(l.length, aratate + pas);
      for (; aratate < pana; aratate++) {
        (function (i) {
          var p = l[i];
          var b = el("button", "pm-poza");
          b.type = "button";
          b.setAttribute("aria-label", "Mărește poza " + (i + 1) + (p.de !== "Fără nume" ? ", de la " + p.de : ""));
          var img = el("img");
          img.loading = "lazy";
          img.decoding = "async";
          img.alt = "";
          img.onload = function () { img.classList.add("pm-ok"); };
          img.src = p.mini;
          b.appendChild(img);
          if (p.de && p.de !== "Fără nume") b.appendChild(el("span", "pm-cine", p.de));
          b.onclick = function () { deschide(l, i, b); };
          grila.appendChild(b);
        })(aratate);
      }
      var rest = l.length - aratate;
      mai.hidden = rest <= 0;
      mai.textContent = "Arată încă " + plural(Math.min(rest, pas), "poză", "poze");
    }
    mai.onclick = inca;
    loc.appendChild(mai);
    inca();
  }

  function filmari(loc, d) {
    if (!d.video.length) return loc.appendChild(el("p", "pm-gol", "Încă nu au venit filmări."));
    var g = el("div", "pm-filmari");
    d.video.forEach(function (v) {
      var f = el("figure");
      var video = el("video");
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";
      video.src = v.src + "#t=0.1";
      f.appendChild(video);
      var txt = (v.de !== "Fără nume" ? "De la " + v.de : "Fără nume") + (ora(v.t) ? ", ora " + ora(v.t) : "");
      var cap = el("figcaption", null, txt + " ");
      var dl = el("a", "pm-descarca", "Descarcă");
      dl.href = v.src + "&descarca=1";
      cap.appendChild(dl);
      f.appendChild(cap);
      g.appendChild(f);
    });
    loc.appendChild(g);
  }

  function mesaje(loc, d) {
    if (!d.mesaje.length) return loc.appendChild(el("p", "pm-gol", "Încă nu au venit mesaje."));
    var g = el("div", "pm-mesaje");
    d.mesaje.forEach(function (m) {
      var c = el("figure", "pm-mesaj");
      c.appendChild(el("blockquote", null, m.text));
      c.appendChild(el("p", "pm-de", (m.nume || "Fără nume") + (ora(m.data) ? ", ora " + ora(m.data) : "")));
      g.appendChild(c);
    });
    loc.appendChild(g);
    if (loc.getAttribute("data-pm-descarca") !== "nu") {
      var a = el("a", "pm-descarca", "Descarcă mesajele (PDF)");
      a.href = d.mesajePdf || d.mesajeTxt;
      loc.appendChild(a);
    }
  }

  var FEL = { poze: poze, filmari: filmari, filmări: filmari, video: filmari, mesaje: mesaje };
  var cereri = {};
  function date(slug, cheie) {
    var k = slug + "|" + cheie;
    if (!cereri[k]) {
      cereri[k] = fetch(ORIGIN + "/api/miri/" + encodeURIComponent(slug) + "?k=" + encodeURIComponent(cheie))
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    }
    return cereri[k];
  }

  function porneste() {
    if (!document.getElementById("pm-stil")) {
      var st = el("style");
      st.id = "pm-stil";
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    var blocuri = document.querySelectorAll("[data-pm-eveniment]:not([data-pm-pornit])");
    Array.prototype.forEach.call(blocuri, function (loc) {
      loc.setAttribute("data-pm-pornit", "1");
      loc.classList.add("pm-bloc");
      var fel = FEL[(loc.getAttribute("data-pm-arata") || "poze").toLowerCase()] || poze;
      var asteapta = el("p", "pm-gol", "Se încarcă…");
      loc.appendChild(asteapta);
      // daca serverul doarme, prima incarcare dureaza cam un minut
      var lung = setTimeout(function () { asteapta.textContent = "Se încarcă, durează cam un minut…"; }, 5000);
      date(loc.getAttribute("data-pm-eveniment"), loc.getAttribute("data-pm-cheie") || "")
        .then(function (d) { clearTimeout(lung); asteapta.remove(); fel(loc, d); })
        .catch(function () {
          clearTimeout(lung);
          asteapta.textContent = "Nu s-au putut încărca. Reîncarcă pagina peste un minut.";
        });
    });
  }

  window.__pmBloc = { porneste: porneste };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", porneste);
  else porneste();
})();
