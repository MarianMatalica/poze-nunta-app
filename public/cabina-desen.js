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
  // tip: imagine (desen 2D), 3d (imagine din scena 3D), clip (video din scena 3D)
  const SABLOANE = {
    fasie: { nume: "Fâșie de cabină", poze: 3, tip: "imagine", grup: "Clasice" },
    polaroid: { nume: "Polaroid lipit", poze: 1, tip: "imagine", grup: "Clasice" },
    doi: { nume: "Doi polaroizi", poze: 1, tip: "imagine", grup: "Clasice" },
    grila: { nume: "Patru poze", poze: 3, tip: "imagine", grup: "Clasice" },
    film: { nume: "Film 35 mm", poze: 3, tip: "imagine", grup: "Moderne" },
    revista: { nume: "Copertă de revistă", poze: 1, tip: "imagine", grup: "Moderne" },
    bilet: { nume: "Bilet de îmbarcare", poze: 1, tip: "imagine", grup: "Moderne", masa: true },
    colaj: { nume: "Colaj cu hârtie ruptă", poze: 1, tip: "imagine", grup: "Moderne" },
    spatiu: { nume: "Poze în spațiu", poze: 3, tip: "3d", grup: "3D" },
    clip: { nume: "Clip animat", poze: 3, tip: "clip", grup: "3D" },
  };

  // numar pseudo-aleator, acelasi la fiecare desen (ca marginile rupte sa nu se schimbe)
  function aleator(samanta) {
    let x = samanta || 1;
    return () => { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; };
  }

  // contur rupt in jurul unui dreptunghi
  function rupt(ctx, x, y, w, h, samanta, adanc = 14) {
    const r = aleator(samanta);
    const pas = 18;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = pas; i < w; i += pas) ctx.lineTo(x + i, y + (r() - 0.3) * adanc);
    ctx.lineTo(x + w, y);
    for (let i = pas; i < h; i += pas) ctx.lineTo(x + w + (r() - 0.3) * adanc, y + i);
    ctx.lineTo(x + w, y + h);
    for (let i = w - pas; i > 0; i -= pas) ctx.lineTo(x + i, y + h + (r() - 0.3) * adanc);
    ctx.lineTo(x, y + h);
    for (let i = h - pas; i > 0; i -= pas) ctx.lineTo(x + (r() - 0.3) * adanc, y + i);
    ctx.closePath();
  }

  // initialele mirilor, pentru „zborul” de pe bilet
  const initiale = (info) => (info.miri || "").split("&").map((x) => x.trim().charAt(0)).join("").toUpperCase();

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

  Object.assign(SABLON_DESEN, {
    film(ctx, st, miri, poze, info) {
      // banda de negativ, aproape verticala, cu gauri pe margini
      const fond = "#141414";
      ctx.fillStyle = fond;
      ctx.fillRect(0, 0, W, H);
      const portocaliu = "#e8a33c";
      const fw = 440, fh = 330, g = 34, banda = 600;
      const cadre = [miri, poze[0], poze[1], poze[2]];
      const lung = 2600;
      rotit(ctx, W / 2, 800, -7, () => {
        ctx.save();
        umbra(ctx, 1.4);
        ctx.fillStyle = "#2a1f16";
        ctx.fillRect(-banda / 2, -lung / 2, banda, lung);
        faraUmbra(ctx);
        ctx.fillStyle = fond;
        for (let y = -lung / 2 + 14; y < lung / 2; y += 46) {
          ctx.beginPath(); ctx.roundRect(-banda / 2 + 18, y, 34, 26, 5); ctx.fill();
          ctx.beginPath(); ctx.roundRect(banda / 2 - 52, y, 34, 26, 5); ctx.fill();
        }
        const y0 = -(cadre.length * (fh + g) - g) / 2;
        ctx.textAlign = "left";
        cadre.forEach((img, i) => {
          const y = y0 + i * (fh + g);
          loc(ctx, img, -fw / 2, y, fw, fh, { ...st, gol: "#3a3029", slab: "#b59a7a" });
          ctx.save();
          ctx.translate(banda / 2 - 62, y + fh);
          ctx.rotate(-Math.PI / 2);
          ctx.fillStyle = portocaliu;
          ctx.font = font(SANS, 20);
          ctx.fillText(`${i + 1}A  ▸`, 0, 0);
          ctx.restore();
        });
        ctx.save();
        ctx.translate(-banda / 2 + 70, y0 - 10);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = portocaliu;
        ctx.font = font(SANS, 20);
        ctx.fillText(`${info.miri.toUpperCase()}  ·  ${info.data.toUpperCase()}`, 0, 0);
        ctx.restore();
        ctx.restore();
      });
      ctx.fillStyle = "rgba(20,20,20,0.85)";
      ctx.fillRect(0, 1560, W, 360);
      textCentrat(ctx, info.miri, W / 2, 1690, st.titlu, 92, 940, "#f5efe6");
      textCentrat(ctx, info.al ? `${info.al} · ${info.data}` : `${info.data} · ${info.site}`, W / 2, 1760, SANS, 28, 940, "#b9ad9c");
    },

    revista(ctx, st, miri, poze, info) {
      ctx.fillStyle = st.fond;
      ctx.fillRect(0, 0, W, H);
      if (poze[0]) acopera(ctx, poze[0], 0, 0, W, H, 0.4); else loc(ctx, null, 0, 0, W, H, st);
      // umbre sus si jos, ca scrisul sa se citeasca peste orice poza
      let gr = ctx.createLinearGradient(0, 0, 0, 760);
      gr.addColorStop(0, "rgba(0,0,0,0.55)"); gr.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gr; ctx.fillRect(0, 0, W, 760);
      gr = ctx.createLinearGradient(0, H - 900, 0, H);
      gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,0.65)");
      ctx.fillStyle = gr; ctx.fillRect(0, H - 900, W, 900);
      // titlul revistei: numele mirilor, cat de mare incape
      ctx.textAlign = "left";
      let m = 190;
      ctx.font = font(st.titlu, m);
      while (ctx.measureText(info.miri).width > W - 120 && m > 60) { m -= 4; ctx.font = font(st.titlu, m); }
      ctx.fillStyle = "#ffffff";
      ctx.fillText(info.miri, 60, 260 + m * 0.8);
      ctx.font = font(SANS, 30);
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.fillText(`EDIȚIE SPECIALĂ  ·  ${info.data.toUpperCase()}`, 64, 300 + m * 0.8 + 20);
      // mirii, in colt, ca o poza lipita pe coperta
      rotit(ctx, 800, 1290, 4, () => {
        ctx.save();
        umbra(ctx);
        ctx.fillStyle = "#fff";
        ctx.fillRect(-170, -215, 340, 430);
        faraUmbra(ctx);
        loc(ctx, miri, -156, -201, 312, 402, st);
        ctx.restore();
      });
      ctx.textAlign = "left";
      ctx.fillStyle = "#fff";
      ctx.font = font(SANS, 26);
      ctx.fillText("ÎN ACEST NUMĂR", 64, 1250);
      ctx.font = font(st.titlu, 62);
      const rand = info.al ? `Invitatul serii: ${info.al}` : info.amFost || "Am fost și noi";
      const cuvinte = rand.split(" ");
      let linie = "", y = 1330;
      for (const c of cuvinte) {
        const t = linie ? `${linie} ${c}` : c;
        if (ctx.measureText(t).width > 560 && linie) { ctx.fillText(linie, 64, y); linie = c; y += 70; } else linie = t;
      }
      ctx.fillText(linie, 64, y);
      ctx.font = font(SANS, 24);
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fillText(info.site, 64, y + 56);
    },

    bilet(ctx, st, miri, poze, info) {
      ctx.fillStyle = st.fond;
      ctx.fillRect(0, 0, W, H);
      const w = 880, h = 1300, x = (W - w) / 2, y = 290, r = 36;
      const taietura = y + 780;
      ctx.save();
      umbra(ctx, 1.2);
      ctx.fillStyle = st.hartie;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
      faraUmbra(ctx);
      // crestaturile de la linia de rupere
      ctx.globalCompositeOperation = "destination-out";
      ctx.beginPath(); ctx.arc(x, taietura, 34, 0, Math.PI * 2); ctx.arc(x + w, taietura, 34, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = st.fond;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      // poza invitatului
      ctx.save();
      ctx.beginPath(); ctx.roundRect(x + 36, y + 36, w - 72, 600, 20); ctx.clip();
      loc(ctx, poze[0], x + 36, y + 36, w - 72, 600, st);
      ctx.restore();
      // mirii, intr-un cerc peste colt
      ctx.save();
      ctx.beginPath(); ctx.arc(x + w - 120, y + 620, 96, 0, Math.PI * 2);
      ctx.fillStyle = st.hartie; ctx.fill();
      ctx.beginPath(); ctx.arc(x + w - 120, y + 620, 84, 0, Math.PI * 2); ctx.clip();
      loc(ctx, miri, x + w - 204, y + 536, 168, 168, st);
      ctx.restore();
      ctx.textAlign = "left";
      ctx.fillStyle = st.slab; ctx.font = font(SANS, 22);
      ctx.fillText("ÎMBARCARE PENTRU NUNTA", x + 50, y + 690);
      ctx.fillStyle = st.accent;
      let m = 64; ctx.font = font(st.titlu, m);
      while (ctx.measureText(info.miri).width > w - 330 && m > 30) { m -= 2; ctx.font = font(st.titlu, m); }
      ctx.fillText(info.miri, x + 50, y + 690 + m);
      // linia punctata
      ctx.strokeStyle = st.slab; ctx.lineWidth = 3; ctx.setLineDash([14, 12]);
      ctx.beginPath(); ctx.moveTo(x + 50, taietura); ctx.lineTo(x + w - 50, taietura); ctx.stroke();
      ctx.setLineDash([]);
      const camp = (eticheta, valoare, cx, cy, maxW) => {
        ctx.fillStyle = st.slab; ctx.font = font(SANS, 21); ctx.fillText(eticheta, cx, cy);
        ctx.fillStyle = st.text; let mm = 40; ctx.font = font(SANS.replace("400", "600"), mm);
        while (ctx.measureText(valoare).width > maxW && mm > 20) { mm -= 2; ctx.font = font(SANS.replace("400", "600"), mm); }
        ctx.fillText(valoare, cx, cy + 48);
      };
      const cy = taietura + 80;
      camp("PASAGER", info.al || "Invitat", x + 50, cy, 460);
      camp("MASA", info.masa || "—", x + 560, cy, 130);
      camp("ZBOR", `${initiale(info)} ${(info.dataScurta || "").replace(/\./g, "")}`.trim(), x + 720, cy, 130);
      camp("DATA", info.data, x + 50, cy + 130, 460);
      camp("POARTA", "Ringul de dans", x + 560, cy + 130, 290);
      // cod de bare
      const rr = aleator(7);
      let bx = x + 50;
      ctx.fillStyle = st.text;
      while (bx < x + w - 50) { const bw = 2 + Math.floor(rr() * 7); ctx.fillRect(bx, y + h - 120, bw, 70); bx += bw + 3 + Math.floor(rr() * 6); }
      ctx.fillStyle = st.slab; ctx.font = font(SANS, 18); ctx.textAlign = "right";
      ctx.fillText(info.site, x + w - 50, y + h - 30);
    },

    colaj(ctx, st, miri, poze, info) {
      ctx.fillStyle = st.fond;
      ctx.fillRect(0, 0, W, H);
      // fir de hartie
      const rr = aleator(3);
      ctx.fillStyle = "rgba(0,0,0,0.025)";
      for (let i = 0; i < 1400; i++) ctx.fillRect(rr() * W, rr() * H, 2, 2);
      const bucata = (img, cx, cy, w, h, grade, samanta) => rotit(ctx, cx, cy, grade, () => {
        ctx.save();
        umbra(ctx, 0.8);
        ctx.fillStyle = "#fbfaf6";
        rupt(ctx, -w / 2 - 22, -h / 2 - 22, w + 44, h + 44, samanta, 16);
        ctx.fill();
        faraUmbra(ctx);
        rupt(ctx, -w / 2, -h / 2, w, h, samanta + 11, 10);
        ctx.clip();
        loc(ctx, img, -w / 2 - 10, -h / 2 - 10, w + 20, h + 20, st);
        ctx.restore();
      });
      bucata(miri, 400, 640, 560, 660, -5, 21);
      bucata(poze[0], 650, 1160, 600, 700, 4, 42);
      banda(ctx, 300, 300, 230, 62, -18);
      banda(ctx, 830, 820, 230, 62, 24);
      banda(ctx, 470, 1500, 200, 56, -8);
      ctx.save();
      ctx.translate(250, 1060); ctx.rotate((-7 * Math.PI) / 180);
      const scris = info.al ? `${info.al} a fost aici` : info.amFost || "Am fost și noi";
      textCentrat(ctx, scris, 0, 0, SCRIS, 72, 420, st.accent);
      ctx.restore();
      textCentrat(ctx, info.miri, W / 2, 1640, st.titlu, 50, 900, st.peFond);
      textCentrat(ctx, `${info.data} · ${info.site}`, W / 2, 1690, SANS, 24, 900, st.slab);
    },
  });

  // Miniaturile modelelor 3D, la alegere (scena adevarata se incarca doar dupa ce e ales modelul)
  function schita3d(ctx, st, miri, poze, info, cuPlay) {
    const gr = ctx.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, st.fond); gr.addColorStop(1, st.gol);
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    const cadre = [[miri, 330, 560, 0.18, -4], [poze[0], 740, 690, -0.2, 4], [poze[1], 340, 1060, 0.16, 3], [poze[2], 730, 1140, -0.14, -3]];
    cadre.forEach(([img, cx, cy, sk, gr2]) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((gr2 * Math.PI) / 180);
      ctx.transform(1, sk * 0.5, 0, 1, 0, 0);
      umbra(ctx, 1.3);
      ctx.fillStyle = st.hartie;
      ctx.fillRect(-200, -260, 400, 520);
      faraUmbra(ctx);
      loc(ctx, img, -186, -246, 372, 492, st);
      ctx.restore();
    });
    textCentrat(ctx, info.miri, W / 2, 1480, st.titlu, 84, 940, st.peFond !== st.text ? st.peFond : st.accent);
    if (cuPlay) {
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath(); ctx.arc(W / 2, 880, 120, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.moveTo(W / 2 - 38, 820); ctx.lineTo(W / 2 - 38, 940); ctx.lineTo(W / 2 + 62, 880); ctx.closePath(); ctx.fill();
    }
  }
  SABLON_DESEN.spatiu = (ctx, st, miri, poze, info) => schita3d(ctx, st, miri, poze, info, false);
  SABLON_DESEN.clip = (ctx, st, miri, poze, info) => schita3d(ctx, st, miri, poze, info, true);

  // scara: 1 = imaginea mare (1080 x 1920); 0.25 pentru miniaturile de alegere
  function deseneaza(canvas, sablon, stil, miri, poze, info, scara = 1) {
    canvas.width = Math.round(W * scara);
    canvas.height = Math.round(H * scara);
    const ctx = canvas.getContext("2d");
    ctx.save();
    ctx.scale(scara, scara);
    const desen = SABLON_DESEN[sablon];
    if (desen) desen(ctx, (stil && typeof stil === "object" ? stil : STILURI[stil]) || STILURI.verde, miri, poze || [], info);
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

  window.CabinaDesen = { W, H, SABLOANE, STILURI, deseneaza, incarcaFonturi, acopera, loc, textCentrat, font, SANS, SCRIS };
})();
