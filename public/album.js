(function () {
  var D = JSON.parse(document.getElementById("date").textContent), $ = function (s) { return document.querySelector(s); };
  var Q = "?k=" + encodeURIComponent(D.k), N = D.deschideri.length, CIORNA = "album-" + D.slug, acum = 0, intoarce = false;
  var el = function (t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  var cate = function (n) { return n === 1 ? "o observație" : n + (n % 100 >= 20 || (n > 99 && n % 100 === 0) ? " de observații" : " observații"); };
  var ziua = function (iso) { return new Date(iso).toLocaleString("ro-RO", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }); };
  var poza = function (d) { return "/album/" + D.slug + "/foto/" + d.f + Q; };
  // Ce au scris, dar nu au trimis, rămâne pe telefonul lor.
  var c = {}; try { c = JSON.parse(localStorage.getItem(CIORNA) || "{}"); } catch (e) { } c.obs = c.obs || {}; c.general = c.general || "";
  var tine = function () { try { localStorage.setItem(CIORNA, JSON.stringify(c)); } catch (e) { } };
  var scrise = function () { return D.deschideri.filter(function (d) { return (c.obs[d.id] || "").trim(); }).length + (c.general.trim() ? 1 : 0); };
  var aprobat = function () { return D.trimiteri.filter(function (t) { return t.tip === "aprobat" && t.v === D.versiune; })[0]; };
  document.documentElement.style.setProperty("--raport", D.raport);

  function spuse(loc, ia) { // ce au trimis deja, la deschiderea ei
    loc.textContent = "";
    D.trimiteri.forEach(function (t) { var x = ia(t); if (!x) return; var p = el("p"); p.append(el("small", "", (t.v < D.versiune ? "Ați cerut la varianta dinainte" : "Ați trimis") + ", " + ziua(t.la)), x); loc.append(p); });
  }
  var A = $("#album");
  D.deschideri.forEach(function (d, i) {
    var a = el("article", "d"), b = el("button", "poza"), g = el("img"), r = el("div", "rand"), s = el("span", "", "Deschiderea " + (i + 1) + " din " + N), w = el("button", "scrie", "Scrie o observație"), t = el("textarea"), sp = el("div", "spus");
    b.type = w.type = "button"; b.style.aspectRatio = D.raport; b.setAttribute("aria-label", "Vezi mare deschiderea " + (i + 1)); g.alt = "Deschiderea " + (i + 1); g.loading = i < 2 ? "eager" : "lazy"; g.decoding = "async"; g.src = poza(d); g.draggable = false;
    g.onerror = function () { if (g.dataset.iar) return; g.dataset.iar = 1; setTimeout(function () { g.src = poza(d) + "&iar=1"; }, 1500); };
    if (d.noua) s.append(" ", el("em", "", "· modificată"));
    t.rows = 2; t.maxLength = 1000; t.setAttribute("aria-label", "Observație la deschiderea " + (i + 1)); t.placeholder = "Ce ați schimba aici?"; t.value = c.obs[d.id] || ""; t.hidden = !t.value; w.hidden = !!t.value;
    w.onclick = function () { t.hidden = false; w.hidden = true; t.focus(); };
    t.oninput = function () { c.obs[d.id] = t.value; tine(); bara(); };
    t.onblur = function () { if (!t.value.trim()) { t.hidden = true; w.hidden = false; } };
    b.onclick = function () { if (!tras) mare(d, i); };
    b.append(g); r.append(s, w); a.append(b, r, t, sp); A.append(a); d.el = a; d.t = t; d.w = w; d.sp = sp;
  });
  var G = $("#general"); G.value = c.general; G.oninput = function () { c.general = G.value; tine(); bara(); };

  function bara() {
    var n = scrise(); $("#cate").textContent = n ? "Ați scris " + cate(n) + ", încă " + (n === 1 ? "netrimisă" : "netrimise") : ""; $("#trimite").disabled = !n;
  }
  function stare() {
    var ap = aprobat(), acumTrimise = D.trimiteri.filter(function (t) { return t.v === D.versiune && t.tip === "observatii"; }), S = $("#stare"); S.textContent = ""; S.hidden = false;
    if (ap) S.append(el("b", "", "Albumul e aprobat"), "Ați aprobat pe " + ziua(ap.la) + ". Vă mulțumesc! De aici merge la tipar.");
    else if (acumTrimise.length) S.append(el("b", "", "Am primit observațiile"), "Lucrez la ele și vă scriu când e gata varianta nouă. O găsiți tot aici, la același link. Dacă v-ați mai gândit la ceva, puteți trimite din nou.");
    else if (D.versiune > 1) { var m = D.deschideri.filter(function (d) { return d.noua; }).length; S.append(el("b", "", "E gata varianta nouă"), m ? (m === 1 ? "O deschidere e schimbată față de data trecută. Sub ea" : m + (m >= 20 ? " de" : "") + " deschideri sunt schimbate față de data trecută. Sub ele") + " scrie „modificată”." : "Uitați-vă din nou prin album și spuneți-mi cum vi se pare."); }
    else S.hidden = true;
    $("#indemn").hidden = !!ap; $("#jos").hidden = !!ap; $("#altceva").hidden = !!ap && !D.trimiteri.some(function (t) { return t.general; }); G.hidden = !!ap; if (ap) $("#altceva label").textContent = "Despre tot albumul";
    D.deschideri.forEach(function (d) { if (ap) { d.t.hidden = d.w.hidden = true; } spuse(d.sp, function (t) { return t.obs && t.obs[d.id]; }); }); spuse($("#spusgeneral"), function (t) { return t.general; });
    bara();
  }

  function intreaba(titlu, text, da, nu) {
    return new Promise(function (ok) {
      var I = $("#intreb"), b = I.querySelectorAll("button"); I.querySelector("h2").textContent = titlu; I.querySelector("p").textContent = text; b[0].textContent = nu || ""; b[0].hidden = !nu; b[1].textContent = da;
      var r = false; b[0].onclick = function () { I.close(); }; b[1].onclick = function () { r = true; I.close(); }; I.onclose = function () { ok(r); }; I.showModal();
    });
  }
  function trimite(tip) {
    var B = [$("#trimite"), $("#aproba")], text = B[0].textContent; B.forEach(function (b) { b.disabled = true; }); (tip === "aprobat" ? B[1] : B[0]).textContent = "Se trimite…";
    fetch("/album/" + D.slug + "/trimite" + Q, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tip: tip, versiune: D.versiune, obs: c.obs, general: c.general }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || "Nu s-a putut trimite. Ce ați scris a rămas aici, încercați din nou."); return j; }); })
      .then(function (j) {
        D.trimiteri = j.trimiteri; if (tip === "observatii") { c = { obs: {}, general: "" }; tine(); G.value = ""; D.deschideri.forEach(function (d) { d.t.value = ""; d.t.hidden = true; d.w.hidden = false; }); }
        stare(); scrollTo({ top: 0, behavior: "smooth" });
      })
      .catch(function (e) { intreaba("Nu s-a trimis", e instanceof TypeError ? "Verificați internetul și încercați din nou. Ce ați scris a rămas aici." : e.message, "Am înțeles"); })
      .then(function () { B[0].textContent = text; B[1].textContent = "Aprob albumul"; B[1].disabled = false; bara(); });
  }
  $("#trimite").onclick = function () { trimite("observatii"); };
  $("#aproba").onclick = function () {
    var n = scrise(); if (n) return intreaba("Aveți observații netrimise", "Ați scris " + cate(n) + ". Trimiteți-le întâi, ca să le văd, sau ștergeți-le dacă v-ați răzgândit.", "Am înțeles");
    intreaba("Aprobați albumul?", "După aprobare îl trimit la tipar așa cum se vede acum și nu mai pot schimba nimic în el.", "Da, îl aprob", "Mai răsfoiesc").then(function (da) { if (da) trimite("aprobat"); });
  };

  // ---------- răsfoit ----------
  function mod(m) {
    document.body.classList.toggle("carte", m === "carte"); document.querySelectorAll("[data-mod]").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.mod === m); });
    try { localStorage.setItem("album-mod", m); } catch (e) { } arata();
  }
  function arata() { D.deschideri.forEach(function (d, i) { d.el.classList.toggle("acum", i === acum); if (Math.abs(i - acum) < 3 && document.body.classList.contains("carte")) d.el.querySelector("img").loading = "eager"; }); $("#unde").textContent = acum + 1 + " din " + N; $("#inapoi").disabled = !acum; $("#inainte").disabled = acum === N - 1; }
  function mergi(p) {
    var z = acum + p; if (z < 0 || z >= N || intoarce) return;
    var a = D.deschideri[acum].el.querySelector("img"), b = D.deschideri[z].el.querySelector("img"), h = D.deschideri[acum].el.querySelector(".poza").offsetHeight;
    if (matchMedia("(prefers-reduced-motion:reduce)").matches || !a.complete || !b.complete || !b.naturalWidth) { acum = z; return arata(); }
    // foaia care se întoarce: pe față jumătatea de acum, pe spate jumătatea următoarei; sub ea rămâne cealaltă jumătate veche
    var f = el("div", "foaie"), x = el("i"), y = el("i"), k = el("div", "acoper"), im = function (g) { return 'url("' + g.currentSrc + '")'; }, st = "0% 0", dr = "100% 0"; intoarce = true;
    f.style.height = k.style.height = h + "px"; x.style.backgroundImage = k.style.backgroundImage = im(a); y.style.backgroundImage = im(b);
    if (p > 0) { f.style.left = "50%"; f.style.transformOrigin = "0 50%"; x.style.backgroundPosition = dr; y.style.backgroundPosition = st; k.style.left = 0; k.style.backgroundPosition = st; }
    else { f.style.left = 0; f.style.transformOrigin = "100% 50%"; x.style.backgroundPosition = st; y.style.backgroundPosition = dr; k.style.left = "50%"; k.style.backgroundPosition = dr; }
    f.append(x, y); A.append(k, f); acum = z; arata(); f.offsetWidth; f.style.transform = "rotateY(" + (p > 0 ? -180 : 180) + "deg)";
    setTimeout(function () { f.remove(); k.remove(); intoarce = false; }, 730);
  }
  document.querySelectorAll("[data-mod]").forEach(function (b) { b.onclick = function () { mod(b.dataset.mod); }; });
  $("#inapoi").onclick = function () { mergi(-1); }; $("#inainte").onclick = function () { mergi(1); };
  var x0 = null, y0 = 0, tras = false;
  A.addEventListener("pointerdown", function (e) { tras = false; x0 = document.body.classList.contains("carte") && e.target.closest(".poza") ? e.clientX : null; y0 = e.clientY; });
  addEventListener("pointerup", function (e) { if (x0 === null) return; var d = e.clientX - x0; x0 = null; if (Math.abs(d) > 40 && Math.abs(d) > Math.abs(e.clientY - y0)) { tras = true; mergi(d < 0 ? 1 : -1); setTimeout(function () { tras = false; }, 50); } });
  addEventListener("pointercancel", function () { x0 = null; });
  addEventListener("keydown", function (e) {
    if (!$("#mare").hidden) { if (e.key === "Escape") inchide(); return; }
    if (/TEXTAREA/.test(e.target.tagName) || $("#intreb").open || !document.body.classList.contains("carte")) return;
    if (e.key === "ArrowRight") mergi(1); else if (e.key === "ArrowLeft") mergi(-1);
  });
  // ---------- poza mare: pe telefon se trage în lateral ----------
  var inainteMare = null;
  function mare(d, i) { var g = $("#mare img"), L = $("#maredoc"); inainteMare = document.activeElement; g.src = poza(d); g.alt = "Deschiderea " + (i + 1); $("#mare").hidden = false; document.body.style.overflow = "hidden"; L.scrollLeft = 0; $("#mare button").focus(); }
  function inchide() { $("#mare").hidden = true; document.body.style.overflow = ""; if (inainteMare) inainteMare.focus({ preventScroll: true }); }
  $("#mare button").onclick = inchide; $("#mare").onclick = function (e) { if (e.target.id === "maredoc") inchide(); };

  var m0 = "lista"; try { m0 = localStorage.getItem("album-mod") || "lista"; } catch (e) { } mod(m0); stare();
})();
