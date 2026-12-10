// Cabina foto: deseneaza imaginea de story (1080 x 1920) din poza mirilor si pozele invitatului.
// Totul se face pe telefon, serverul doar primeste imaginea gata.
(() => {
  const W = 1080;
  const H = 1920;

  const STILURI = {
    verde: { fond: "#eef1ec", hartie: "#f7f9f5", text: "#1c2624", slab: "#4b5753", accent: "#6e1f24", peFond: "#1c2624", titlu: '400 {m}px "Gloock"', gol: "#dfe5db" },
    alb: { fond: "#f2f2ef", hartie: "#ffffff", text: "#1c1c1c", slab: "#6b6b6b", accent: "#1c1c1c", peFond: "#1c1c1c", titlu: 'italic 500 {m}px "Cormorant Garamond"', gol: "#e6e6e3" },
    crem: { fond: "#f3ece0", hartie: "#fbf7f0", text: "#3b3024", slab: "#7a6a55", accent: "#a8823c", peFond: "#3b3024", titlu: 'italic 500 {m}px "Cormorant Garamond"', gol: "#e7dccb" },
    negru: { fond: "#161616", hartie: "#f5f2ec", text: "#1c1c1c", slab: "#6f6a62", accent: "#a8823c", peFond: "#f5f2ec", titlu: '400 {m}px "Gloock"', gol: "#d9d4cb" },
  };
  const SCRIS = '500 {m}px "Caveat"';
  const SANS = '400 {m}px "Hanken Grotesk"';
  const font = (f, m) => f.replace("{m}", m);

  // Sabloanele: cate poze cere fiecare de la invitat
  const SABLOANE = {
    fasie: { nume: "Fâșie de cabină", poze: 3 },
    polaroid: { nume: "Polaroid lipit", poze: 1 },
    doi: { nume: "Doi polaroizi", poze: 1 },
    grila: { nume: "Patru poze", poze: 3 },
  };

  // Poza taiata ca sa umple dreptunghiul; fy = unde cade centrul pe verticala (fetele sunt de obicei sus)
  function acopera(ctx, img, x, y, w, h, fy = 0.4) {
    const iw = img.width;
    const ih = img.height;
    const s = Math.max(w / iw, h / ih);
    const sw = w / s;
    const sh = h / s;
    const sx = (iw - sw) / 2;
    const sy = Math.min(Math.max(0, ih * fy - sh / 2), ih - sh);
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  function loc(ctx, img, x, y, w, h, st) {
    if (img) return acopera(ctx, img, x, y, w, h);
    ctx.fillStyle = st.gol;
    ctx.fillRect(x, y, w, h);
    // un aparat foto simplu, ca sa se vada unde vine poza
    ctx.save();
    ctx.strokeStyle = st.slab;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = Math.max(3, w / 90);
    const r = Math.min(w, h) * 0.13;
    const cx = x + w / 2;
    const cy = y + h / 2;
    ctx.strokeRect(cx - r * 1.6, cy - r * 1.05, r * 3.2, r * 2.1);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function umbra(ctx, mare = 1) {
    ctx.shadowColor = "rgba(0,0,0,0.22)";
    ctx.shadowBlur = 34 * mare;
    ctx.shadowOffsetY = 12 * mare;
  }
  const faraUmbra = (ctx) => {
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  };

  function rotit(ctx, cx, cy, grade, fn) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((grade * Math.PI) / 180);
    fn();
    ctx.restore();
  }

  // Textul se micsoreaza daca numele sunt lungi
  function textCentrat(ctx, text, x, y, f, marime, maxW, culoare) {
    let m = marime;
    ctx.font = font(f, m);
    while (ctx.measureText(text).width > maxW && m > 14) {
      m -= 2;
      ctx.font = font(f, m);
    }
    ctx.fillStyle = culoare;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(text, x, y);
  }

  function banda(ctx, cx, cy, w, h, grade) {
    rotit(ctx, cx, cy, grade, () => {
      ctx.fillStyle = "rgba(240, 232, 214, 0.78)";
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = "rgba(0,0,0,0.04)";
      for (let i = -w / 2; i < w / 2; i += 14) ctx.fillRect(i, -h / 2, 6, h);
    });
  }

  // Un polaroid cu centrul in (0,0): poza patrata-ish sus, loc de scris jos
  function polaroid(ctx, img, w, fh, st, rand1, rand2, info) {
    const p = Math.round(w * 0.058);
    const jos = Math.round(w * 0.24);
    const h = p + fh + jos;
    ctx.save();
    umbra(ctx);
    ctx.fillStyle = st.hartie;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    faraUmbra(ctx);
    loc(ctx, img, -w / 2 + p, -h / 2 + p, w - 2 * p, fh, st);
    const yText = -h / 2 + p + fh + jos * 0.52;
    if (rand1) textCentrat(ctx, rand1, 0, yText, SCRIS, Math.round(w * 0.095), w - 2 * p, st.text);
    if (rand2) textCentrat(ctx, rand2, 0, yText + jos * 0.3, SANS, Math.round(w * 0.034), w - 2 * p, st.slab);
    ctx.restore();
    return h;
  }

  const SABLON_DESEN = {
    fasie(ctx, st, miri, poze, info) {
      ctx.fillStyle = st.fond;
      ctx.fillRect(0, 0, W, H);
      const p = 30, fw = 420, fh = 315, g = 18, jos = 128;
      const w = fw + 2 * p;
      const h = p + 4 * fh + 3 * g + jos;
      rotit(ctx, W / 2, 200 + h / 2, -2.2, () => {
        umbra(ctx);
        ctx.fillStyle = st.hartie;
        ctx.fillRect(-w / 2, -h / 2, w, h);
        faraUmbra(ctx);
        const cadre = [miri, poze[0], poze[1], poze[2]];
        cadre.forEach((img, i) => loc(ctx, img, -w / 2 + p, -h / 2 + p + i * (fh + g), fw, fh, st));
        const y0 = -h / 2 + p + 4 * fh + 3 * g;
        textCentrat(ctx, info.miri, 0, y0 + 64, st.titlu, 44, fw, st.accent);
        textCentrat(ctx, `${info.data} · ${info.site}`, 0, y0 + 104, SANS, 21, fw, st.slab);
      });
    },

    grila(ctx, st, miri, poze, info) {
      ctx.fillStyle = st.fond;
      ctx.fillRect(0, 0, W, H);
      const w = 940, p = 36, g = 20, jos = 150;
      const cw = (w - 2 * p - g) / 2;
      const ch = Math.round(cw * 1.25);
      const h = p + 2 * ch + g + jos;
      rotit(ctx, W / 2, H / 2 - 20, -1.5, () => {
        umbra(ctx);
        ctx.fillStyle = st.hartie;
        ctx.fillRect(-w / 2, -h / 2, w, h);
        faraUmbra(ctx);
        const cadre = [miri, poze[0], poze[1], poze[2]];
        cadre.forEach((img, i) => loc(ctx, img, -w / 2 + p + (i % 2) * (cw + g), -h / 2 + p + Math.floor(i / 2) * (ch + g), cw, ch, st));
        const y0 = -h / 2 + p + 2 * ch + g;
        textCentrat(ctx, info.miri, 0, y0 + 78, st.titlu, 58, w - 2 * p, st.accent);
        textCentrat(ctx, `${info.data} · ${info.site}`, 0, y0 + 122, SANS, 24, w - 2 * p, st.slab);
      });
    },

    polaroid(ctx, st, miri, poze, info) {
      ctx.fillStyle = st.fond;
      ctx.fillRect(0, 0, W, H);
      if (miri) acopera(ctx, miri, 0, 0, W, H, 0.38);
      rotit(ctx, 590, 1150, 4, () => {
        const h = polaroid(ctx, poze[0], 620, 640, st, info.miri, `${info.data} · ${info.site}`, info);
        banda(ctx, 0, -h / 2, 210, 58, -4);
      });
    },

    doi(ctx, st, miri, poze, info) {
      ctx.fillStyle = st.fond;
      ctx.fillRect(0, 0, W, H);
      rotit(ctx, 420, 620, 5, () => {
        const h = polaroid(ctx, miri, 580, 540, st, info.miri, null, info);
        banda(ctx, -150, -h / 2 + 6, 150, 46, -28);
      });
      rotit(ctx, 665, 1270, -5, () => {
        const h = polaroid(ctx, poze[0], 580, 540, st, info.al || info.amFost || "Am fost și noi", `${info.data} · ${info.site}`, info);
        banda(ctx, 150, -h / 2 + 6, 150, 46, 30);
      });
    },
  };

  // scara: 1 = imaginea mare (1080 x 1920); 0.25 pentru miniaturile de alegere
  function deseneaza(canvas, sablon, stil, miri, poze, info, scara = 1) {
    canvas.width = Math.round(W * scara);
    canvas.height = Math.round(H * scara);
    const ctx = canvas.getContext("2d");
    ctx.save();
    ctx.scale(scara, scara);
    SABLON_DESEN[sablon](ctx, STILURI[stil] || STILURI.verde, miri, poze || [], info);
    ctx.restore();
  }

  async function incarcaFonturi() {
    const lista = ['400 40px "Gloock"', 'italic 500 40px "Cormorant Garamond"', '500 40px "Caveat"', '400 20px "Hanken Grotesk"'];
    try {
      await Promise.all(lista.map((f) => document.fonts.load(f, "Ăâîșț&")));
    } catch (e) {
      /* fara fonturi tot merge, cu cele din sistem */
    }
  }

  window.CabinaDesen = { W, H, SABLOANE, STILURI, deseneaza, incarcaFonturi };
})();
