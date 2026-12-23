// Tam ekran harita. Canvas kullanır: 81 il her karede yeniden çizilir.
/* global d3, topojson */

export const KOR = d3.interpolateRgbBasis(["#4d3a3e", "#86392b", "#c4441f", "#f07a2c", "#ffc466"]);
const YAN = d3.interpolateRgbBasis(["#2b2126", "#4a1f1b", "#741f10", "#983a12", "#b06a24"]);

// Düzlemsel Mercator; halka yönünden etkilenmez.
export const izdusum = (l, f) => { const r = Math.PI / 180; return [l * r * 1000, -Math.log(Math.tan(Math.PI / 4 + (f * r) / 2)) * 1000]; };
const duzlem = d3.geoTransform({ point(l, f) { this.stream.point(...izdusum(l, f)); } });

// Yükselen şeklin yan yüzü: her kenar bir dörtgen, hepsi aynı yönde ki üst üste gelince delik açılmasın.
export function yanYol(halkalar, h) {
  const p = new Path2D();
  for (const halka of halkalar) for (let n = 1; n < halka.length; n++) {
    let a = halka[n - 1], b = halka[n];
    if (a[0] > b[0]) [a, b] = [b, a];
    p.moveTo(a[0], a[1]); p.lineTo(b[0], b[1]); p.lineTo(b[0], b[1] - h); p.lineTo(a[0], a[1] - h); p.closePath();
  }
  return p;
}

export function haritaKur(tuval, illerTopo, { azHareket, tikla, uzerine, metin, cizildi }) {
  const ctx = tuval.getContext("2d");
  const yol = d3.geoPath(duzlem);
  const oge = (o, ad) => ({ ad, yol: new Path2D(yol(o)), sinir: yol.bounds(o), orta: yol.centroid(o) });

  const [ilObj] = Object.values(illerTopo.objects);
  // Kuzeyden güneye: öndeki il arkadakinin üstüne çizilir.
  const iller = topojson.feature(illerTopo, ilObj).features.map((o) => ({
    ...oge(o, o.properties.il),
    halkalar: (o.geometry.type === "Polygon" ? [o.geometry.coordinates] : o.geometry.coordinates).map((p) => p[0].map(([l, f]) => izdusum(l, f))),
    kaba: [],
  })).sort((a, b) => a.orta[1] - b.orta[1]);
  const kara = new Path2D(yol(topojson.merge(illerTopo, ilObj.geometries)));
  const ilCizgi = new Path2D(yol(topojson.mesh(illerTopo, ilObj, (a, b) => a !== b)));
  const ulke = [d3.min(iller, (i) => i.sinir[0][0]), d3.min(iller, (i) => i.sinir[0][1]), d3.max(iller, (i) => i.sinir[1][0]), d3.max(iller, (i) => i.sinir[1][1])];

  const acilan = new Map(); // il adı -> ilçeleri
  function ilceleriKur(ad, topo) {
    if (acilan.has(ad)) return acilan.get(ad);
    const [obj] = Object.values(topo.objects), govde = topojson.merge(topo, obj.geometries);
    const k = {
      ad, ilceler: topojson.feature(topo, obj).features.map((o) => oge(o, o.properties.ilce)),
      cizgi: new Path2D(yol(topojson.mesh(topo, obj, (a, b) => a !== b))), yol: new Path2D(yol(govde)), sinir: yol.bounds(govde),
    };
    acilan.set(ad, k);
    return k;
  }

  let G = 0, Y = 0, dpr = 1, gor = null, yakin = 0, isi = new Map(), uzerinde = null, secili = null, mod = "ulke", aktif = null, anim = null, bekleyen = false;

  // Sınır kutusunu, metinlerin dışında kalan boş alana oturtur -> [merkezX, merkezY, genişlik]
  function sigdir([x0, y0, x1, y1]) {
    const dar = G < 760;
    const bos = mod === "ulke"
      ? (dar ? { u: Y * 0.26, a: Y * 0.27, s: 10, g: 10 } : { u: G < 1000 ? Y * 0.36 : Y * 0.295, a: Y * 0.19, s: G * 0.05, g: G * 0.05 })
      : (dar ? { u: Y * 0.36, a: Y * 0.12, s: 14, g: 14 } : { u: Y * 0.1, a: Y * 0.1, s: G * 0.42, g: G * 0.05 });
    const k = Math.min((G - bos.s - bos.g) / (x1 - x0), (Y - bos.u - bos.a) / (y1 - y0));
    const ox = bos.s + (G - bos.s - bos.g) / 2, oy = bos.u + (Y - bos.u - bos.a) / 2;
    return [(x0 + x1) / 2 - (ox - G / 2) / k, (y0 + y1) / 2 - (oy - Y / 2) / k, G / k];
  }
  function hedef() {
    if (mod === "ulke") return sigdir(ulke);
    const s = secili && aktif.ilceler.find((i) => i.ad === secili);
    if (!s) return sigdir(aktif.sinir.flat());
    const [[x0, y0], [x1, y1]] = s.sinir, tam = aktif.sinir[1][0] - aktif.sinir[0][0];
    const p = Math.max((Math.max(x1 - x0, y1 - y0)) * 0.6, tam * 0.09);
    return sigdir([x0 - p, y0 - p, x1 + p, y1 + p]);
  }

  // Yan yüzler için ekranda 1,5 pikselden küçük kenarlar atılır.
  function kabalastir() {
    const k = G / sigdirUlke()[2], esik = 1.5 / k;
    for (const i of iller) {
      i.kaba = i.halkalar.map((h) => {
        const c = [h[0]];
        for (const p of h) if (Math.hypot(p[0] - c.at(-1)[0], p[1] - c.at(-1)[1]) > esik) c.push(p);
        c.push(h[0]);
        return c;
      }).filter((h) => h.length > 3);
    }
  }
  const sigdirUlke = () => { const m = mod; mod = "ulke"; const s = sigdir(ulke); mod = m; return s; };

  const boy = (v) => (v === null ? 0 : v * Math.min(G, 1500) * 0.042 + 1);

  function ciz() {
    bekleyen = false;
    if (!gor) return;
    const k = G / gor[2];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, tuval.width, tuval.height);
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (G / 2 - gor[0] * k), dpr * (Y / 2 - gor[1] * k));
    ctx.lineJoin = "round";
    ctx.fillStyle = d3.interpolateRgb("rgba(120,150,168,.2)", "rgba(18,35,46,.13)")(yakin);
    ctx.fill(kara);
    ctx.strokeStyle = `rgba(255,255,255,${0.12 + yakin * 0.23})`;
    ctx.lineWidth = 0.9 / k;
    ctx.stroke(ilCizgi);

    if (yakin < 1) {
      for (const i of iller) {
        const v = isi.get(i.ad) ?? null, h = (boy(v) * (1 - yakin)) / k, bu = i.ad === aktif?.ad;
        ctx.globalAlpha = bu ? 1 : 1 - yakin;
        if (h > 0.5 / k) { ctx.fillStyle = YAN(v); ctx.fill(yanYol(i.kaba, h)); }
        ctx.save(); ctx.translate(0, -h);
        if (v !== null || bu) { ctx.fillStyle = d3.interpolateRgb(v === null ? "#5d6e78" : KOR(v), "#f7f3ec")(bu ? yakin : 0); ctx.fill(i.yol); }
        const on = i.ad === uzerinde && mod === "ulke";
        ctx.strokeStyle = on ? "#fff" : "rgba(255,206,160,.3)"; ctx.lineWidth = (on ? 2.5 : 0.8) / k;
        ctx.stroke(i.yol);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    if (yakin > 0.02 && aktif) {
      ctx.globalAlpha = yakin;
      ctx.fillStyle = "#f7f3ec"; ctx.fill(aktif.yol);
      for (const i of aktif.ilceler) {
        if (i.ad === secili) { ctx.fillStyle = "#12232e"; ctx.fill(i.yol); }
        else if (i.ad === uzerinde) { ctx.fillStyle = "#efb27c"; ctx.fill(i.yol); }
      }
      ctx.strokeStyle = "rgba(18,35,46,.32)"; ctx.lineWidth = 0.9 / k; ctx.stroke(aktif.cizgi);
      ctx.strokeStyle = "#c8401c"; ctx.lineWidth = 2.5 / k; ctx.stroke(aktif.yol);
      etiketler(k);
      ctx.globalAlpha = 1;
    }
    cizildi?.();
  }

  const cx0 = (q) => (q[0] + q[2]) / 2;
  function etiketler(k) {
    const x = (p) => (p - gor[0]) * k + G / 2, y = (p) => (p - gor[1]) * k + Y / 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    // Başlık ve arama kutusunun altına etiket yazma
    const t = tuval.getBoundingClientRect(), m = metin.getBoundingClientRect();
    const kutular = [[m.left - t.left - 8, m.top - t.top - 8, m.right - t.left + 8, m.bottom - t.top + 8]];
    const s = secili && aktif.ilceler.find((i) => i.ad === secili);
    const seciliyeBiner = (q) => s && [q[0], cx0(q), q[2]].some((px) => {
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      const ic = ctx.isPointInPath(s.yol, (px - G / 2) / k + gor[0], ((q[1] + q[3]) / 2 - Y / 2) / k + gor[1]);
      ctx.restore(); return ic;
    });
    const sirali = [...aktif.ilceler].sort((a, b) => (b.ad === secili) - (a.ad === secili) || (b.ad === uzerinde) - (a.ad === uzerinde));
    for (const i of sirali) {
      const onde = i.ad === secili || i.ad === uzerinde;
      ctx.font = `${onde ? 700 : 550} ${onde ? 15 : 13}px Hanken Grotesk, sans-serif`;
      const w = ctx.measureText(i.ad).width, cx = x(i.orta[0]), cy = y(i.orta[1]);
      const kutu = [cx - w / 2 - 3, cy - 9, cx + w / 2 + 3, cy + 9];
      const sigar = w < (i.sinir[1][0] - i.sinir[0][0]) * k * 1.05;
      if (!onde && (!sigar || seciliyeBiner(kutu) || kutular.some((q) => kutu[0] < q[2] && kutu[2] > q[0] && kutu[1] < q[3] && kutu[3] > q[1]))) continue;
      kutular.push(kutu);
      if (onde) {
        ctx.lineWidth = 5; ctx.strokeStyle = i.ad === secili ? "#12232e" : "#efb27c"; ctx.strokeText(i.ad, cx, cy);
      }
      ctx.fillStyle = i.ad === secili ? "#fff" : "#12232e";
      ctx.fillText(i.ad, cx, cy);
    }
  }

  const iste = () => { if (!bekleyen) { bekleyen = true; requestAnimationFrame(ciz); } };

  function git(sure = 1500) {
    anim?.stop();
    const son = hedef(), y0 = yakin, y1 = mod === "ulke" ? 0 : 1;
    if (azHareket() || !gor || !sure) { gor = son; yakin = y1; iste(); return; }
    const ara = d3.interpolateZoom(gor, son);
    anim = d3.timer((t) => {
      const p = Math.min(1, t / sure), e = d3.easeCubicInOut(p);
      gor = ara(e); yakin = y0 + (y1 - y0) * e;
      iste();
      if (p === 1) anim.stop();
    });
  }

  function bul(e) {
    const r = tuval.getBoundingClientRect(), k = G / gor[2];
    const x = (e.clientX - r.left - G / 2) / k + gor[0], y = (e.clientY - r.top - Y / 2) / k + gor[1];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (mod !== "ulke") return aktif.ilceler.find((i) => ctx.isPointInPath(i.yol, x, y))?.ad ?? null;
    // Önde görünen il önce: güneyden kuzeye, yükselmiş tepesine bakarak
    return iller.findLast((i) => ctx.isPointInPath(i.yol, x, y + boy(isi.get(i.ad) ?? null) / k))?.ad ?? iller.find((i) => ctx.isPointInPath(i.yol, x, y))?.ad ?? null;
  }
  tuval.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch" || !gor) return;
    const b = bul(e);
    uzerine(e, b, mod);
    if (b !== uzerinde) { uzerinde = b; tuval.style.cursor = b ? "pointer" : ""; iste(); }
  });
  tuval.addEventListener("pointerleave", (e) => { uzerinde = null; uzerine(e, null, mod); iste(); });
  // Camı silmek için basıp sürüklemek il seçmez
  let basilan = null;
  tuval.addEventListener("pointerdown", (e) => { basilan = [e.clientX, e.clientY]; });
  tuval.addEventListener("click", (e) => {
    if (basilan && Math.hypot(e.clientX - basilan[0], e.clientY - basilan[1]) > 10) return;
    const b = gor && bul(e); if (b) tikla(b, mod);
  });

  new ResizeObserver(() => {
    const r = tuval.getBoundingClientRect();
    if (!r.width) return;
    // Telefonda adres çubuğu kaybolunca harita zıplamasın
    if (G === r.width && Math.abs(Y - r.height) < 1) return;
    G = r.width; Y = r.height; dpr = Math.min(2, devicePixelRatio || 1);
    tuval.width = G * dpr; tuval.height = Y * dpr;
    kabalastir(); git(0); ciz();
  }).observe(tuval);
  document.fonts?.ready.then(iste);

  return {
    /** v: il adı -> 0…1 ya da null (o ay veri yok) */
    isit(v) { isi = v; if (yakin < 1) iste(); },
    ulkeye() { mod = "ulke"; secili = uzerinde = null; git(); },
    ile(ad, topo) { mod = "il"; aktif = ilceleriKur(ad, topo); secili = uzerinde = null; git(); },
    ilceye(ad, topo, ilce) { mod = "il"; aktif = ilceleriKur(ad, topo); secili = ilce; uzerinde = null; git(); },
  };
}
