/* Răsfoitul 3D: foaia se trage cu mouse-ul sau cu degetul și se îndoaie după mână.
   Același fișier e folosit în album-studio (js/carte.js) și pe pagina mirilor (poze-nunta-app-nou/public/carte.js).
   Foaia dintre deschiderile j și j+1 are pe față jumătatea dreaptă din j și pe spate jumătatea stângă din j+1.
   t = 0: foaia stă în dreapta (se vede j); t = 1: stă în stânga (se vede j+1). */
function Carte(o) {
  // o.loc: elementul care are deschiderea în partea de sus; o.n(): câte sunt; o.acum(): a câta se vede
  // o.cutie(): chenarul deschiderii care se vede acum
  // o.img(i): poza gata încărcată sau null; o.gata(i): arată deschiderea i; o.prinde(e): se poate trage de aici?
  var L = o.loc, FASII = 18, INDOIT = 44, F = null, P = null, tras = false;
  var redus = matchMedia("(prefers-reduced-motion:reduce)");
  function el(c, tag) { var e = document.createElement(tag || "div"); e.className = c; return e; }

  function intreaga(i, w, h, r) { // deschiderea desenată o dată, cu umbra de la mijloc
    var c = document.createElement("canvas"), g = c.getContext("2d"), x; c.width = Math.round(w * r); c.height = Math.round(h * r);
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = "high"; g.drawImage(o.img(i), 0, 0, c.width, c.height);
    x = g.createLinearGradient(c.width * .45, 0, c.width * .55, 0); [[0, 0], [.46, .08], [.5, .19], [.54, .08], [1, 0]].forEach(function (p) { x.addColorStop(p[0], "rgba(0,0,0," + p[1] + ")"); });
    g.fillStyle = x; g.fillRect(c.width * .45, 0, c.width * .1, c.height); return c;
  }
  function felie(sursa, x, w, h, r) { // o bucată din deschidere, de la x, lată de w
    var c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w * r)); c.height = sursa.height; c.style.width = w + "px"; c.style.height = h + "px";
    c.getContext("2d").drawImage(sursa, Math.round(x * r), 0, c.width, c.height, 0, 0, c.width, c.height); return c;
  }
  function incepe(p) { // p = 1 înainte, -1 înapoi
    termina(); var a = o.acum(), z = a + p, j = Math.min(a, z); if (z < 0 || z >= o.n()) return false;
    if (!o.img(j) || !o.img(j + 1)) return null;
    var b = o.cutie().getBoundingClientRect(), l = L.getBoundingClientRect(), w = b.width, h = b.height, W = w / 2, r = Math.min(2, window.devicePixelRatio || 1), A = intreaga(j, w, h, r), B = intreaga(j + 1, w, h, r);
    var S = el("c3"), st = el("c3j"), dr = el("c3j c3d"), us = el("c3u"), ud = el("c3u"), tata = S, fasii = [], i;
    S.style.cssText = "left:" + (b.left - l.left) + "px;top:" + (b.top - l.top) + "px;width:" + w + "px;height:" + h + "px;perspective:" + Math.round(w * 2.7) + "px";
    st.append(felie(A, 0, W, h, r), us); dr.append(felie(B, W, W, h, r), ud); S.append(st, dr);
    for (i = 0; i < FASII; i++) {
      var x = Math.round(i * W / FASII), x2 = i === FASII - 1 ? W : Math.round((i + 1) * W / FASII), lat = x2 - x, plus = i < FASII - 1 ? 1.5 : 0, f = el("c3f"), fa = el("c3p"), sp = el("c3p c3s"), u1 = el("c3n"), u2 = el("c3n");
      f.style.left = (i ? fasii[i - 1].lat : W) + "px"; f.style.width = lat + "px"; f.style.height = h + "px"; fa.style.width = sp.style.width = lat + plus + "px"; sp.style.left = 0; sp.style.transformOrigin = (lat + plus) / 2 + "px 50%";
      fa.append(felie(A, W + x, lat + plus, h, r), u1); sp.append(felie(B, W - x2 - plus, lat + plus, h, r), u2);
      f.append(fa, sp); tata.append(f); tata = f; fasii.push({ e: f, lat: lat, u1: u1, u2: u2 });
    }
    L.append(S); F = { S: S, f: fasii, us: us, ud: ud, W: W, p: p, a: a, z: z, t: p > 0 ? 0 : 1, raf: 0, ceas: 0, bine: false }; pune(F.t); return true;
  }
  function pune(t) {
    F.t = t; var th = t * 180, ind = INDOIT * Math.sin(Math.PI * t) * F.p, v = 0, c = Math.cos(th * Math.PI / 180), s = Math.sin(th * Math.PI / 180);
    function unghi(q) { return Math.max(0, Math.min(180, th + ind * (q - .5))); }
    function umbra(u, fata) { return "rgba(18,14,8," + (fata ? .26 * Math.sin(Math.min(u, 90) * Math.PI / 180) : .2 * Math.sin(Math.max(u, 90) * Math.PI / 180)).toFixed(3) + ")"; }
    F.f.forEach(function (x, i) { // umbra curge de la o fâșie la alta, ca să nu se vadă dungi
      var u = unghi((i + .5) / FASII), a = unghi(i / FASII), b = unghi((i + 1) / FASII); x.e.style.transform = "rotateY(" + (v - u).toFixed(3) + "deg)"; v = u;
      x.u1.style.background = "linear-gradient(90deg," + umbra(a, 1) + "," + umbra(b, 1) + ")"; x.u2.style.background = "linear-gradient(270deg," + umbra(a) + "," + umbra(b) + ")";
    });
    F.ud.style.opacity = (c > 0 ? .5 * Math.min(1, s * 1.6) : .5 * Math.max(0, 1 + c * 2.5)).toFixed(3); F.ud.style.width = Math.max(18, 105 * Math.max(0, c) + 24) + "%";
    F.us.style.opacity = (c < 0 ? .5 * Math.min(1, s * 1.6) : .5 * Math.max(0, 1 - c * 2.5)).toFixed(3); F.us.style.width = Math.max(18, 105 * Math.max(0, -c) + 24) + "%";
  }
  function termina(lin) { // duce imediat la capăt ce era în mișcare
    if (!F) return; var x = F; F = null; cancelAnimationFrame(x.raf); clearTimeout(x.ceas);
    if (x.bine) o.gata(x.z);
    if (!lin) x.S.remove(); else setTimeout(function () { x.S.remove(); }, 90); // cât apare deschiderea de dedesubt
  }
  function lasa(bine, repede) { // foaia cade singură în partea potrivită
    var x = F; x.bine = bine; var t0 = x.t, t1 = (x.p > 0) === bine ? 1 : 0, dur = repede ? 180 + 520 * Math.abs(t1 - t0) : 950, start = 0; cancelAnimationFrame(x.raf);
    function pas(acum) {
      if (F !== x) return; if (!start) start = acum; var q = Math.min(1, (acum - start) / dur), e = repede ? 1 - Math.pow(1 - q, 3) : q < .5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
      pune(t0 + (t1 - t0) * e); if (q < 1) x.raf = requestAnimationFrame(pas); else termina(true);
    }
    x.raf = requestAnimationFrame(pas); x.ceas = setTimeout(function () { if (F === x) termina(true); }, dur + 600);
  }
  function mergi(p) {
    termina(); var z = o.acum() + p; if (z < 0 || z >= o.n()) return;
    if (redus.matches || !incepe(p)) return o.gata(z); lasa(true, false);
  }

  // ---------- trasul ----------
  function urmeaza() { var x = F; if (!x || !P || !P.foaie) return; var d = P.tinta - x.t; if (Math.abs(d) > .0005) pune(x.t + d * .38); x.raf = requestAnimationFrame(urmeaza); }
  L.addEventListener("pointerdown", function (e) {
    tras = false; if (P || e.button || e.isPrimary === false || !o.prinde(e)) return; termina();
    P = { id: e.pointerId, x: e.clientX, y: e.clientY, ux: e.clientX, ut: e.timeStamp, v: 0 };
  });
  addEventListener("pointermove", function (e) {
    if (!P || e.pointerId !== P.id) return; var dx = e.clientX - P.x, dy = e.clientY - P.y;
    if (!P.foaie) {
      if (P.nu || Math.hypot(dx, dy) < 7) return; tras = true; if (Math.abs(dx) < Math.abs(dy)) { P.nu = true; return; }
      var p = dx < 0 ? 1 : -1; if (!incepe(p)) { P.nu = true; return; }
      var b = F.S.getBoundingClientRect(), dinMijloc = (P.x - b.left - F.W) * p; P.raza = dinMijloc > 0 ? Math.max(dinMijloc, F.W * .5) : F.W * .5; P.foaie = true; P.p = p; document.body.classList.add("c3trage"); F.raf = requestAnimationFrame(urmeaza);
    }
    if (!F) return; var dt = e.timeStamp - P.ut; if (dt > 0) { P.v = .6 * P.v + .4 * (e.clientX - P.ux) / dt; P.ux = e.clientX; P.ut = e.timeStamp; }
    // locul prins de pe foaie rămâne sub mână: distanța lui față de cotor e raza * cos(unghi)
    var u = Math.acos(Math.max(-1, Math.min(1, 1 - Math.max(0, -dx * P.p) / P.raza))) / Math.PI; P.tinta = P.p > 0 ? u : 1 - u;
  });
  function sus(e) {
    if (!P || e.pointerId !== P.id) return; var x = P; P = null; document.body.classList.remove("c3trage"); if (!x.foaie || !F) return;
    var v = e.timeStamp - x.ut > 90 ? 0 : -x.v * x.p, u = x.p > 0 ? x.tinta : 1 - x.tinta; lasa(e.type === "pointerup" && (v > .35 || (u > .36 && v > -.35)), true);
  }
  addEventListener("pointerup", sus); addEventListener("pointercancel", sus);
  return { mergi: mergi, termina: termina, tras: function () { return tras; }, inMiscare: function () { return !!F; } };
}
