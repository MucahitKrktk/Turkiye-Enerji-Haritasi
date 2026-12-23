// Paylaşım kartı: 1080 × 1350 piksel, tamamı tarayıcıda çizilir.
/* global d3, topojson */
import { izdusum, yanYol } from "./harita.js";

const G = 1080, Y = 1350, K = 72, MUREKKEP = "#12232e", IKINCI = "#435763", RENK = { kor: "#c8401c", soguk: "#1a67a3" };
const GOVDE = "'Hanken Grotesk', sans-serif";

const sekil = (topo, ad) => {
  const [obj] = Object.values(topo.objects), halka = (g) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates).flatMap((p) => p.map((r) => r.map(([l, f]) => izdusum(l, f))));
  const ilce = ad && topojson.feature(topo, obj).features.find((o) => o.properties.ilce === ad);
  return { il: halka(topojson.merge(topo, obj.geometries)), ilce: ilce && halka(ilce.geometry) };
};
// İli kutunun ortasına oturtur; dikeyde kutunun altına yaslar
function oturt(halkalar, x, y, g, yuk) {
  const p = halkalar.flat(), [x0, x1] = d3.extent(p, (q) => q[0]), [y0, y1] = d3.extent(p, (q) => q[1]), k = Math.min(g / (x1 - x0), yuk / (y1 - y0));
  const dx = x + (g - (x1 - x0) * k) / 2 - x0 * k, dy = y + yuk - y1 * k;
  return (h) => h.map((r) => r.map(([a, b]) => [a * k + dx, b * k + dy]));
}
const yolYap = (halkalar) => { const p = new Path2D(); for (const r of halkalar) { r.forEach(([a, b], i) => (i ? p.lineTo(a, b) : p.moveTo(a, b))); p.closePath(); } return p; };

function satirla(c, parcalar, en) {
  const satirlar = [[]]; let x = 0;
  for (const [metin, renk] of parcalar) for (const s of metin.split(" ")) {
    const w = c.measureText(s).width, b = c.measureText(" ").width;
    if (x && x + w > en) { satirlar.push([]); x = 0; }
    satirlar.at(-1).push([s, renk, x]); x += w + b;
  }
  return satirlar;
}
function baslikYaz(c, parcalar, y) {
  let boy = 104, l;
  do { boy -= 4; c.font = `750 ${boy}px Anybody, sans-serif`; l = satirla(c, parcalar, G - 2 * K); } while ((l.length > 4 || l.some((q) => q.at(-1)[2] + c.measureText(q.at(-1)[0]).width > G - 2 * K)) && boy > 56);
  l.forEach((s, i) => s.forEach(([m, renk, x]) => { c.fillStyle = RENK[renk] ?? MUREKKEP; c.fillText(m, K + x, y + boy * (0.8 + i * 1.1)); }));
  return y + boy * (1.1 * l.length);
}

export async function kartCiz(tuval, v) {
  await Promise.all([document.fonts.load("750 96px Anybody", "ğışİ"), document.fonts.load(`600 28px ${GOVDE}`, "ğışİ")]);
  tuval.width = G; tuval.height = Y;
  const c = tuval.getContext("2d");
  c.fontStretch = "semi-condensed"; c.lineJoin = "round"; c.textBaseline = "alphabetic";
  const govde = (m, x, y, boy, agirlik, renk, en = G - 2 * K) => { do c.font = `${agirlik} ${boy--}px ${GOVDE}`; while (c.measureText(m).width > en && boy > 16); c.fillStyle = renk; c.fillText(m, x, y); };
  const buyuk = (m, x, y, renk, en) => { let b = 78; do { b -= 2; c.font = `750 ${b}px Anybody, sans-serif`; } while (c.measureText(m).width > en && b > 40); c.fillStyle = renk; c.fillText(m, x, y); };
  c.fillStyle = v.tur === "iki" ? "#eef2f3" : v.soguk ? "#c5d7e1" : "#efe6d3"; c.fillRect(0, 0, G, Y);
  govde("Türkiye Enerji Haritası", K, 98, 32, 700, MUREKKEP);
  const alt = baslikYaz(c, v.parcalar, 142), sutun = (G - 2 * K - 48) / 2, X = [K, K + sutun + 48], HARITA_ALT = 930;

  if (v.tur === "iki") {
    // Yan yüzün yüksekliği sıfırdan başlar ve tüketimle birebir orantılıdır
    const enCok = Math.max(...v.iller.map((i) => i.deger)), YUK = 170;
    v.iller.forEach((i, n) => {
      const yuk = (YUK * i.deger) / enCok, renk = n ? "#7d8f99" : v.renk, s = sekil(i.topo);
      const taban = oturt(s.il, X[n], alt + 40 + YUK, sutun, HARITA_ALT - alt - 40 - YUK)(s.il);
      c.fillStyle = d3.color(renk).darker(1.3).formatHex(); c.fill(yanYol(taban, yuk));
      c.save(); c.translate(0, -yuk); c.fillStyle = renk; c.fill(yolYap(taban)); c.strokeStyle = "rgba(255,255,255,.8)"; c.lineWidth = 2; c.stroke(yolYap(taban)); c.restore();
      govde(i.ad, X[n], 1000, 34, 700, MUREKKEP, sutun);
      buyuk(i.yazi, X[n], 1076, MUREKKEP, sutun);
      govde(v.alt, X[n], 1118, 26, 500, IKINCI, sutun);
    });
  } else {
    const s = sekil(v.topo, v.ilce), yer = oturt(s.il, K, alt + 40, G - 2 * K, HARITA_ALT - alt - 40), il = yolYap(yer(s.il));
    c.fillStyle = "#f7f3ec"; c.fill(il); c.fillStyle = MUREKKEP; c.fill(yolYap(yer(s.ilce)));
    c.strokeStyle = RENK.kor; c.lineWidth = 4; c.stroke(il);
    v.yillar.forEach((q, n) => {
      govde(q.ad, X[n], 1000, 30, 700, MUREKKEP, sutun);
      buyuk(q.yazi, X[n], 1076, q.artti ? RENK.kor : RENK.soguk, sutun);
      govde(q.alt, X[n], 1118, 26, 500, IKINCI, sutun);
    });
  }

  c.fillStyle = "rgba(18,35,46,.3)"; c.fillRect(K, 1158, G - 2 * K, 2);
  c.font = `500 23px ${GOVDE}`;
  satirla(c, [[v.dip]], G - 2 * K).forEach((s, i) => s.forEach(([m, , x]) => { c.fillStyle = IKINCI; c.fillText(m, K + x, 1198 + i * 31); }));
}
