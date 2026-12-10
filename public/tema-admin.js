// Alegerea temei in admin: arata culorile proprii, tine in pas culoarea si codul hex, previzualizeaza
(() => {
  const hex = (v) => { let h = String(v || "").trim().toLowerCase(); if (!h.startsWith("#")) h = "#" + h; if (/^#[0-9a-f]{3}$/.test(h)) h = "#" + [...h.slice(1)].map((c) => c + c).join(""); return /^#[0-9a-f]{6}$/.test(h) ? h : null; };
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  document.querySelectorAll("[data-teme]").forEach((cutie) => {
    const proprie = cutie.querySelector(".tema-proprie");
    const pag = cutie.querySelector(".tp-pagina");
    const avert = cutie.querySelector(".tema-avertisment");
    const culori = () => {
      const r = cutie.querySelector('input[name="tema"]:checked');
      if (!r) return null;
      if (r.value !== "proprie") return { fond: r.dataset.fond, casete: r.dataset.casete, accent: r.dataset.accent, text: r.dataset.text };
      const c = {};
      cutie.querySelectorAll("[data-hex]").forEach((i) => { c[i.dataset.hex] = hex(i.value) || "#888888"; });
      return c;
    };
    const arata = () => {
      const r = cutie.querySelector('input[name="tema"]:checked');
      proprie.hidden = !r || r.value !== "proprie";
      const c = culori();
      if (!c) return;
      pag.style.setProperty("--f", c.fond);
      pag.style.setProperty("--c", c.casete);
      pag.style.setProperty("--a", c.accent);
      pag.style.setProperty("--t", c.text);
      pag.style.setProperty("--pa", contrast(c.accent, "#ffffff") >= contrast(c.accent, "#1c1c1c") ? "#ffffff" : "#1c1c1c");
      const probleme = [];
      if (contrast(c.fond, c.text) < 4.5) probleme.push("textul se citește greu pe fond");
      if (contrast(c.casete, c.text) < 4.5) probleme.push("textul se citește greu în casete");
      if (contrast(c.fond, c.accent) < 3) probleme.push("accentul se vede slab pe fond");
      avert.hidden = !probleme.length || proprie.hidden;
      avert.textContent = probleme.length ? `Atenție: ${probleme.join(", ")}.` : "";
    };
    cutie.querySelectorAll('input[name="tema"]').forEach((r) => r.addEventListener("change", arata));
    cutie.querySelectorAll("[data-pentru]").forEach((p) => {
      const t = cutie.querySelector(`[data-hex="${p.dataset.pentru}"]`);
      p.addEventListener("input", () => { t.value = p.value; arata(); });
      t.addEventListener("input", () => { const h = hex(t.value); if (h) p.value = h; arata(); });
    });
    arata();
  });
})();
