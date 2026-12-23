// Buğulu cam: haritanın önünde durur, parmakla ya da fareyle silinir, zamanla yeniden buğulanır.
// Yalnızca süs; tıklamalar alttaki haritaya geçer, veri buradan okunmaz.
/* global d3 */

const OMUR = 13000, SOLMA = 0.5, IZ = 4; // IZ: izler dörtte bir boyda çizilip yumuşatılır, sonra büyütülür
// silinen yer 13 sn sonra kapanır; ömrünün ikinci yarısında daralır

/** ust: üstünde yazı duran, silinmeyen kutu. baslik: harfleri cama yazılan h1. */
export function buguKur(tuval, { harita, sahne, ust, baslik, alt, azHareket, zemin }) {
  const ctx = tuval.getContext("2d"), yeni = () => document.createElement("canvas");
  const maske = yeni(), mc = maske.getContext("2d"), doku = yeni(), kucuk = yeni(), minik = yeni(), iz = yeni(), ic = iz.getContext("2d"), yumusak = yeni(), yc = yumusak.getContext("2d");
  let G = 0, Y = 0, o = 1, izler = [], damlalar = [], son = null, acik = false, yazimBas = 0, dokundu = false, sonraki = 0, kirli = true, kare = 0, yazi = null;

  // Camın kendisi: soluk renk, ince kum ve su damlacıkları. Boyut değişince bir kez çizilir.
  function dokuYap() {
    doku.width = tuval.width; doku.height = tuval.height;
    const d = doku.getContext("2d"), r = d3.randomLcg(0.42);
    d.scale(o, o);
    const g = d.createLinearGradient(0, 0, 0, Y);
    g.addColorStop(0, "rgba(209,222,230,.9)"); g.addColorStop(0.3, "rgba(206,221,231,.8)"); g.addColorStop(0.45, "rgba(203,220,231,.6)"); g.addColorStop(0.75, "rgba(198,215,227,.66)"); g.addColorStop(1, "rgba(196,213,224,.84)");
    d.fillStyle = g; d.fillRect(0, 0, G, Y);
    const n = Math.min(5200, (G * Y) / 210);
    for (let i = 0; i < n; i++) {
      d.fillStyle = r() < 0.6 ? "rgba(255,255,255,.2)" : "rgba(70,100,118,.14)";
      d.beginPath(); d.arc(r() * G, r() * Y, 0.4 + r() * 1.1, 0, 7); d.fill();
    }
    for (let i = 0; i < n / 34; i++) { // damlacık: ortası saydam, altı parlak
      const x = r() * G, y = Y * (0.3 + 0.7 * r()), b = 1.4 + r() * r() * 4.5;
      d.globalCompositeOperation = "destination-out"; d.fillStyle = "rgba(0,0,0,.2)"; d.beginPath(); d.arc(x, y, b, 0, 7); d.fill();
      d.globalCompositeOperation = "source-over"; d.strokeStyle = "rgba(255,255,255,.6)"; d.lineWidth = 0.8; d.beginPath(); d.arc(x, y, b, 0.5, 2.6); d.stroke();
    }
  }

  function olc() {
    const r = tuval.getBoundingClientRect();
    if (!r.width) return;
    G = r.width; Y = r.height; o = Math.min(2, devicePixelRatio || 1, 2400 / G);
    for (const c of [tuval, maske]) { c.width = Math.round(G * o); c.height = Math.round(Y * o); }
    kucuk.width = Math.ceil(G / 9); kucuk.height = Math.ceil(Y / 9); minik.width = Math.ceil(G / 30); minik.height = Math.ceil(Y / 30);
    for (const c of [iz, yumusak]) { c.width = Math.ceil(G / IZ); c.height = Math.ceil(Y / IZ); }
    dokuYap(); yaziOlc(); kirli = true;
  }

  // Harfler gerçek h1'in tam üstüne yazılır; h1 ekran okuyucu için yerinde durur.
  function yaziOlc() {
    const a = document.createRange(); a.selectNodeContents(baslik);
    const r = a.getBoundingClientRect(), t = tuval.getBoundingClientRect(), s = getComputedStyle(baslik), al = alt.getBoundingClientRect();
    const boy = parseFloat(s.fontSize), font = (b) => `750 ${b}px Anybody, sans-serif`;
    mc.setTransform(1, 0, 0, 1, 0, 0); mc.font = font(boy);
    const w = mc.measureText(baslik.textContent).width;
    yazi = { metin: baslik.textContent, font: font(boy), x: r.left - t.left, y: r.top - t.top + r.height / 2, w: r.width, kat: r.width / w, boy, altSag: al.right - t.left, sinir: ust.getBoundingClientRect().bottom - t.top + 6 };
  }

  const daral = (yas) => (yas < SOLMA ? 1 : Math.max(0, 1 - d3.easeCubicIn((yas - SOLMA) / (1 - SOLMA))));
  function sil(x, y, r, t, akar = true) {
    if (son && t - son.t < 160) izler.push({ x0: son.x, y0: son.y, x1: x, y1: y, r, t });
    else izler.push({ x0: x, y0: y, x1: x + 0.1, y1: y, r, t });
    son = { x, y, t };
    if (izler.length > 420) izler.splice(0, izler.length - 420);
    if (akar && !azHareket() && damlalar.length < 26 && Math.random() < 0.1) damla(x + (Math.random() - 0.5) * r, y + r * 0.8, t);
  }
  const damla = (x, y, t) => damlalar.push({ x, y, t, boy: 26 + Math.random() * 90, r: 1.5 + Math.random() * 1.7 });

  function yaziCiz(c, t, tur) {
    if (!yazi) return;
    const p = azHareket() ? 1 : Math.min(1, (t - yazimBas) / 1700);
    c.save();
    c.beginPath(); c.rect(yazi.x - 20, yazi.y - yazi.boy, (yazi.w + 40) * d3.easeSinInOut(p), yazi.boy * 2); c.clip();
    c.translate(yazi.x, yazi.y); c.scale(yazi.kat, 1);
    c.font = yazi.font; c.textBaseline = "middle"; c.lineJoin = "round";
    if (tur === "sil") { c.lineWidth = yazi.boy * 0.045; c.strokeStyle = c.fillStyle = "#000"; c.strokeText(yazi.metin, 0, 0); c.fillText(yazi.metin, 0, 0); }
    else {
      c.lineWidth = yazi.boy * 0.045; c.strokeStyle = c.fillStyle = "rgb(8,24,36)"; c.globalAlpha = 0.8;
      c.fillText(yazi.metin, 0, 0);
    }
    c.restore();
  }

  function maskeCiz(t) {
    mc.setTransform(1, 0, 0, 1, 0, 0); mc.globalCompositeOperation = "source-over"; mc.globalAlpha = 1;
    mc.clearRect(0, 0, maske.width, maske.height);
    mc.setTransform(o, 0, 0, o, 0, 0); mc.lineCap = "round"; mc.strokeStyle = mc.fillStyle = "#000";
    izler = izler.filter((i) => t - i.t < OMUR);
    ic.setTransform(1, 0, 0, 1, 0, 0); ic.clearRect(0, 0, iz.width, iz.height);
    ic.setTransform(1 / IZ, 0, 0, 1 / IZ, 0, 0); ic.lineCap = "round"; ic.strokeStyle = "#000";
    for (const i of izler) {
      const g = i.r * 2 * daral((t - i.t) / OMUR);
      if (g < 1) continue;
      ic.lineWidth = g; ic.beginPath(); ic.moveTo(i.x0, i.y0); ic.lineTo(i.x1, i.y1); ic.stroke();
    }
    mc.imageSmoothingQuality = "high"; 
    yc.globalCompositeOperation = "source-over"; yc.clearRect(0, 0, iz.width, iz.height);
    yc.globalCompositeOperation = "lighter"; yc.globalAlpha = 0.09;
    for (let n = 0; n < 12; n++) { const b = n % 2 ? 2.4 : 1.2, q = (n * Math.PI) / 6; yc.drawImage(iz, b * Math.cos(q), b * Math.sin(q)); }
    mc.drawImage(yumusak, 0, 0, iz.width * IZ, iz.height * IZ);
    // Başlık ve arama kutusunun arkası hep buğulu kalır ki yazılar okunsun
    mc.globalCompositeOperation = "destination-out";
    const g = mc.createLinearGradient(0, yazi.sinir, 0, yazi.sinir + 46); g.addColorStop(0, "#000"); g.addColorStop(1, "rgba(0,0,0,0)");
    mc.fillStyle = g; mc.fillRect(0, 0, G, yazi.sinir + 46);
    mc.globalCompositeOperation = "source-over"; mc.strokeStyle = mc.fillStyle = "#000";
    damlalar = damlalar.filter((d) => t - d.t < OMUR);
    for (const d of damlalar) {
      const yas = t - d.t, b = d.boy * d3.easeQuadOut(Math.min(1, yas / (d.boy * 55))), k = daral(yas / OMUR);
      mc.lineWidth = d.r * 1.5 * k; mc.beginPath(); mc.moveTo(d.x, d.y); mc.lineTo(d.x, d.y + b); mc.stroke();
      mc.beginPath(); mc.arc(d.x, d.y + b, d.r * 1.7 * k, 0, 7); mc.fill();
    }
    yaziCiz(mc, t, "sil");
  }

  function ciz(t) {
    const kc = kucuk.getContext("2d"), nc = minik.getContext("2d");
    kc.fillStyle = nc.fillStyle = zemin(); kc.fillRect(0, 0, kucuk.width, kucuk.height); nc.fillRect(0, 0, minik.width, minik.height);
    kc.drawImage(harita, 0, 0, kucuk.width, kucuk.height);
    nc.drawImage(kucuk, 0, 0, minik.width, minik.height);
    kc.globalAlpha = 0.85; kc.drawImage(minik, 0, 0, kucuk.width, kucuk.height); kc.globalAlpha = 1;
    maskeCiz(t);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = "source-over";
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(kucuk, 0, 0, tuval.width, tuval.height);
    ctx.drawImage(doku, 0, 0);
    ctx.globalCompositeOperation = "destination-out"; ctx.drawImage(maske, 0, 0);
    ctx.globalCompositeOperation = "source-over"; ctx.setTransform(o, 0, 0, o, 0, 0);
    yaziCiz(ctx, t, "koyu");
  }

  // Kimse dokunmadıysa cam kendiliğinden bir kez silinir: ne yapılacağını gösterir.
  let el = null;
  const elYolu = (p) => [G * (0.14 + 0.72 * p), G < 760 ? Y * (0.49 + 0.03 * Math.sin(p * 11)) : Y * (0.47 + 0.085 * Math.sin(p * 11))];
  function gosteri(t) {
    if (dokundu || azHareket()) { el = null; return; }
    if (!el && t > sonraki) { el = t; son = null; }
    if (!el) return;
    const p = Math.min(1, (t - el) / 2100), [x, y] = elYolu(d3.easeSinInOut(p));
    sil(x, y, yaricap(), t);
    if (p === 1) { el = null; son = null; sonraki = t + OMUR * 0.85; }
  }
  const yaricap = () => (G < 760 ? 34 : 50);

  function dongu(t) {
    kare = 0;
    if (!acik) return;
    if (scrollY < innerHeight) {
      const yazarken = t - yazimBas < 1800;
      gosteri(t);
      if (!azHareket() && yazi && !yazarken && damlalar.length < 5 && Math.random() < 0.012) { // harflerden süzülen damla; alt yazının üstüne akmaz
        const x0 = yazi.altSag + 14, x1 = yazi.x + yazi.w - 8;
        if (x1 > x0) damla(x0 + Math.random() * (x1 - x0), yazi.y + yazi.boy * 0.32, t);
      }
      if (kirli || yazarken || izler.length || damlalar.length) { kirli = false; ciz(t); }
    }
    kare = requestAnimationFrame(dongu);
  }

  sahne.addEventListener("pointermove", (e) => {
    if (!acik || e.target !== harita) { son = null; return; }
    if (el) { el = null; son = null; }
    dokundu = true;
    const r = tuval.getBoundingClientRect();
    sil(e.clientX - r.left, e.clientY - r.top, yaricap(), performance.now());
  });
  sahne.addEventListener("pointerdown", () => { son = null; });
  new ResizeObserver(() => { if (Math.abs(tuval.clientWidth - G) > 0.5 || Math.abs(tuval.clientHeight - Y) > 1) olc(); }).observe(tuval);

  return {
    yenile() { kirli = true; },
    ac(d) {
      if (d === acik) return;
      acik = d;
      sahne.classList.toggle("bugulu", d);
      if (!d) return;
      olc(); izler = []; damlalar = []; son = el = null; dokundu = false;
      yazimBas = performance.now(); sonraki = yazimBas + 1500;
      if (azHareket()) for (let p = 0; p <= 1; p += 0.02) { const [x, y] = elYolu(p); sil(x, y, yaricap(), yazimBas + 1e9); } // sabit, kapanmayan iz
      if (!kare) kare = requestAnimationFrame(dongu);
    },
  };
}
