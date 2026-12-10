// Cabina foto in 3D: pozele plutesc in spatiu, cu lumina si umbre.
// Aceeasi scena da imaginea fixa (modelul „Poze in spatiu”) si clipul animat.
// Se incarca doar cand invitatul alege un model 3D.
import * as THREE from "/vendor/three.module.min.js";

const D = window.CabinaDesen;
const CW = 1.1; // marimea unei poze in scena (latime x inaltime)
const CH = 1.42;

// unde ajunge fiecare poza la final: [x, y, z, rotY, rotZ]
const LOCURI = [
  [-0.6, 1.85, -0.3, 0.3, -0.06],
  [0.62, 1.5, 0.25, -0.32, 0.05],
  [-0.56, 0.3, 0.45, 0.28, 0.04],
  [0.6, 0.08, -0.05, -0.25, -0.05],
];

const usor = (x) => 1 - Math.pow(1 - x, 3);
const cuRevenire = (x) => { const c = 1.4; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const intre = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));

function textura(img, st) {
  const c = document.createElement("canvas");
  c.width = 620;
  c.height = Math.round(620 * (CH / CW));
  D.loc(c.getContext("2d"), img, 0, 0, c.width, c.height, st);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// pregateste scena; intoarce o functie care deseneaza cadrul de la momentul t (0..1) in canvasul final
export function pregateste({ miri, poze, stil, info, latime }) {
  const st = (stil && typeof stil === "object" ? stil : D.STILURI[stil]) || D.STILURI.verde;
  const W = latime;
  const H = Math.round((latime * 16) / 9);
  const gl = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas: gl, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scena = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, W / H, 0.1, 100);
  scena.add(new THREE.AmbientLight(0xffffff, 1.6));
  const soare = new THREE.DirectionalLight(0xffffff, 2.2);
  soare.position.set(1.5, 2.5, 8);
  soare.castShadow = true;
  soare.shadow.mapSize.set(1024, 1024);
  soare.shadow.radius = 6;
  Object.assign(soare.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 });
  scena.add(soare);

  // peretele din spate prinde umbrele
  const perete = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.16 }));
  perete.position.z = -1.2;
  perete.receiveShadow = true;
  scena.add(perete);

  const hartie = new THREE.MeshStandardMaterial({ color: new THREE.Color(st.hartie), roughness: 0.85 });
  const carti = [miri, poze[0], poze[1], poze[2]].map((img, i) => {
    const g = new THREE.Group();
    const rama = new THREE.Mesh(new THREE.BoxGeometry(CW + 0.16, CH + 0.16, 0.035), hartie);
    rama.castShadow = true;
    g.add(rama);
    const poza = new THREE.Mesh(new THREE.PlaneGeometry(CW, CH), new THREE.MeshStandardMaterial({ map: textura(img, st), roughness: 0.6 }));
    poza.position.z = 0.019;
    g.add(poza);
    scena.add(g);
    return { g, loc: LOCURI[i] };
  });

  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const ctx = out.getContext("2d");
  const scara = W / D.W;

  // t: 0..1 in clip; pentru imaginea fixa se foloseste t = 1
  function cadru(t) {
    carti.forEach(({ g, loc }, i) => {
      const p = intre(t, 0.06 + i * 0.13, 0.06 + i * 0.13 + 0.24);
      const k = cuRevenire(p);
      const [x, y, z, ry, rz] = loc;
      g.visible = p > 0;
      g.position.set(x, y + (1 - usor(p)) * 6, z + (1 - k) * 1.5);
      g.rotation.set((1 - k) * 1.1, ry + (1 - k) * 0.8, rz + (1 - k) * (i % 2 ? 0.6 : -0.6));
    });
    // camera se misca usor la final
    const o = usor(intre(t, 0.62, 1));
    camera.position.set(Math.sin(o * 0.9 - 0.45) * 1.4, 0.25 + o * 0.25, 9 - o * 0.6);
    camera.lookAt(0, 0.45, 0);
    renderer.render(scena, camera);

    ctx.save();
    const gr = ctx.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, st.fond);
    gr.addColorStop(1, st.gol);
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(gl, 0, 0);
    ctx.scale(scara, scara);
    const a = usor(intre(t, 0.6, 0.85));
    ctx.globalAlpha = a;
    ctx.translate(0, (1 - a) * 30);
    D.textCentrat(ctx, info.miri, D.W / 2, 1470, st.titlu, 84, 940, st.peFond !== st.text ? st.peFond : st.accent);
    D.textCentrat(ctx, info.al ? `${info.al} · ${info.data}` : info.data, D.W / 2, 1530, D.SANS, 30, 940, st.slab);
    D.textCentrat(ctx, info.site, D.W / 2, 1572, D.SANS, 24, 940, st.slab);
    ctx.restore();
    return out;
  }

  function elibereaza() {
    scena.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
    });
    renderer.dispose();
  }

  return { cadru, out, elibereaza };
}

// Imaginea fixa (modelul „Poze in spatiu”)
export async function imagine(opt) {
  const s = pregateste({ ...opt, latime: opt.latime || 1080 });
  const c = s.cadru(1);
  const copie = document.createElement("canvas");
  copie.width = c.width;
  copie.height = c.height;
  copie.getContext("2d").drawImage(c, 0, 0);
  s.elibereaza();
  return copie;
}

// Tipul de video pe care il poate face telefonul (iPhone: mp4; Chrome nou: mp4 sau webm)
export function tipVideo() {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return null;
  const tipuri = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  return tipuri.find((t) => MediaRecorder.isTypeSupported(t)) || null;
}

// Clipul: 5 secunde de animatie, filmate in timp real din canvas
export async function clip(opt, laProgres = () => {}) {
  const tip = tipVideo();
  if (!tip) throw new Error("fara-video");
  const s = pregateste({ ...opt, latime: 720 });
  const DURATA = 5000;
  const PAUZA = 700; // ultimul cadru mai sta putin, ca sa nu se taie brusc
  s.cadru(0);
  const flux = s.out.captureStream(30);
  const rec = new MediaRecorder(flux, { mimeType: tip, videoBitsPerSecond: 6_000_000 });
  const bucati = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) bucati.push(e.data); };
  const gata = new Promise((r) => { rec.onstop = r; });
  rec.start(250);
  const start = performance.now();
  await new Promise((rezolva) => {
    const pas = () => {
      const trecut = performance.now() - start;
      s.cadru(Math.min(1, trecut / DURATA));
      laProgres(Math.min(1, trecut / (DURATA + PAUZA)));
      if (trecut < DURATA + PAUZA) requestAnimationFrame(pas);
      else rezolva();
    };
    requestAnimationFrame(pas);
  });
  rec.stop();
  await gata;
  flux.getTracks().forEach((t) => t.stop());
  // ultimul cadru, ca imagine: pentru nuntile fara filmari si pentru coperta clipului
  const ultim = document.createElement("canvas");
  ultim.width = s.out.width;
  ultim.height = s.out.height;
  ultim.getContext("2d").drawImage(s.out, 0, 0);
  s.elibereaza();
  const mime = tip.split(";")[0];
  return { video: new Blob(bucati, { type: mime }), ext: mime === "video/mp4" ? "mp4" : "webm", ultim };
}
