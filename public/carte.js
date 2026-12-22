/* Răsfoitul 3D: foaia se trage cu mouse-ul sau cu degetul și se îndoaie din locul de unde e prinsă.
   Același fișier e folosit în album-studio (js/carte.js) și pe pagina mirilor (poze-nunta-app-nou/public/carte.js).
   Foaia dintre deschiderile j și j+1 are pe față jumătatea dreaptă din j și pe spate jumătatea stângă din j+1.
   t = 0: foaia stă în dreapta (se vede j); t = 1: stă în stânga (se vede j+1).
   Foaia se înfășoară pe un con cu vârful pe cotor: prinsă de colț, se ridică întâi colțul; prinsă la mijloc, vine dreaptă. Copertele sunt tari și nu se îndoaie. */
function Carte(o) {
  // o.loc: elementul care are deschiderea în partea de sus; o.n(): câte sunt; o.acum(): a câta se vede
  // o.cutie(): chenarul deschiderii care se vede acum
  // o.img(i): poza gata încărcată sau null; o.gata(i): arată deschiderea i; o.prinde(e): se poate trage de aici?
  // Doar când albumul are coperte: o.gol(i): jumătatea goală, "st" sau "dr"; o.muchie(): culoarea muchiei, [r,g,b] între 0 și 1
  // o.deplas(p): cât se mută albumul în lateral, în pixeli, când e la poziția p (coperta închisă stă pe mijloc)
  var L = o.loc, NX = 34, NY = 22, F = null, P = null, tras = false, G = null;
  var redus = matchMedia("(prefers-reduced-motion:reduce)");
  var gol = function (i) { return o.gol ? o.gol(i) || "" : ""; }, deplas = function (p) { return o.deplas ? o.deplas(p) : 0; };
  function el(c, tag) { var e = document.createElement(tag || "div"); e.className = c; return e; }
  function muta(p) { if (o.deplas) L.style.transform = "translateX(" + deplas(p).toFixed(2) + "px)"; }

  // ---------- desenul 3D ----------
  function pornesteGL() {
    if (G && !G.gl.isContextLost()) return G; if (G === false) return null;
    var c = document.createElement("canvas"), gl = c.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true }); if (!gl) { G = false; return null; }
    function sh(t, s) { var x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); }
    var p = gl.createProgram(), U = {};
    sh(gl.VERTEX_SHADER, "attribute vec3 a;attribute vec3 n;attribute vec2 t;uniform vec4 v;uniform vec4 l;varying vec3 N;varying vec2 T;void main(){vec3 q=a;if(l.w>.5){q.xy+=a.z*l.xy;q.z=l.z;}N=n;T=t;float w=1.-q.z/v.x;gl_Position=vec4(q.x*v.y,q.y*v.z,-q.z*v.w*w,w);}");
    sh(gl.FRAGMENT_SHADER, "precision mediump float;varying vec3 N;varying vec2 T;uniform sampler2D f,s;uniform vec4 c;uniform float m;void main(){if(m>.5){gl_FragColor=c;return;}vec3 k=normalize(N);float b=sqrt(max(0.,1.-k.z*k.z));if(gl_FrontFacing)gl_FragColor=vec4(texture2D(f,T).rgb*(1.-b*(.18-.07*k.y)),1.);else gl_FragColor=vec4(texture2D(s,vec2(1.-T.x,T.y)).rgb*(1.-b*(.13+.07*k.y)),1.);}");
    gl.bindAttribLocation(p, 0, "a"); gl.bindAttribLocation(p, 1, "n"); gl.bindAttribLocation(p, 2, "t"); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { G = false; return null; } gl.useProgram(p);
    ["v", "l", "c", "m", "f", "s"].forEach(function (x) { U[x] = gl.getUniformLocation(p, x); }); gl.uniform1i(U.f, 0); gl.uniform1i(U.s, 1);
    var ix = [], uv = [], n1 = NX + 1, i, j; for (j = 0; j <= NY; j++) for (i = 0; i <= NX; i++) { uv.push(i / NX, 1 - j / NY); if (i < NX && j < NY) { var q = j * n1 + i; ix.push(q, q + 1, q + n1 + 1, q, q + n1 + 1, q + n1); } }
    var bi = gl.createBuffer(), bt = gl.createBuffer(), bp = gl.createBuffer(), bn = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bi); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, bt); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW); [0, 1, 2].forEach(function (x) { gl.enableVertexAttribArray(x); });
    var an = gl.getExtension("EXT_texture_filter_anisotropic"), tex = [0, 1].map(function (x) { var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + x); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (an) gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); return t; });
    var rim = []; for (i = 0; i <= NX; i++) rim.push(i); for (j = 1; j <= NY; j++) rim.push(j * n1 + NX); for (i = NX - 1; i >= 0; i--) rim.push(NY * n1 + i);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return G = { c: c, gl: gl, U: U, n: ix.length, bi: bi, bt: bt, bp: bp, bn: bn, tex: tex, rim: rim, poz: new Float32Array(n1 * (NY + 1) * 3), nor: new Float32Array(n1 * (NY + 1) * 3) };
  }
  function indoitura(t, a) { // forma foii la momentul t; a = de unde e prinsă: 1 sus, 0 la mijloc, -1 jos
    var W = F.W, h = F.h, x = Math.abs(a), B = F.tare ? 0 : (.8 + .85 * x) * Math.sin(Math.PI * t), D = h * Math.min(60, .45 / Math.max(x, .001) - .1), al = Math.asin(W / Math.hypot(W, D)), un = Math.atan2(1, B / al), ro = Math.PI * t - B / 2;
    return { sus: a > 0, D: D, S: Math.sin(un), C: Math.cos(un), r: Math.cos(ro), q: Math.sin(ro) };
  }
  function punct(k, s, y, out, n) { // s = distanța de la cotor, y = de la mijloc în sus
    var h = F.h / 2, R = Math.hypot(s, (k.sus ? h - y : h + y) + k.D), b = Math.asin(Math.min(1, s / R)) / k.S, r = R * k.S, z = r * (1 - Math.cos(b)), x = r * Math.sin(b), v = R - k.D - z * k.S; z *= k.C;
    out[n] = (x * k.r - z * k.q) * F.p; out[n + 1] = k.sus ? h - v : v - h; out[n + 2] = Math.max(0, x * k.q + z * k.r);
  }
  function deseneaza(t) {
    var g = G.gl, U = G.U, W = F.W, h = F.h, A = G.poz, N = G.nor, n1 = NX + 1, k = indoitura(F.p > 0 ? t : 1 - t, F.a0), i, j, q;
    for (j = 0; j <= NY; j++) for (i = 0; i <= NX; i++) punct(k, i / NX * W, j / NY * h - h / 2, A, (j * n1 + i) * 3);
    for (j = 0; j <= NY; j++) for (i = 0; i <= NX; i++) {
      q = (j * n1 + i) * 3; var l = (j * n1 + Math.max(0, i - 1)) * 3, d = (j * n1 + Math.min(NX, i + 1)) * 3, u = (Math.max(0, j - 1) * n1 + i) * 3, v = (Math.min(NY, j + 1) * n1 + i) * 3, x1 = A[d] - A[l], y1 = A[d + 1] - A[l + 1], z1 = A[d + 2] - A[l + 2], x2 = A[v] - A[u], y2 = A[v + 1] - A[u + 1], z2 = A[v + 2] - A[u + 2];
      var nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2, m = Math.hypot(nx, ny, nz) || 1; N[q] = nx / m; N[q + 1] = ny / m; N[q + 2] = nz / m;
    }
    function pune(loc, buf, date) { g.bindBuffer(g.ARRAY_BUFFER, buf); g.bufferData(g.ARRAY_BUFFER, date, g.DYNAMIC_DRAW); g.vertexAttribPointer(loc, 3, g.FLOAT, false, 0, 0); }
    function mutate(cat) { var r = new Float32Array(A.length); for (var i = 0; i < r.length; i++) r[i] = A[i] + N[i] * cat; return r; }
    g.viewport(0, 0, G.c.width, G.c.height); g.disable(g.SCISSOR_TEST); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    g.uniform4f(U.v, 5.4 * W, 2 / F.cw, 2 / F.ch, .7 / W); g.bindBuffer(g.ARRAY_BUFFER, G.bt); g.vertexAttribPointer(2, 2, g.FLOAT, false, 0, 0); pune(0, G.bp, A); pune(1, G.bn, N); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, G.bi);
    // umbra pe paginile de dedesubt: aproape de foaie e strânsă, unde foaia e ridicată se împrăștie
    var r = G.c.width / F.cw, x0 = (F.cw / 2 - (F.golS ? 0 : W)) * r, x9 = (F.cw / 2 + (F.golD ? 0 : W)) * r, y0 = (F.ch - h) / 2 * r; g.enable(g.SCISSOR_TEST); g.scissor(Math.round(x0), Math.round(y0), Math.round(x9 - x0), Math.round(h * r));
    g.uniform1f(U.m, 1); g.disable(g.CULL_FACE); for (i = 0; i < 30; i++) { q = .03 + i * .0145; g.uniform4f(U.l, q * (t < .5 ? 1 : -1) * Math.abs(Math.cos(Math.PI * t)), -.03 - i * .005, .01 + i * .004, 1); g.uniform4f(U.c, 0, 0, 0, .0145); g.drawElements(g.TRIANGLES, G.n, g.UNSIGNED_SHORT, 0); }
    g.disable(g.SCISSOR_TEST); g.clear(g.DEPTH_BUFFER_BIT); g.uniform4f(U.l, 0, 0, 0, 0); g.uniform1f(U.m, 0);
    if (!F.tare) g.drawElements(g.TRIANGLES, G.n, g.UNSIGNED_SHORT, 0);
    else { // coperta: două fețe și muchia dintre ele
      var gr = W * .011, of = F.tare === "fata" ? gr : 0, ob = gr - of, X = mutate(of), Y = mutate(-ob), S = [], ob2 = o.muchie ? o.muchie() : [.2, .2, .2]; g.enable(g.CULL_FACE);
      g.cullFace(g.BACK); pune(0, G.bp, X); g.drawElements(g.TRIANGLES, G.n, g.UNSIGNED_SHORT, 0); g.cullFace(g.FRONT); pune(0, G.bp, Y); g.drawElements(g.TRIANGLES, G.n, g.UNSIGNED_SHORT, 0); g.disable(g.CULL_FACE);
      G.rim.forEach(function (n) { n *= 3; S.push(X[n], X[n + 1], X[n + 2], Y[n], Y[n + 1], Y[n + 2]); }); g.uniform1f(U.m, 1); g.uniform4f(U.c, ob2[0], ob2[1], ob2[2], 1); pune(0, G.bp, new Float32Array(S)); g.disableVertexAttribArray(1); g.disableVertexAttribArray(2); g.drawArrays(g.TRIANGLE_STRIP, 0, S.length / 3); g.enableVertexAttribArray(1); g.enableVertexAttribArray(2);
    }
  }

  // ---------- pregătirea foii ----------
  function intreaga(i, w, h, r) { // deschiderea desenată o dată, cu umbra de la mijloc
    var c = document.createElement("canvas"), g = c.getContext("2d"), x; c.width = Math.round(w * r); c.height = Math.round(h * r); g.imageSmoothingQuality = "high";
    if (gol(i)) { g.drawImage(o.img(i), 0, 0, c.width, c.height); return c; }
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(o.img(i), 0, 0, c.width, c.height);
    x = g.createLinearGradient(c.width * .45, 0, c.width * .55, 0); [[0, 0], [.46, .08], [.5, .19], [.54, .08], [1, 0]].forEach(function (p) { x.addColorStop(p[0], "rgba(0,0,0," + p[1] + ")"); });
    g.fillStyle = x; g.fillRect(c.width * .45, 0, c.width * .1, c.height); return c;
  }
  function felie(sursa, x, w, h, r) { // o bucată din deschidere, de la x, lată de w
    var c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * r)); c.height = sursa.height; c.style.width = w + "px"; c.style.height = h + "px";
    c.getContext("2d").drawImage(sursa, Math.round(x * r), 0, c.width, c.height, 0, 0, c.width, c.height); return c;
  }
  function incepe(p, sus) { // p = 1 înainte, -1 înapoi; sus = de unde e prinsă foaia, între -1 (jos) și 1 (sus)
    termina(); var a = o.acum(), z = a + p, j = Math.min(a, z); if (z < 0 || z >= o.n()) return false;
    if (!o.img(j) || !o.img(j + 1) || !pornesteGL()) return null;
    var cut = o.cutie(), b = cut.getBoundingClientRect(), l = L.getBoundingClientRect(), w = b.width, h = b.height, W = w / 2, r = Math.min(2, window.devicePixelRatio || 1), A = intreaga(j, w, h, r), B = intreaga(j + 1, w, h, r), g = G.gl;
    var S = el("c3"), st = el("c3j"), dr = el("c3j c3d"), gS = gol(j) === "st", gD = gol(j + 1) === "dr", us = el("c3b"), ud = el("c3b"), cw = Math.round(w * 1.34), ch = Math.round(h * 1.4);
    S.style.cssText = "left:" + (b.left - l.left) + "px;top:" + (b.top - l.top) + "px;width:" + w + "px;height:" + h + "px"; st.append(felie(A, 0, W, h, r)); dr.append(felie(B, W, W, h, r));
    if (gS || gD) { us.style.width = "50%"; ud.style.left = "50%"; S.append(us, ud); } else S.append(us); S.append(st, dr);
    try { [felie(A, W, W, h, r), felie(B, 0, W, h, r)].forEach(function (c, i) { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, G.tex[i]); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, c); g.generateMipmap(g.TEXTURE_2D); }); } catch (e) { return null; } // poză de pe alt server: pagina se schimbă direct
    G.c.width = Math.round(cw * r); G.c.height = Math.round(ch * r); G.c.style.cssText = "position:absolute;left:" + (w - cw) / 2 + "px;top:" + (h - ch) / 2 + "px;width:" + cw + "px;height:" + ch + "px"; S.append(G.c);
    F = { S: S, W: W, h: h, cw: cw, ch: ch, p: p, a: a, z: z, j: j, a0: sus || 0, t: p > 0 ? 0 : 1, raf: 0, ceas: 0, bine: false, cut: cut, us: us, ud: ud, golS: gS, golD: gD, tare: gS ? "fata" : gD ? "spate" : "" };
    L.append(S); pune(F.t); cut.style.visibility = "hidden"; return true;
  }
  function pune(t) {
    F.t = t; deseneaza(t); muta(F.j + t); if (F.golS) F.us.style.opacity = Math.max(0, t * 6 - 5); if (F.golD) F.ud.style.opacity = Math.max(0, 1 - t * 6);
  }
  function termina(lin) { // duce imediat la capăt ce era în mișcare
    if (!F) return; var x = F; F = null; cancelAnimationFrame(x.raf); clearTimeout(x.ceas); x.cut.style.visibility = "";
    if (x.bine) o.gata(x.z); muta(o.acum());
    if (!lin) x.S.remove(); else { x.S.classList.add("c3x"); setTimeout(function () { x.S.remove(); }, 90); } // cât apare deschiderea de dedesubt
  }
  function lasa(bine, repede) { // foaia cade singură în partea potrivită
    var x = F; x.bine = bine; var t0 = x.t, t1 = (x.p > 0) === bine ? 1 : 0, dur = repede ? 200 + 560 * Math.abs(t1 - t0) : x.tare ? 1150 : 950, start = 0; cancelAnimationFrame(x.raf);
    function pas(acum) {
      if (F !== x) return; if (!start) start = acum; var q = Math.min(1, (acum - start) / dur), e = repede ? 1 - Math.pow(1 - q, 3) : q < .5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
      pune(t0 + (t1 - t0) * e); if (q < 1) x.raf = requestAnimationFrame(pas); else termina(true);
    }
    x.raf = requestAnimationFrame(pas); x.ceas = setTimeout(function () { if (F === x) termina(true); }, dur + 600);
  }
  function mergi(p) {
    termina(); var z = o.acum() + p; if (z < 0 || z >= o.n()) return;
    if (redus.matches || !incepe(p, -.45)) { o.gata(z); muta(z); return; } lasa(true, false);
  }

  // ---------- trasul ----------
  function peEcran(u) { // unde ajunge pe ecran, în lateral, locul prins, când foaia e întoarsă cât u (0 = neatinsă, 1 = întoarsă)
    var v = [0, 0, 0]; punct(indoitura(u, F.a0), P.s, P.y0, v, 0); return deplas(F.j + (F.p > 0 ? u : 1 - u)) + v[0] / (1 - v[2] / (5.4 * F.W));
  }
  function urmeaza() {
    var x = F; if (!x || !P || !P.foaie) return; var da = P.inc - x.a0; x.a0 += da * .2;
    var de = 0, la = 1, i, m, vrea = P.x0 + P.dx; for (i = 0; i < 16; i++) { m = (de + la) / 2; if ((peEcran(m) - vrea) * x.p > 0) de = m; else la = m; } P.u = P.dx * x.p >= 0 ? 0 : (de + la) / 2; // locul prins rămâne sub mână
    var d = (x.p > 0 ? P.u : 1 - P.u) - x.t; if (Math.abs(d) > .0004 || Math.abs(da) > .002) pune(x.t + d * .42); x.raf = requestAnimationFrame(urmeaza);
  }
  L.addEventListener("pointerdown", function (e) {
    tras = false; if (P || e.button || e.isPrimary === false || !o.prinde(e)) return; termina();
    P = { id: e.pointerId, x: e.clientX, y: e.clientY, ux: e.clientX, ut: e.timeStamp, v: 0 };
  });
  addEventListener("pointermove", function (e) {
    if (!P || e.pointerId !== P.id) return; var dx = e.clientX - P.x, dy = e.clientY - P.y;
    if (!P.foaie) {
      if (P.nu || Math.hypot(dx, dy) < 7) return; tras = true; if (Math.abs(dx) < Math.abs(dy)) { P.nu = true; return; }
      var p = dx < 0 ? 1 : -1, c = o.cutie().getBoundingClientRect(), sus = Math.max(-1, Math.min(1, (c.top + c.height / 2 - P.y) / (c.height * .46))); if (!incepe(p, sus)) { P.nu = true; return; }
      P.s = Math.min(F.W, Math.max(F.W * .5, (P.x - c.left - F.W) * p)); P.y0 = sus * F.h * .46; P.sus = P.inc = sus; P.x0 = 0; P.x0 = peEcran(0); P.u = 0; P.foaie = true; document.body.classList.add("c3trage"); F.raf = requestAnimationFrame(urmeaza);
    }
    if (!F) return; var dt = e.timeStamp - P.ut; if (dt > 0) { P.v = .6 * P.v + .4 * (e.clientX - P.ux) / dt; P.ux = e.clientX; P.ut = e.timeStamp; }
    P.dx = dx; P.inc = Math.max(-1, Math.min(1, P.sus + dy / F.h * .9)); // și mișcarea în sus sau în jos schimbă felul în care se îndoaie
  });
  function sus(e) {
    if (!P || e.pointerId !== P.id) return; var x = P; P = null; document.body.classList.remove("c3trage"); if (!x.foaie || !F) return;
    var v = e.timeStamp - x.ut > 90 ? 0 : -x.v * F.p; lasa(e.type === "pointerup" && (v > .35 || (x.u > .36 && v > -.35)), true);
  }
  addEventListener("pointerup", sus); addEventListener("pointercancel", sus);
  return { mergi: mergi, termina: termina, asaza: function () { if (!F) muta(o.acum()); }, tras: function () { return tras; }, inMiscare: function () { return !!F; } };
}
