/* global d3 */
import { AY_KISA, ayAdi, ayKisa, sayi, yediGun } from "./hesap.js";

const KOR = "#c8401c", SOGUK = "#1a67a3", MUREKKEP = "#12232e", GRI = "#7d8f99", MOR = "#7a3fa6", SU = "#0b7a75";
export const GAZ = { renk: KOR, birim: "Sm³", ad: "konut gazı", eksen: "Konut tüketimi" };
export const ELEKTRIK = { renk: MOR, birim: "kWh", ad: "mesken elektriği", eksen: "Mesken tüketimi" };

// ---- ortak ----
const ipucuEl = () => document.getElementById("ipucu");
export function ipucu(e, metin) {
  const k = ipucuEl();
  if (!metin) { k.hidden = true; return; }
  k.textContent = metin; k.hidden = false;
  const r = k.getBoundingClientRect();
  const x = Math.min(innerWidth - r.width - 8, Math.max(8, e.clientX - r.width / 2));
  const y = e.clientY - r.height - 16 < 8 ? e.clientY + 20 : e.clientY - r.height - 16;
  k.style.transform = `translate(${x}px,${y}px)`;
}

// Büyük değerde tam sayı, küçük ilde ondalık
const eksen = (enCok) => (t) => sayi(t, enCok >= 5 ? 0 : enCok >= 1 ? 1 : 2);
const milyon = (x, birim = "Sm³") => `${sayi(x, x >= 1 ? 1 : 2)} milyon ${birim}`;

// Boyut değişince yeniden çizer; ilk görünüşte bir kez canlandırır. Aynı kutuya ikinci kez kurulursa öncekini bırakır.
const izleyenler = new WeakMap();
export function kur(el, ciz, azHareket) {
  izleyenler.get(el)?.forEach((o) => o.disconnect());
  el.replaceChildren();
  let g = 0, goruldu = azHareket();
  const genislik = () => { const s = getComputedStyle(el); return el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); };
  const yenile = (canli) => { g = genislik(); if (g > 0) ciz(d3.select(el), g, canli); };
  const boyut = new ResizeObserver(() => { if (Math.abs(genislik() - g) > 1) yenile(false); });
  const gorunus = new IntersectionObserver((k, o) => {
    if (!k[0].isIntersecting) return;
    o.disconnect();
    if (!goruldu) { goruldu = true; yenile(true); }
  }, { threshold: 0.35 });
  boyut.observe(el); gorunus.observe(el); izleyenler.set(el, [boyut, gorunus]);
  yenile(false);
  return () => yenile(false);
}
export function tuval(kok, G, Y, baslik) {
  kok.selectAll("svg").remove();
  return kok.append("svg").attr("viewBox", `0 0 ${G} ${Y}`).attr("height", Y).attr("role", "img").attr("aria-label", baslik);
}
function yatay(svg, y, sol, sag, degerler, yaz) {
  const s = svg.append("g");
  for (const d of degerler) {
    s.append("line").attr("class", "izgara").attr("x1", sol).attr("x2", sag).attr("y1", y(d)).attr("y2", y(d));
    s.append("text").attr("x", sol - 8).attr("y", y(d)).attr("dy", ".35em").attr("text-anchor", "end").text(yaz(d));
  }
}
export function tablo(el, basliklar, satirlar) {
  el.replaceChildren();
  const t = d3.select(el).append("table");
  t.append("thead").append("tr").selectAll("th").data(basliklar).join("th").attr("scope", "col").text((d) => d);
  const h = t.append("tbody").selectAll("tr").data(satirlar).join("tr").selectAll("td").data((d) => d).join("td");
  h.each(function (d) {
    if (d?.url) d3.select(this).append("a").attr("href", d.url).text(d.ad); else this.textContent = d ?? "veri yok";
  });
}

// ---- 1. Bu kış / geçen kış ----
export function havaGrafigi(el, ilk, azHareket) {
  let v = ilk;
  const ciz = (kok, G, canli) => {
    const dar = G < 600, Y = dar ? 320 : 440, m = { u: 26, a: 34, s: 40, g: dar ? 12 : 104 };
    const bu = yediGun(v.kiyas.cift, "bu"), gecen = yediGun(v.kiyas.cift, "gecen");
    const d = v.kiyas.cift.map((c, i) => ({ i, bu: bu[i], gecen: gecen[i], ham: c })).filter((c) => c.bu !== null && c.gecen !== null);
    const x = d3.scaleLinear([d[0].i, Math.max(d.at(-1).i, 30)], [m.s, G - m.g]);
    const [alt, ust] = d3.extent(d.flatMap((c) => [c.bu, c.gecen]));
    const y = d3.scaleLinear([Math.min(alt, 0), ust], [Y - m.a, m.u]).nice(5);
    const svg = tuval(kok, G, Y, `${v.ilce}: bu kış ve geçen kış günlük sıcaklık, 7 günlük ortalama`);
    yatay(svg, y, m.s, G - m.g, y.ticks(5), (t) => `${sayi(t)}°`);
    const tarih = (i) => new Date(Date.parse(v.bas) + i * 864e5);
    for (const c of d.concat(d[0].i > 0 ? [{ i: 0 }] : [])) {
      const t = tarih(c.i);
      if (t.getUTCDate() === 1 && x(c.i) >= m.s - 40) svg.append("text").attr("x", Math.max(m.s, x(c.i))).attr("y", Y - 8).text(AY_KISA[t.getUTCMonth()]);
    }
    const kid = `kes-${el.id}`;
    const kes = svg.append("clipPath").attr("id", kid).append("rect").attr("x", 0).attr("y", 0).attr("height", Y).attr("width", canli ? m.s : G);
    if (canli) kes.transition().duration(1800).ease(d3.easeCubicInOut).attr("width", G);
    const ic = svg.append("g").attr("clip-path", `url(#${kid})`);
    // İki çizginin arası: bu yıl soğuksa mavi, ılıksa kor
    for (const [renk, f] of [[SOGUK, (c) => Math.min(c.bu, c.gecen)], [KOR, (c) => Math.max(c.bu, c.gecen)]]) {
      ic.append("path").datum(d).attr("fill", renk).attr("opacity", 0.32)
        .attr("d", d3.area().x((c) => x(c.i)).y0((c) => y(c.gecen)).y1((c) => y(f(c))));
    }
    const cizgi = (a) => d3.line().x((c) => x(c.i)).y((c) => y(c[a]));
    ic.append("path").datum(d).attr("fill", "none").attr("stroke", GRI).attr("stroke-width", 2).attr("d", cizgi("gecen"));
    ic.append("path").datum(d).attr("fill", "none").attr("stroke", MUREKKEP).attr("stroke-width", 3).attr("d", cizgi("bu"));
    const son = d.at(-1);
    if (!dar) {
      let a = y(son.bu), b = y(son.gecen);
      if (Math.abs(a - b) < 20) { const o = (a + b) / 2, yon = a <= b ? 1 : -1; a = o - 10 * yon; b = o + 10 * yon; }
      svg.append("text").attr("class", "vurgu").attr("x", G - m.g + 10).attr("y", a).attr("dy", ".35em").text("Bu kış");
      svg.append("text").attr("x", G - m.g + 10).attr("y", b).attr("dy", ".35em").text("Geçen kış");
    }
    const l = svg.append("g").attr("transform", `translate(${m.s},10)`);
    let lx = 0;
    for (const [ad, renk, tur] of [...(dar ? [["Bu kış", MUREKKEP, "c"], ["Geçen kış", GRI, "c"]] : []), ["Daha soğuk", SOGUK, "a"], ["Daha ılık", KOR, "a"]]) {
      const kare = dar ? 10 : 14;
      l.append("rect").attr("x", lx).attr("y", tur === "c" ? -2 : -7).attr("width", kare).attr("height", tur === "c" ? 3 : 14).attr("fill", renk).attr("opacity", tur === "c" ? 1 : 0.45);
      const t = l.append("text").attr("x", lx + kare + 5).attr("dy", ".35em").text(ad);
      if (dar) t.style("font-size", "13px");
      lx += kare + (dar ? 14 : 22) + ad.length * (dar ? 6.4 : 7.4);
    }
    const im = svg.append("line").attr("stroke", MUREKKEP).attr("y1", m.u).attr("y2", Y - m.a).attr("opacity", 0);
    svg.append("rect").attr("x", m.s).attr("width", G - m.s - m.g).attr("height", Y).attr("fill", "transparent").style("touch-action", "pan-y")
      .on("pointermove pointerdown", (e) => {
        const i = x.invert(d3.pointer(e)[0]), c = d3.least(d, (q) => Math.abs(q.i - i)), t = tarih(c.i);
        im.attr("x1", x(c.i)).attr("x2", x(c.i)).attr("opacity", 0.5);
        const f = c.bu - c.gecen;
        ipucu(e, `${t.getUTCDate()} ${ayAdi(`2000-${String(t.getUTCMonth() + 1).padStart(2, "0")}`).split(" ")[0]}, son 7 günün ortalaması\nBu kış ${sayi(c.bu, 1)} °C\nGeçen kış ${sayi(c.gecen, 1)} °C\n${sayi(Math.abs(f), 1)}° daha ${f < 0 ? "soğuk" : "ılık"}`);
      })
      .on("pointerleave", (e) => { im.attr("opacity", 0); ipucu(e, null); });
  };
  const yenile = kur(el, ciz, azHareket);
  return (yeni) => { v = yeni; yenile(); };
}

// ---- 2. Aylara göre gaz ya da elektrik: son 12 ay ve önceki 12 ay ----
export function ayGrafigi(el, d, tur, il, azHareket) {
  kur(el, (kok, G, canli) => {
    const dar = G < 600, Y = dar ? 340 : 460, m = { u: 44, a: 46, s: dar ? 34 : 44, g: 4 };
    const x = d3.scaleBand(d.map((c) => c.ay), [m.s, G - m.g]).paddingInner(0.24).paddingOuter(0.05);
    const y = d3.scaleLinear([0, d3.max(d, (c) => Math.max(c.bu ?? 0, c.gecen ?? 0))], [Y - m.a, m.u]).nice(5);
    const svg = tuval(kok, G, Y, `${il} il geneli aylık ${tur.ad}: son 12 ay ve bir önceki yılın aynı ayları`);
    yatay(svg, y, m.s, G - m.g, y.ticks(5), eksen(y.domain()[1]));
    const yari = (x.bandwidth() - 2) / 2;
    const cubuk = (X, v) => { const h = y(0) - y(v), r = Math.min(4, h, yari / 2); return `M${X},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${yari - 2 * r}q${r},0 ${r},${r}v${h - r}z`; };
    for (const [alan, kay, renk] of [["gecen", 0, "#a9b8c0"], ["bu", yari + 2, tur.renk]]) {
      const c = svg.append("g").selectAll("path").data(d.filter((q) => q[alan] !== null)).join("path").attr("fill", renk);
      // Kaynakta şüpheli değer: içi boş, kesik çizgili
      c.filter((q) => q[`${alan}Supheli`]).attr("fill", "#fff").attr("stroke", alan === "bu" ? tur.renk : GRI).attr("stroke-width", 1.5).attr("stroke-dasharray", "4 3");
      if (canli) c.attr("d", (q) => cubuk(x(q.ay) + kay, 0.001)).transition().delay((_, i) => i * 60 + (alan === "bu" ? 250 : 0)).duration(700).ease(d3.easeCubicOut).attrTween("d", (q) => (t) => cubuk(x(q.ay) + kay, Math.max(0.001, q[alan] * t)));
      else c.attr("d", (q) => cubuk(x(q.ay) + kay, q[alan]));
    }
    svg.append("line").attr("class", "taban").attr("x1", m.s).attr("x2", G - m.g).attr("y1", y(0)).attr("y2", y(0));
    for (const [i, c] of d.entries()) {
      const o = x(c.ay) + x.bandwidth() / 2;
      const t = svg.append("text").attr("x", o).attr("y", Y - m.a + 19).attr("text-anchor", "middle").text(dar ? ayKisa(c.ay)[0] : ayKisa(c.ay));
      if (i === 0 || c.ay.endsWith("-01")) svg.append("text").attr("x", x(c.ay)).attr("y", Y - m.a + 38).text(c.ay.slice(0, 4)).attr("class", "vurgu");
      t.append("title").text(ayAdi(c.ay));
    }
    const l = svg.append("g").attr("transform", "translate(0,10)");
    l.append("text").attr("dy", ".35em").text(dar ? `milyon ${tur.birim}` : `${tur.eksen}, milyon ${tur.birim}`);
    [["Son 12 ay", tur.renk], ["Bir yıl önce", "#a9b8c0"], ...(d.some((c) => c.buSupheli || c.gecenSupheli) ? [["Şüpheli", null]] : [])].forEach(([ad, r], i) => {
      const k = l.append("g").attr("transform", dar && i === 2 ? "translate(92,20)" : `translate(${(dar ? 92 : 230) + i * (dar ? 98 : 120)},0)`);
      k.append("rect").attr("y", -7).attr("width", 14).attr("height", 14).attr("rx", 2).attr("fill", r ?? "#fff").attr("stroke", r ? "none" : tur.renk).attr("stroke-dasharray", "4 3");
      k.append("text").attr("x", 20).attr("dy", ".35em").text(ad);
    });
    svg.append("g").selectAll("rect").data(d).join("rect").attr("x", (c) => x(c.ay) - x.step() * 0.12).attr("width", x.step()).attr("y", m.u).attr("height", Y - m.u).attr("fill", "transparent")
      .on("pointermove pointerdown", (e, c) => ipucu(e, `${ayAdi(c.ay)}\n${c.bu === null ? "veri yok" : milyon(c.bu, tur.birim)}${c.buSupheli ? `\nŞüpheli: ${c.buSupheli}` : ""}\nBir yıl önce ${c.gecen === null ? "veri yok" : milyon(c.gecen, tur.birim)}${c.gecenSupheli ? `\nŞüpheli: ${c.gecenSupheli}` : ""}${c.bu !== null && c.gecen && !c.buSupheli && !c.gecenSupheli ? `\nFark ${c.bu >= c.gecen ? "+" : "−"}%${sayi(Math.abs(c.bu / c.gecen - 1) * 100, 1)}` : ""}`))
      .on("pointerleave", (e) => ipucu(e, null));
  }, azHareket);
}

// ---- 3. Isıtma ihtiyacı ve gaz ----
export function iliskiGrafigi(el, d, modeller, vurgu, il, azHareket) {
  let adim = 0;
  const ciz = (kok, G, canli, gecis) => {
    const dar = G < 600, Y = dar ? Math.min(310, innerHeight * 0.36) : Math.min(560, innerHeight - 220), m = { u: 30, a: 48, s: 40, g: 14 };
    const iki = adim === 2, X = (p) => (iki ? p.iki : p.ayni), mdl = iki ? modeller.iki : modeller.ayni;
    const x = d3.scaleLinear([0, d3.max(d, (p) => Math.max(p.ayni, p.iki))], [m.s, G - m.g]).nice();
    const y = d3.scaleLinear([0, d3.max(d, (p) => p.y)], [Y - m.a, m.u]).nice();
    const sure = azHareket() ? 0 : 1100;
    if (!gecis) {
      const svg = tuval(kok, G, Y, `${il} il geneli: aylık ısıtma derece-gün ve konut gazı tüketimi`);
      yatay(svg, y, m.s, G - m.g, y.ticks(5), eksen(y.domain()[1]));
      for (const t of x.ticks(5)) svg.append("text").attr("x", x(t)).attr("y", Y - m.a + 20).attr("text-anchor", "middle").text(sayi(t));
      svg.append("line").attr("class", "taban").attr("x1", m.s).attr("x2", G - m.g).attr("y1", y(0)).attr("y2", y(0));
      svg.append("text").attr("y", 10).text("Konut gazı, milyon Sm³");
      svg.append("text").attr("class", "eksen-x").attr("x", G - m.g).attr("y", Y - 6).attr("text-anchor", "end");
      svg.append("line").attr("class", "egri").attr("stroke", MUREKKEP).attr("stroke-width", 2);
      svg.append("g").attr("class", "noktalar");
      svg.append("text").attr("class", "vurgu ad").attr("text-anchor", "end");
    }
    const svg = kok.select("svg");
    svg.select(".eksen-x").text(iki ? "Isıtma derece-gün, bu ay ve önceki ayın ortalaması" : "Isıtma derece-gün, aynı ay");
    const T = (s) => (gecis && sure ? s.transition().duration(sure).ease(d3.easeCubicInOut) : s);
    // Çizgi grafiğin üstünden ve altından taşmasın
    const [yAlt, yUst] = y.domain(), kes = (v) => Math.min(x.domain()[1], Math.max(0, (v - mdl.taban) / mdl.egim));
    const xs = [kes(yAlt), kes(yUst)];
    T(svg.select(".egri")).attr("x1", x(xs[0])).attr("y1", y(mdl.taban + mdl.egim * xs[0])).attr("x2", x(xs[1])).attr("y2", y(mdl.taban + mdl.egim * xs[1])).attr("opacity", 0.75);
    const n = svg.select(".noktalar").selectAll("circle").data(d, (p) => p.ay).join((g) => g.append("circle").attr("stroke", "#eef2f3").attr("stroke-width", 2).attr("fill", KOR)
      .attr("cx", (p) => x(X(p))).attr("cy", (p) => y(p.y)).attr("r", canli ? 0 : 7));
    const yari = (p) => (adim === 1 && p.ay === vurgu ? 11 : 7), son = (p) => (adim === 1 && p.ay !== vurgu ? 0.28 : 0.88);
    if (canli) n.attr("opacity", son).transition().delay((_, i) => i * 28).duration(350).attr("r", yari);
    else T(n).attr("cx", (p) => x(X(p))).attr("cy", (p) => y(p.y)).attr("r", yari).attr("opacity", son);
    const v = d.find((p) => p.ay === vurgu);
    svg.select(".ad").attr("text-anchor", x(X(v)) < m.s + 110 ? "start" : "end");
    T(svg.select(".ad")).attr("x", x(X(v)) + (x(X(v)) < m.s + 110 ? 14 : -14)).attr("y", y(v.y) - 12).attr("opacity", adim === 0 ? 0 : 1);
    svg.select(".ad").text(ayAdi(vurgu));
    n.on("pointermove pointerdown", (e, p) => ipucu(e, `${ayAdi(p.ay)}\n${milyon(p.y)}\nBu ay ${sayi(p.ayni)} derece-gün\nÖnceki ayla ortalama ${sayi(p.iki)}`)).on("pointerleave", (e) => ipucu(e, null));
  };
  kur(el, ciz, azHareket);
  return (yeni) => { if (yeni !== adim) { adim = yeni; if (el.firstChild) ciz(d3.select(el), +d3.select(el).select("svg").attr("viewBox").split(" ")[2], false, true); } };
}

// ---- 4. Sıcaklık ve elektrik ----
export function elektrikGrafigi(el, d, egri, etiketli, il, azHareket) {
  kur(el, (kok, G, canli) => {
    const dar = G < 600, Y = dar ? 340 : 460, m = { u: 34, a: 50, s: 40, g: 14 };
    const x = d3.scaleLinear(d3.extent(d, (p) => p.t), [m.s + 12, G - m.g - 8]).nice(), y = d3.scaleLinear([0, d3.max(d, (p) => p.y)], [Y - m.a, m.u]).nice(5);
    const svg = tuval(kok, G, Y, `${il} il geneli: aylık ortalama sıcaklık ve mesken tüketicisi başına elektrik`);
    yatay(svg, y, m.s, G - m.g, y.ticks(5), (t) => sayi(t));
    for (const t of x.ticks(dar ? 5 : 8)) svg.append("text").attr("x", x(t)).attr("y", Y - m.a + 20).attr("text-anchor", "middle").text(`${sayi(t)}°`);
    svg.append("line").attr("class", "taban").attr("x1", m.s).attr("x2", G - m.g).attr("y1", y(0)).attr("y2", y(0));
    svg.append("text").attr("y", 12).text("Tüketici başına, kWh/ay");
    svg.append("text").attr("x", G - m.g).attr("y", Y - 6).attr("text-anchor", "end").text("Ortalama sıcaklık, bu ay ve önceki ay (°C)");
    if (egri.guclu) {
      svg.append("path").datum(d3.range(0, 41).map((i) => egri.alt + ((egri.ust - egri.alt) * i) / 40)).attr("fill", "none").attr("stroke", MUREKKEP).attr("stroke-width", 2).attr("opacity", 0.75)
        .attr("d", d3.line().x((t) => x(t)).y((t) => y(egri.f(t))));
    }
    const n = svg.append("g").selectAll("circle").data(d).join("circle").attr("cx", (p) => x(p.t)).attr("cy", (p) => y(p.y)).attr("r", canli ? 0 : 7).attr("fill", MOR).attr("opacity", 0.88).attr("stroke", "#eef2f3").attr("stroke-width", 2);
    if (canli) n.transition().delay((_, i) => i * 28).duration(350).attr("r", 7);
    for (const p of d.filter((q) => etiketli.includes(q.ay))) {
      const sagda = x(p.t) > G - 130, alt = p.ay === etiketli[0];
      svg.append("text").attr("class", "vurgu").attr("x", x(p.t) + (sagda ? 7 : -7)).attr("y", y(p.y) + (alt ? 26 : -14)).attr("text-anchor", sagda ? "end" : "start").text(ayAdi(p.ay));
    }
    n.on("pointermove pointerdown", (e, p) => ipucu(e, `${ayAdi(p.ay)}\nTüketici başına ${sayi(p.y)} kWh\nOrtalama ${sayi(p.t, 1)} °C (önceki ayla)`)).on("pointerleave", (e) => ipucu(e, null));
  }, azHareket);
}

// ---- 5. Daha soğuk olsaydı ----
export function sogukGrafigi(el, ilk, il, azHareket) {
  let v = ilk;
  const ciz = (kok, G) => {
    const dar = G < 600, Y = dar ? 320 : 400, m = { u: 34, a: 32, s: 40, g: 4 };
    const x = d3.scaleBand(v.satir.map((s) => s.ay), [m.s, G - m.g]).padding(0.28);
    const y = d3.scaleLinear([0, v.tavan], [Y - m.a, m.u]).nice(5);
    const svg = tuval(kok, G, Y, `${il} il geneli konut gazı: gerçekleşen tüketim ve tahmini fark`);
    yatay(svg, y, m.s, G - m.g, y.ticks(5), eksen(y.domain()[1]));
    const ds = svg.append("defs").append("pattern").attr("id", "tarama").attr("width", 7).attr("height", 7).attr("patternUnits", "userSpaceOnUse").attr("patternTransform", "rotate(45)");
    ds.append("rect").attr("width", 7).attr("height", 7).attr("fill", "#fff"); ds.append("rect").attr("width", 3).attr("height", 7).attr("fill", SOGUK);
    for (const s of v.satir) {
      const X = x(s.ay), g = x.bandwidth(), son = Math.max(0, s.gercek + s.ek);
      svg.append("rect").attr("x", X).attr("width", g).attr("y", y(Math.min(s.gercek, son))).attr("height", y(0) - y(Math.min(s.gercek, son))).attr("fill", KOR);
      if (Math.abs(s.ek) > v.tavan / 1000) svg.append("rect").attr("x", X).attr("width", g).attr("y", y(Math.max(s.gercek, son)) ).attr("height", Math.max(0, Math.abs(y(s.gercek) - y(son)) - 2)).attr("fill", "url(#tarama)").attr("stroke", SOGUK).attr("stroke-width", 1.5);
      svg.append("text").attr("x", X + g / 2).attr("y", Y - 10).attr("text-anchor", "middle").text(dar ? ayKisa(s.ay) : ayAdi(s.ay));
      svg.append("rect").attr("x", X).attr("width", g).attr("y", m.u).attr("height", Y - m.u).attr("fill", "transparent")
        .on("pointermove pointerdown", (e) => ipucu(e, `${ayAdi(s.ay)}\nGerçekleşen ${milyon(s.gercek)}\nTahmini fark ${s.ek < 0 ? "−" : "+"}${milyon(Math.abs(s.ek))}`)).on("pointerleave", (e) => ipucu(e, null));
    }
    svg.append("line").attr("class", "taban").attr("x1", m.s).attr("x2", G - m.g).attr("y1", y(0)).attr("y2", y(0));
    const l = svg.append("g").attr("transform", "translate(0,10)");
    [["Gerçekleşen", KOR], [v.delta > 0 ? "Tahmini azalış" : "Tahmini artış", "url(#tarama)"]].forEach(([ad, r], i) => {
      const k = l.append("g").attr("transform", `translate(${i * 118},0)`);
      k.append("rect").attr("y", -7).attr("width", 14).attr("height", 14).attr("fill", r).attr("stroke", i ? SOGUK : "none");
      k.append("text").attr("x", 20).attr("dy", ".35em").text(ad);
    });
    svg.append("text").attr("x", G - m.g).attr("y", 10).attr("dy", ".35em").attr("text-anchor", "end").text(dar ? "milyon Sm³" : "Konut tüketimi, milyon Sm³");
  };
  const yenile = kur(el, ciz, azHareket);
  return (yeni) => { v = yeni; yenile(); };
}

// ---- 6. İki il: aylar ortada, iller iki yanda ----
export function aynaGrafigi(el, d, o, azHareket) {
  kur(el, (kok, G, canli) => {
    const dar = G < 600, sat = dar ? 27 : 32, m = { u: 56, a: 8 }, Y = m.u + sat * d.length + m.a, orta = G / 2, bos = dar ? 24 : 34;
    const x = d3.scaleLinear([0, d3.max(d, (s) => Math.max(s.a ?? 0, s.b ?? 0))], [0, orta - bos - 4]).nice(3), y = (i) => m.u + i * sat;
    const svg = tuval(kok, G, Y, `${o.a} ve ${o.b}: aylara göre ${o.basina} ${o.birim}`);
    const yanlar = [{ alan: "a", yon: -1, renk: o.renk, ad: o.a }, { alan: "b", yon: 1, renk: GRI, ad: o.b }];
    for (const q of yanlar) {
      const X = (v) => orta + q.yon * (bos + x(v)), uc = q.yon < 0 ? "end" : "start";
      svg.append("text").attr("class", "vurgu").attr("x", X(0)).attr("y", 12).attr("text-anchor", uc).text(q.ad);
      for (const t of x.ticks(3)) {
        svg.append("line").attr("class", t ? "izgara" : "taban").attr("x1", X(t)).attr("x2", X(t)).attr("y1", m.u - 6).attr("y2", Y);
        svg.append("text").attr("x", X(t)).attr("y", m.u - 14).attr("text-anchor", t === 0 ? uc : "middle").text(t === 0 ? `0 ${o.birim}` : sayi(t));
      }
      const g = sat - 8, yol = (v) => { const w = x(v), r = Math.min(4, w); return `M${X(0)},0h${q.yon * (w - r)}q${q.yon * r},0 ${q.yon * r},${r}v${g - 2 * r}q0,${r} ${-q.yon * r},${r}h${-q.yon * (w - r)}z`; };
      const c = svg.append("g").selectAll("path").data(d.map((s, i) => ({ ...s, i })).filter((s) => s[q.alan] !== null)).join("path").attr("transform", (s) => `translate(0,${y(s.i) + 4})`).attr("fill", q.renk);
      c.filter((s) => s[`${q.alan}Supheli`]).attr("fill", "#fff").attr("stroke", q.renk).attr("stroke-width", 1.5).attr("stroke-dasharray", "4 3");
      if (canli) c.attr("d", yol(0.001)).transition().delay((s) => s.i * 45).duration(650).ease(d3.easeCubicOut).attrTween("d", (s) => (t) => yol(Math.max(0.001, s[q.alan] * t)));
      else c.attr("d", (s) => yol(s[q.alan]));
    }
    d.forEach((s, i) => svg.append("text").attr("x", orta).attr("y", y(i) + sat / 2).attr("dy", ".35em").attr("text-anchor", "middle").text(ayKisa(s.ay)).append("title").text(ayAdi(s.ay)));
    const deger = (ad, v, q) => `${ad} ${v === null ? "veri yok" : `${sayi(v, 1)} ${o.birim}`}${q ? `\nŞüpheli: ${q}` : ""}`;
    svg.append("g").selectAll("rect").data(d).join("rect").attr("width", G).attr("y", (_, i) => y(i)).attr("height", sat).attr("fill", "transparent")
      .on("pointermove pointerdown", (e, s) => ipucu(e, `${ayAdi(s.ay)}, ${o.basina}\n${deger(o.a, s.a, s.aSupheli)}\n${deger(o.b, s.b, s.bSupheli)}`)).on("pointerleave", (e) => ipucu(e, null));
  }, azHareket);
}

// ---- 7. Su: iki yılda bir yayımlanır. Yayın olmayan yıl boş yer olarak durur, çizgiyle birleştirilmez. ----
export function suGrafigi(el, d, il, azHareket) {
  kur(el, (kok, G, canli) => {
    const dar = G < 600, Y = dar ? 400 : 460, m = { u: dar ? 96 : 64, a: 30 }, yillar = d3.range(d[0].yil, d.at(-1).yil + 1);
    const x = d3.scaleBand(yillar, [0, G]).paddingInner(dar ? 0.12 : 0.2), b = x.bandwidth(), Y0 = Y - m.a;
    const y = d3.scaleLinear([0, d3.max(d, (s) => Math.max(s.litre ?? 0, s.turkiye ?? 0))], [Y0, m.u + 24]);
    const svg = tuval(kok, G, Y, `${il}: kişi başına günde çekilen ve dağıtılan su, litre`), bul = new Map(d.map((s) => [s.yil, s]));
    const desen = svg.append("defs").append("pattern").attr("id", "su-tara").attr("width", 7).attr("height", 7).attr("patternUnits", "userSpaceOnUse").attr("patternTransform", "rotate(45)");
    desen.append("rect").attr("width", 7).attr("height", 7).attr("fill", "#fff"); desen.append("rect").attr("width", 2).attr("height", 7).attr("fill", SU);
    const aciklama = [["Dağıtılan", SU], ["Çekildi, dağıtılmadı", "url(#su-tara)"], ["Türkiye, çekilen", null]];
    let ax = 0, ay = 8;
    for (const [ad, dolgu] of aciklama) {
      const g = svg.append("g");
      if (dolgu) g.append("rect").attr("width", 16).attr("height", 14).attr("y", -7).attr("rx", 2).attr("fill", dolgu).attr("stroke", SU);
      else g.append("line").attr("x2", 16).attr("stroke", MUREKKEP).attr("stroke-width", 2.5);
      const w = g.append("text").attr("x", 23).attr("dy", ".35em").text(ad).node().getComputedTextLength() + 23;
      if (ax && ax + w > G) { ax = 0; ay += 24; }
      g.attr("transform", `translate(${ax},${ay})`); ax += w + 26;
    }
    svg.append("line").attr("class", "taban").attr("x2", G).attr("y1", Y0).attr("y2", Y0);
    for (const yil of yillar) {
      const s = bul.get(yil), g = svg.append("g").attr("transform", `translate(${x(yil)},0)`), son = yil === d.at(-1).yil;
      g.append("text").attr("class", son ? "vurgu" : null).attr("x", b / 2).attr("y", Y - 8).attr("text-anchor", "middle").text(yil);
      if (!s || s.litre === null) { ["yayın", "yok"].forEach((t, i) => g.append("text").attr("x", b / 2).attr("y", Y0 - 34 + i * 18).attr("text-anchor", "middle").text(t)); continue; }
      const dolu = s.dagitilan ?? 0, r = 4;
      const kap = g.append("g");
      kap.append("path").attr("d", `M0,${Y0}V${y(s.litre) + r}q0,${-r} ${r},${-r}H${b - r}q${r},0 ${r},${r}V${Y0}z`).attr("fill", s.pay === null ? "#fff" : "url(#su-tara)").attr("stroke", SU).attr("stroke-width", 1.5);
      const su = g.append("rect").attr("width", b).attr("fill", SU);
      if (canli) su.attr("y", Y0).attr("height", 0).transition().delay(yillar.indexOf(yil) * 130).duration(1100).ease(d3.easeCubicOut).attr("y", y(dolu)).attr("height", Y0 - y(dolu));
      else su.attr("y", y(dolu)).attr("height", Y0 - y(dolu));
      const tr = s.turkiye === null ? null : y(s.turkiye);
      const etiket = g.append("text").attr("class", "vurgu").attr("x", b / 2).attr("y", y(s.litre) - 9).attr("text-anchor", "middle").text(`${sayi(s.litre)} L`);
      // Türkiye çizgisi etiketin üstünden geçecekse iki yanında bölünür
      const ust = y(s.litre), yari = etiket.node().getComputedTextLength() / 2 + 5;
      if (tr !== null) g.append("path").attr("d", tr < ust && tr > ust - 27 ? `M-5,${tr}H${b / 2 - yari}M${b / 2 + yari},${tr}H${b + 5}` : `M-5,${tr}H${b + 5}`).attr("stroke", MUREKKEP).attr("stroke-width", 2.5);
      if (s.dagitilan !== null) g.append("text").attr("x", b / 2).attr("y", Y0 - 16).attr("text-anchor", "middle").style("fill", "#fff").style("font-weight", 650).text(`${sayi(s.dagitilan)} L`);
      g.append("rect").attr("x", -4).attr("width", b + 8).attr("y", m.u).attr("height", Y0 - m.u).attr("fill", "transparent")
        .on("pointermove pointerdown", (e) => ipucu(e, `${yil}, kişi başına günde\nÇekilen ${sayi(s.litre)} litre${s.pay === null ? "" : `\nDağıtılan ${sayi(s.dagitilan)} litre (%${sayi(s.pay * 100)})`}${s.turkiye === null ? "" : `\nTürkiye, çekilen ${sayi(s.turkiye)} litre`}`)).on("pointerleave", (e) => ipucu(e, null));
    }
  }, azHareket);
}
