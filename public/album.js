(function () {
  var D = JSON.parse(document.getElementById("date").textContent), $ = function (s) { return document.querySelector(s); };
  var Q = "?k=" + encodeURIComponent(D.k), N = D.deschideri.length, C = D.coperta, CIORNA = "album-" + D.slug, acum = 0;
  var el = function (t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  var cate = function (n) { return n === 1 ? "o observație" : n + (n % 100 >= 20 || (n > 99 && n % 100 === 0) ? " de observații" : " observații"); };
  var ziua = function (iso) { return new Date(iso).toLocaleString("ro-RO", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }); };
  var poza = function (d) { return "/album/" + D.slug + "/foto/" + d.f + Q; };
  // tot ce se răsfoiește: coperta (dacă e trimisă), deschiderile, spatele
  var T = (C ? [{ id: "coperta", cop: "fata", f: C.fata, noua: C.noua }] : []).concat(D.deschideri, C ? [{ cop: "spate", f: C.spate }] : []);
  var numele = function (d) { return d.cop ? (d.cop === "fata" ? "Coperta, fața" : "Coperta, spatele") : "Deschiderea " + (D.deschideri.indexOf(d) + 1); };
  // Ce au scris, dar nu au trimis, rămâne pe telefonul lor.
  var c = {}; try { c = JSON.parse(localStorage.getItem(CIORNA) || "{}"); } catch (e) { } c.obs = c.obs || {}; c.general = c.general || "";
  var tine = function () { try { localStorage.setItem(CIORNA, JSON.stringify(c)); } catch (e) { } };
  var scrise = function () { return T.filter(function (d) { return (c.obs[d.id] || "").trim(); }).length + (c.general.trim() ? 1 : 0); };
  var aprobat = function () { return D.trimiteri.filter(function (t) { return t.tip === "aprobat" && t.v === D.versiune; })[0]; };
  document.documentElement.style.setProperty("--raport", D.raport);

  function spuse(loc, ia) { // ce au trimis deja, la deschiderea ei
    loc.textContent = "";
    D.trimiteri.forEach(function (t) { var x = ia(t); if (!x) return; var p = el("p"); p.append(el("small", "", (t.v < D.versiune ? "Ați cerut la varianta dinainte" : "Ați trimis") + ", " + ziua(t.la)), x); loc.append(p); });
  }
  var A = $("#album");
  T.forEach(function (d, i) {
    var a = el("article", "d" + (d.cop ? " cop " + d.cop : "")), b = el("button", "poza"), g = el("img"), r = el("div", "rand"), s = el("span", "", numele(d) + (d.cop ? "" : " din " + N)), w = el("button", "scrie", "Scrie o observație"), t = el("textarea"), sp = el("div", "spus");
    b.type = w.type = "button"; b.setAttribute("aria-label", "Vezi mare: " + numele(d)); g.alt = numele(d); g.loading = d.cop || i < 3 ? "eager" : "lazy"; g.decoding = "async"; g.src = poza(d); g.draggable = false;
    g.onerror = function () { if (g.dataset.iar) return; g.dataset.iar = 1; setTimeout(function () { g.src = poza(d) + "&iar=1"; }, 1500); };
    if (d.cop) { var p = el("canvas"); g.onload = function () { var K = g.naturalWidth; p.width = 2 * K; p.height = g.naturalHeight; p.getContext("2d").drawImage(g, d.cop === "fata" ? K : 0, 0); d.gata = p; }; } // fața stă în jumătatea din dreapta, ca la un album închis
    if (d.noua) s.append(" ", el("em", "", "· modificată"));
    t.rows = 2; t.maxLength = 1000; t.setAttribute("aria-label", "Observație: " + numele(d)); t.placeholder = d.cop ? "Ce ați schimba la copertă?" : "Ce ați schimba aici?"; t.value = c.obs[d.id] || ""; t.hidden = !t.value; w.hidden = !!t.value;
    w.onclick = function () { t.hidden = false; w.hidden = true; t.focus(); };
    t.oninput = function () { c.obs[d.id] = t.value; tine(); bara(); };
    t.onblur = function () { if (!t.value.trim()) { t.hidden = true; w.hidden = false; } };
    b.onclick = function () { if (!carte.tras()) mare(i); };
    b.append(d.cop ? p : g); r.append(s); a.append(b, r); if (d.id) { r.append(w); a.append(t, sp); d.t = t; d.w = w; d.sp = sp; } A.append(a); d.el = a; d.img = g;
  });
  var G = $("#general"); G.value = c.general; G.oninput = function () { c.general = G.value; tine(); bara(); };

  function bara() {
    var n = scrise(); $("#cate").textContent = n ? "Ați scris " + cate(n) + ", încă " + (n === 1 ? "netrimisă" : "netrimise") : ""; $("#trimite").disabled = !n;
  }
  function stare() {
    var ap = aprobat(), acumTrimise = D.trimiteri.filter(function (t) { return t.v === D.versiune && t.tip === "observatii"; }), S = $("#stare"); S.textContent = ""; S.hidden = false;
    if (ap) S.append(el("b", "", "Albumul e aprobat"), "Ați aprobat pe " + ziua(ap.la) + ". Vă mulțumesc! " + (D.tipar ? "E deja la tipar." : "De aici merge la tipar."), inPlus());
    else if (acumTrimise.length) S.append(el("b", "", "Am primit observațiile"), "Lucrez la ele și vă scriu când e gata varianta nouă. O găsiți tot aici, la același link. Dacă v-ați mai gândit la ceva, puteți trimite din nou.");
    else if (D.versiune > 1) { var m = D.deschideri.filter(function (d) { return d.noua; }).length; S.append(el("b", "", "E gata varianta nouă"), C && C.noua ? "Coperta" + (m ? " și " + (m === 1 ? "o deschidere" : m + (m >= 20 ? " de" : "") + " deschideri") + " sunt schimbate" : " e schimbată") + " față de data trecută. Sub " + (m ? "ele" : "ea") + " scrie „modificată”." : m ? (m === 1 ? "O deschidere e schimbată față de data trecută. Sub ea" : m + (m >= 20 ? " de" : "") + " deschideri sunt schimbate față de data trecută. Sub ele") + " scrie „modificată”." : "Uitați-vă din nou prin album și spuneți-mi cum vi se pare."); }
    else S.hidden = true;
    $("#indemn").hidden = !!ap; $("#jos").hidden = !!ap; $("#altceva").hidden = !!ap && !D.trimiteri.some(function (t) { return t.general; }); G.hidden = !!ap; if (ap) $("#altceva label").textContent = "Despre tot albumul";
    T.forEach(function (d) { if (!d.id) return; if (ap) { d.t.hidden = d.w.hidden = true; } spuse(d.sp, function (t) { return t.obs && t.obs[d.id]; }); }); spuse($("#spusgeneral"), function (t) { return t.general; });
    bara();
  }

  // ---------- albume în plus, după aprobare ----------
  var X = $("#extra"), P = D.preturi, ales = { a20: 0, a30: 0, cutii: 0 }, randuri = {};
  var cere = function () { return D.extra && D.extra.total ? D.extra : null; };
  var suma = function (a) { return Math.floor(a.a20 / 3) * P.p20[2] + (a.a20 % 3 ? P.p20[a.a20 % 3 - 1] : 0) + a.a30 * P.p30 + a.cutii * P.cutie; };
  var spus = function (a) { var n = function (x, f) { return x ? (x === 1 ? "un album " : x + " albume ") + f : ""; }; var L = [n(a.a20, "20×20"), n(a.a30, "30×30"), a.cutii ? (a.cutii === 1 ? "o cutie cu stick" : a.cutii + " cutii cu stick") : ""].filter(Boolean); return (L.length > 1 ? L.slice(0, -1).join(", ") + " și " : "") + L[L.length - 1]; };
  var patrat = !!P && Math.abs(D.raport - 2) < .1; // fără prețuri: albumul nu e trimis de Marian, deci fără ofertă; albumele în plus sunt 20×20 și 30×30, deci numai după o machetă pătrată
  function inPlus() { // rândul din cartonașul „Albumul e aprobat”
    var d = el("div", "inplus"), v = cere(); if (v) d.append("Ați cerut în plus " + spus(v) + ", în total " + v.total + " €. Vă scriu eu și stabilim restul.");
    if (!D.tipar && patrat) { var b = el("button", v ? "scrie" : "b2", v ? "Schimb ce am ales" : "Vreau un album în plus"); b.type = "button"; b.onclick = laExtra; d.append(b); }
    return d.childNodes.length ? d : "";
  }
  (P ? [["a20", "Album 20×20", P.p20[0] + " €. Două costă " + P.p20[1] + " €, trei " + P.p20[2] + " €.", 20], ["a30", "Album 30×30", P.p30 + " € bucata.", 30], ["cutii", "Cutie și stick USB", "Albumele în plus vin fără cutie. Cu tot cu stick, cutia costă " + P.cutie + " €."]] : []).forEach(function (r) {
    var d = el("div", "exr"), i = el("div", "exi"), t = el("div", "ext"), p = el("div", "expas"), m = el("button", "", "−"), o = el("output", "", "0"), u = el("button", "", "+"), schimb = function (k) { return function () { ales[r[0]] += k; extra(); }; };
    if (r[3]) { var g = el("img"); g.alt = ""; g.src = poza(C ? { f: C.fata } : D.deschideri[0]); g.style.width = r[3] / 30 * 100 + "%"; g.style.aspectRatio = C ? D.raport / 2 : D.raport; i.append(g); }
    m.type = u.type = "button"; m.setAttribute("aria-label", "Mai puține: " + r[1]); u.setAttribute("aria-label", "Mai multe: " + r[1]); m.onclick = schimb(-1); u.onclick = schimb(1); t.append(el("b", "", r[1]), el("span", "", r[2])); p.append(m, o, u); d.append(i, t, p); $("#exrand").append(d); randuri[r[0]] = { d: d, m: m, o: o, u: u };
  });
  function extra() {
    var a = ales, n = a.a20 + a.a30, v = cere(); a.cutii = Math.min(a.cutii, n);
    ["a20", "a30", "cutii"].forEach(function (k) { var r = randuri[k]; r.o.textContent = a[k]; r.m.disabled = !a[k]; r.u.disabled = a[k] >= (k === "cutii" ? Math.min(P.max, n) : P.max); }); randuri.cutii.d.hidden = !n;
    $("#extotal").textContent = n ? "În total " + suma(a) + " €" : ""; $("#exda").disabled = !n; $("#exnu").textContent = v ? "Nu mai vreau nimic în plus" : "Nu, mulțumim"; $("#exsus").textContent = v ? "Ați cerut deja " + spus(v) : "Albumul e aprobat. Vă mulțumesc!";
  }
  function pagina() { // #in-plus în adresă, ca butonul „înapoi” al telefonului să ducă la album
    var da = location.hash === "#in-plus" && !!aprobat() && !D.tipar && patrat, era = !X.hidden; if (da === era) return; X.hidden = !da; document.body.classList.toggle("inplus", da);
    if (da) { var v = cere(); ales = { a20: v ? v.a20 : 0, a30: v ? v.a30 : 0, cutii: v ? v.cutii : 0 }; mareDesk(false); extra(); X.querySelector("h2").focus({ preventScroll: true }); } else carte.asaza();
    scrollTo(0, 0);
  }
  function laExtra() { location.hash = "in-plus"; pagina(); }
  function laAlbum() { history.replaceState(null, "", location.pathname + location.search); pagina(); }
  function trimiteExtra(b, a) {
    var B = [$("#exda"), $("#exnu")], text = b.textContent; B.forEach(function (x) { x.disabled = true; }); b.textContent = "Se trimite…";
    fetch("/album/" + D.slug + "/extra" + Q, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(a) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || "Nu s-a putut trimite. Încercați din nou."); return j; }); })
      .then(function (j) { D.extra = j.extra; stare(); laAlbum(); })
      .catch(function (e) { intreaba("Nu s-a trimis", e instanceof TypeError ? "Verificați internetul și încercați din nou." : e.message, "Am înțeles"); })
      .then(function () { b.textContent = text; B[1].disabled = false; extra(); });
  }
  $("#exda").onclick = function () { trimiteExtra(this, ales); }; $("#exnu").onclick = function () { trimiteExtra(this, { a20: 0, a30: 0, cutii: 0 }); }; $("#exinapoi").onclick = laAlbum; addEventListener("hashchange", pagina);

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
        D.trimiteri = j.trimiteri; if (tip === "observatii") { c = { obs: {}, general: "" }; tine(); G.value = ""; T.forEach(function (d) { if (!d.id) return; d.t.value = ""; d.t.hidden = true; d.w.hidden = false; }); }
        stare(); if (tip === "aprobat" && !cere() && !D.tipar && patrat) laExtra(); else scrollTo({ top: 0, behavior: "smooth" });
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
  function mod(m, tine) {
    carte.termina();
    document.body.classList.toggle("carte", m === "carte"); document.querySelectorAll("[data-mod]").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.mod === m); });
    if (tine !== false) try { localStorage.setItem("album-mod", m); } catch (e) { } arata(); carte.asaza();
  }
  function arata() { T.forEach(function (d, i) { d.el.classList.toggle("acum", i === acum); if (Math.abs(i - acum) < 3 && document.body.classList.contains("carte")) d.img.loading = "eager"; }); $("#unde").textContent = T[acum].cop ? "Coperta" : D.deschideri.indexOf(T[acum]) + 1 + " din " + N; $("#inapoi").disabled = !acum; $("#inainte").disabled = acum === T.length - 1; $("#mareinapoi").disabled = !acum; $("#mareinainte").disabled = acum === T.length - 1; }
  // foaia 3D (carte.js) e aceeași ca în aplicația de machetat
  var carte = Carte({
    loc: A, n: function () { return T.length; }, acum: function () { return acum; }, cutie: function () { return T[acum].el.querySelector(".poza"); },
    img: function (i) { var g = T[i].img; if (T[i].cop) return T[i].gata || null; return g.complete && g.naturalWidth ? g : null; },
    gata: function (i) { acum = i; arata(); }, prinde: function (e) { return document.body.classList.contains("carte") && !!e.target.closest(".poza"); },
    // coperta: album închis pe mijloc, care se deschide spre stânga și se închide la spate
    gol: function (i) { return { fata: "st", spate: "dr" }[T[i].cop]; }, muchie: function () { return C.muchie; },
    deplas: C && function (p) { if (!document.body.classList.contains("carte")) return 0; var W = A.clientWidth / 4, n = T.length - 1; return p < 1 ? (p - 1) * W : p > n - 1 ? (p - n + 1) * W : 0; }
  });
  var mergi = carte.mergi; addEventListener("resize", function () { carte.termina(); carte.asaza(); });
  document.querySelectorAll("[data-mod]").forEach(function (b) { b.onclick = function () { mod(b.dataset.mod); }; });
  $("#inapoi").onclick = function () { mergi(-1); }; $("#inainte").onclick = function () { mergi(1); };
  addEventListener("keydown", function (e) {
    if (!X.hidden) { if (e.key === "Escape" && !$("#intreb").open) laAlbum(); return; }
    if (!$("#mare").hidden) { if (e.key === "Escape") inchide(); else if (e.key === "ArrowRight") altaMare(1); else if (e.key === "ArrowLeft") altaMare(-1); return; }
    if (e.key === "Escape" && eMare()) return mareDesk(false);
    if (/TEXTAREA/.test(e.target.tagName) || $("#intreb").open || !document.body.classList.contains("carte")) return;
    if (e.key === "ArrowRight") mergi(1); else if (e.key === "ArrowLeft") mergi(-1);
  });
  // ---------- albumul mare ----------
  // Pe ecran lat e chiar albumul, pe tot ecranul, și foaia se întoarce la fel. Pe telefonul ținut în picioare e poza mare, trasă în lateral, cu săgeți.
  var dinLista = false, jos = null, inainteMare = null, inPicioare = matchMedia("(orientation:portrait) and (max-width:800px)");
  function eMare() { return document.body.classList.contains("mare"); }
  function mareDesk(da) {
    if (da === eMare()) return; if (da) { dinLista = !document.body.classList.contains("carte"); inainteMare = scrollY; }
    document.body.classList.toggle("mare", da); mod(da || !dinLista ? "carte" : "lista", false); if (dinLista && !da) T[acum].el.scrollIntoView({ block: "center" }); else scrollTo(0, da ? 0 : inainteMare);
  }
  function mare(i) {
    acum = i; if (!inPicioare.matches) { mareDesk(!eMare()); return; }
    arata(); inainteMare = document.activeElement; $("#mare").hidden = false; document.body.style.overflow = "hidden"; pozaMare(); $("#mare button").focus();
  }
  function pozaMare() { var g = $("#mare img"); g.src = poza(T[acum]); g.alt = numele(T[acum]); $("#maredoc").scrollLeft = 0; }
  function altaMare(p) { if (!T[acum + p]) return; acum += p; arata(); pozaMare(); }
  function inchide() { $("#mare").hidden = true; document.body.style.overflow = ""; if (!document.body.classList.contains("carte")) T[acum].el.scrollIntoView({ block: "center" }); if (inainteMare && inainteMare.focus) inainteMare.focus({ preventScroll: true }); }
  $("#mare button").onclick = inchide; $("#mare").onclick = function (e) { if (e.target.id === "maredoc") inchide(); };
  $("#mareinapoi").onclick = function () { altaMare(-1); }; $("#mareinainte").onclick = function () { altaMare(1); }; $("#micsoreaza").onclick = function () { mareDesk(false); };
  document.addEventListener("pointerdown", function (e) { jos = e.target; }); document.addEventListener("click", function (e) { if (eMare() && e.target === jos && !e.target.closest(".poza, button, dialog")) mareDesk(false); }); // clic pe lângă album
  inPicioare.addEventListener("change", function () { if (inPicioare.matches) mareDesk(false); else if (!$("#mare").hidden) inchide(); });

  var m0 = "lista"; try { m0 = localStorage.getItem("album-mod") || "lista"; } catch (e) { } mod(m0); stare(); pagina();
})();
