// Aynı soğukta kim daha çok gaz yakıyor? Karanlıkta 75 kor; fener yalnızca aynı soğukta yaşayan illeri aydınlatır.
/* global d3 */
import * as h from "./hesap.js";
import { kur, tablo, tuval } from "./grafikler.js";
import { KOR } from "./harita.js";
import { tahminKur } from "./tahmin.js";

const $ = (id) => document.getElementById(id);
const m3 = (i) => `${h.sayi(i.son_yil.gaz)}\u00a0m³`;

export function fenerKur({ iller, aylar, azHareket }) {
  const d = iller.filter((i) => i.son_yil.gaz !== null && i.son_yil.idg !== null), kaydir = $("n-kaydir");
  const [x0, x1] = d3.extent(d, (i) => i.son_yil.idg), [y0, y1] = d3.extent(d, (i) => i.son_yil.gaz), renk = d3.scaleLinear([y0, y1], [0.35, 1]);
  const alt = Math.floor(x0 / 100) * 100 - 100, ust = Math.ceil(x1 / 100) * 100 + 100;
  let il = null, orta = 0, tut = null;
  Object.assign(kaydir, { min: alt + 100, max: ust - 100, step: 10 });
  $("k-fener").textContent = `Kaynak: gaz EPDK, il geneli konut ÷ abone; sıcaklık Open-Meteo, il merkezleri. Dönem: ${h.ayAdi(aylar.at(-12))} – ${h.ayAdi(aylar.at(-1))}. ${iller.length - d.length ? `Şüpheli ya da eksik ayı olan ${iller.length - d.length} il yok. ` : ""}"Aynı soğuk": ısıtma ihtiyacı farkı en çok ${h.BANT} derece-gün.`;
  tablo($("t-fener"), ["İl", "Isıtma ihtiyacı (derece-gün)", "Abone başına, 12 ay (m³)"], [...d].sort((a, b) => a.son_yil.idg - b.son_yil.idg).map((i) => [i.ad, h.sayi(i.son_yil.idg), h.sayi(i.son_yil.gaz, 1)]));

  function yaz() {
    const g = h.ayniSoguk(d, orta), ad = `${h.sayi(orta)} derece-gün`;
    $("n-okuma").textContent = !g.length ? `Fener ${ad} çevresinde: bu soğukta il yok.` : g.length === 1 ? `Fener ${ad} çevresinde: yalnızca ${g[0].ad} (${m3(g[0])}).`
      : `Fener ${ad} çevresinde, aynı soğukta ${g.length} il: en çok ${g[0].ad} (${m3(g[0])}), en az ${g.at(-1).ad} (${m3(g.at(-1))}). İlki sonuncudan ${h.yuzde(g[0].son_yil.gaz / g.at(-1).son_yil.gaz - 1)} fazla yakıyor.`;
    kaydir.value = orta; kaydir.setAttribute("aria-valuetext", $("n-okuma").textContent);
  }
  const git = (v) => { orta = Math.min(+kaydir.max, Math.max(+kaydir.min, Math.round(v / 10) * 10)); tut?.(); yaz(); };

  function grafik() {
    kur($("g-fener"), (kok, G) => {
      const dar = G < 600, Y = dar ? 460 : 560, m = { u: 44, a: 54, s: dar ? 44 : 60, g: 10 };
      const x = d3.scaleLinear([alt, ust], [m.s, G - m.g]), y = d3.scaleLinear([y0, y1], [Y - m.a, m.u]).nice(6);
      const svg = tuval(kok, G, Y, "İllerin ısıtma ihtiyacı ve abone başına gazı. Değerler tabloda.");
      const ig = svg.append("defs").append("linearGradient").attr("id", "huzme");
      [[0, 0], [0.12, 0.2], [0.5, 0.34], [0.88, 0.2], [1, 0]].forEach(([o, s]) => ig.append("stop").attr("offset", o).attr("stop-color", "#ffe9bd").attr("stop-opacity", s));
      for (const t of y.ticks(5)) { svg.append("line").attr("class", "izgara").attr("x1", m.s).attr("x2", G - m.g).attr("y1", y(t)).attr("y2", y(t)); svg.append("text").attr("x", m.s - 8).attr("y", y(t)).attr("dy", ".35em").attr("text-anchor", "end").text(h.sayi(t)); }
      svg.append("text").attr("x", 0).attr("y", 12).text("Abone başına gaz, m³");
      svg.append("text").attr("x", m.s).attr("y", Y - 12).text("← ılık"); svg.append("text").attr("x", G - m.g).attr("y", Y - 12).attr("text-anchor", "end").text("soğuk →");
      if (!dar) svg.append("text").attr("x", (m.s + G) / 2).attr("y", Y - 12).attr("text-anchor", "middle").text("Isıtma ihtiyacı, derece-gün");
      for (const t of x.ticks(dar ? 4 : 7)) svg.append("text").attr("x", x(t)).attr("y", Y - m.a + 20).attr("text-anchor", "middle").text(h.sayi(t));
      // Kaydırıcının topuzu huzmenin tam altında durur
      kaydir.style.marginLeft = `${x(+kaydir.min) - 8}px`; kaydir.style.width = `${x(+kaydir.max) - x(+kaydir.min) + 16}px`;
      const yari = x(h.BANT) - x(0), huzme = svg.append("rect").attr("y", m.u - 20).attr("height", Y - m.a - m.u + 20).attr("fill", "url(#huzme)").attr("width", yari * 2);
      const lamba = svg.append("path").attr("class", "lamba").attr("d", "M-13,-18H13L9,-6H-9ZM-6,-6H6V4H-6Z");
      svg.append("g").selectAll("circle").data(d).join("circle").attr("class", "sonuk").attr("cx", (i) => x(i.son_yil.idg)).attr("cy", (i) => y(i.son_yil.gaz)).attr("r", dar ? 3.5 : 4.5);
      const isikli = svg.append("g");
      const sen = d.includes(il) ? il : null, sv = il.son_yil.idg;
      tut = () => {
        const cx = x(orta), g = h.ayniSoguk(d, orta), sola = cx > m.s + (G - m.s) * 0.55, adim = dar ? 17 : 21;
        huzme.attr("x", cx - yari); lamba.attr("transform", `translate(${cx},${m.u - 20})rotate(180)`);
        isikli.selectAll("*").remove();
        if (sen && !g.includes(sen)) { isikli.append("circle").attr("class", "sen-uzak").attr("cx", x(sv)).attr("cy", y(sen.son_yil.gaz)).attr("r", 7); }
        // Adlar huzmenin yanında alt alta; üst üste binenler açılır
        const e = g.map((i) => ({ i, Y: y(i.son_yil.gaz) })); let once = m.u - adim;
        for (const q of e) { q.Y = Math.max(q.Y, once + adim); once = q.Y; }
        let sinir = Y - m.a - 4; for (const q of e.toReversed()) { q.Y = Math.min(q.Y, sinir); sinir = q.Y - adim; }
        const X = cx + (sola ? -1 : 1) * (yari + (dar ? 8 : 16)), uc = sola ? "end" : "start";
        for (const { i, Y: yy } of e) {
          const px = x(i.son_yil.idg), py = y(i.son_yil.gaz), r = KOR(renk(i.son_yil.gaz)), ben = i === sen;
          isikli.append("path").attr("class", "bag").attr("d", `M${px},${py}L${X + (sola ? 4 : -4)},${yy}`);
          isikli.append("circle").attr("cx", px).attr("cy", py).attr("r", dar ? 11 : 16).attr("fill", r).attr("opacity", 0.24);
          isikli.append("circle").attr("cx", px).attr("cy", py).attr("r", ben ? 8 : dar ? 4.5 : 6).attr("fill", r).attr("stroke", ben ? "#fff" : "none").attr("stroke-width", 2.5);
          isikli.append("text").attr("class", ben ? "ad ben" : "ad").attr("x", X).attr("y", yy).attr("dy", ".35em").attr("text-anchor", uc).text(`${i.ad} ${h.sayi(i.son_yil.gaz)}`);
        }
      };
      tut();
      svg.append("rect").attr("x", m.s).attr("width", G - m.s - m.g).attr("height", Y).attr("fill", "transparent").style("cursor", "ew-resize").style("touch-action", "pan-y")
        .on("pointermove pointerdown", (e) => git(x.invert(d3.pointer(e, svg.node())[0])));
    }, azHareket);
  }
  kaydir.addEventListener("input", () => git(+kaydir.value));
  $("n-geri").addEventListener("click", () => git(il.son_yil.idg));

  return (ad) => {
    il = iller.find((i) => i.ad === ad);
    const k = h.sogukKiyasi(d, il), f = k.fark, var_ = f !== null, ayni = var_ && Math.abs(f) < 0.005;
    $("h-fener").textContent = "Aynı soğukta kim daha çok yakıyor?";
    $("n-geri").textContent = `Feneri ${ad} iline getir`; $("n-geri").hidden = il.son_yil.idg === null;
    $("p-fener").textContent = il.son_yil.gaz === null ? `${ad} noktası yok: son 12 ayında şüpheli ya da eksik değer var. Fener yine de aynı soğuktaki illeri gösteriyor.`
      : !var_ ? `${ad} kadar soğuk ${k.es.length ? `yalnızca ${k.es.length} il` : "başka il"} ${k.es.length ? "var" : "yok"}. Sağlam bir kıyas için en az 3 il arıyoruz, bu yüzden "çok" ya da "az" demiyoruz.`
      : ayni ? `${ad} ile aynı soğukta ${k.es.length} il daha var ve ${ad} onların tam ortasında: ortancaları ${h.sayi(k.orta)} m³, ${ad} ${m3(il)}.`
      : `Soğuk iller elbette çok gaz yakar. Asıl soru, havası aynı olan iki ilden birinin neden daha çok yaktığı. ${ad} ile aynı soğukta ${k.es.length} il daha var.`;
    orta = 0; grafik(); git(il.son_yil.idg ?? (alt + ust) / 2);
    tahminKur($("n-ic"), `fener/${ad}`, !var_ || ayni ? null : {
      metin: `${ad}, kendisi kadar soğuk illere göre abone başına daha mı çok gaz yakıyor?`, secenek: [[1, "Daha çok"], [-1, "Daha az"]],
      sonuc: (t) => [`${h.yuzde(f)} daha ${f > 0 ? "çok" : "az"}`, `${t === null ? "" : Math.sign(f) === t ? "Bildin. " : "Ters köşe. "}Aynı soğuktaki ${k.es.length} ilin ortancası ${h.sayi(k.orta)} m³, ${ad} ${m3(il)}. Karanlıkta feneri gezdir, öbür illere bak.`],
    });
  };
}
