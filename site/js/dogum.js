// Doğduğun kış: 1940'tan beri her kış, saçaktan sarkan bir buz. Buz uzadıkça kış soğuk.
// Doğum yılı yalnızca sayfa açıkken bellekte durur; kaydedilmez, gönderilmez.
/* global d3 */
import * as h from "./hesap.js";
import { ipucu, kur, tablo, tuval } from "./grafikler.js";

const $ = (id) => document.getElementById(id);
const derece = (t) => `${h.sayi(t, 1).replace(/^-(?=0,0$)/, "").replace("-", "−")}\u00a0°C`;

export function dogumKur({ azHareket }) {
  let v = null, yil = null, acildi = false, ciz = null, damla = null;
  const giris = $("d-yil"), hata = $("d-hata"), kutu = $("g-dogum");

  function sarkit(x, g, boy, i) { // ucu tam değerin üstünde; yanları el yapımı gibi hafif eğri
    const e = Math.sin(i * 12.9898) * g * 0.12, o = x + g / 2;
    return `M${x},0C${x + g * 0.16 + e},${boy * 0.45} ${o - g * 0.1},${boy * 0.72} ${o},${boy}C${o + g * 0.1},${boy * 0.72} ${x + g * 0.84 + e},${boy * 0.45} ${x + g},0Z`;
  }

  function grafik(canli) {
    ciz = null; damla?.stop(); damla = null;
    const { ort, ilk } = v.kislar, k = h.kisKarnesi(ort, ilk, yil), kislar = ort.map((t, i) => ({ yil: ilk + i, t, i })).filter((q) => q.t !== null);
    kur(kutu, (kok, G, uzat) => {
      const dar = G < 600, m = { u: 34, a: 46, s: dar ? 34 : 48 }, Y = dar ? 400 : 540;
      const x = d3.scaleBand(kislar.map((q) => q.yil), [m.s, G]).paddingInner(0.08), g = x.bandwidth();
      const [en0, en1] = d3.extent(kislar, (q) => q.t), y = d3.scaleLinear([Math.ceil(en1 + 0.2), en0], [0, Y - m.u - m.a]);
      const svg = tuval(kok, G, Y, `${v.il}: ${h.kisAdi(ilk)} kışından bu yana her kışın ortalama sıcaklığı. En soğuk ${h.kisAdi(k.soguk.yil)}, en ılık ${h.kisAdi(k.ilik.yil)}.`);
      const tanim = svg.append("defs"), gecis = (id, d) => { const q = tanim.append("linearGradient").attr("id", id).attr("gradientUnits", "userSpaceOnUse").attr("x1", 0).attr("x2", 0).attr("y1", 0).attr("y2", Y - m.u - m.a); d.forEach(([o, r, s]) => q.append("stop").attr("offset", o).attr("stop-color", r).attr("stop-opacity", s)); };
      gecis("buz", [[0, "#f3fbff", 0.95], [0.5, "#a9d3ea", 0.85], [1, "#5fa3cc", 0.8]]); gecis("buz-eski", [[0, "#cfe3ee", 0.42], [1, "#6d9db8", 0.3]]); gecis("buz-kor", [[0, "#ffe2ad", 1], [0.5, "#ff9a3d", 1], [1, "#e4551f", 1]]);
      const ic = svg.append("g").attr("transform", `translate(0,${m.u})`);
      for (const t of y.ticks(dar ? 4 : 6)) {
        ic.append("line").attr("class", "izgara").attr("x1", m.s).attr("x2", G).attr("y1", y(t)).attr("y2", y(t));
        ic.append("text").attr("x", m.s - 8).attr("y", y(t)).attr("dy", y(t) < 8 ? "1em" : ".35em").attr("text-anchor", "end").text(`${h.sayi(t).replace(/^-(?=0$)/, "").replace("-", "−")}°`);
      }
      for (const q of kislar) if (q.yil % (dar ? 20 : 10) === 0) svg.append("text").attr("x", x(q.yil) + g / 2).attr("y", 14).attr("text-anchor", "middle").text(q.yil);
      const buzlar = ic.append("g").selectAll("path").data(kislar).join("path").attr("d", (q) => sarkit(x(q.yil), g, y(q.t), q.i))
        .attr("stroke-width", dar ? 0.9 : 0).attr("stroke", (q) => (q.yil === yil ? "#ff9a3d" : yil && q.yil < yil ? "rgba(160,200,222,.35)" : "#a9d3ea"))
        .attr("fill", (q) => `url(#${q.yil === yil ? "buz-kor" : yil && q.yil < yil ? "buz-eski" : "buz"})`);
      svg.append("path").attr("class", "sacak").attr("d", `M${m.s - 10},${m.u + 3}${d3.range(m.s - 10, G + 10, 26).map((a, i) => `q13,${i % 3 ? 9 : 14} 26,0`).join("")}V${m.u - 9}Q${G / 2},${m.u - 15} ${m.s - 10},${m.u - 9}Z`);
      const ust = ic.append("g"), son = x(k.son) + g, bas = x(k.son10Bas);
      ust.append("line").attr("class", "son10").attr("x1", bas - 4).attr("x2", son).attr("y1", y(k.son10)).attr("y2", y(k.son10));
      const yaz = (sinif, X, Yy, ad, uc) => ust.append("text").attr("class", sinif).attr("x", X).attr("y", Yy).attr("text-anchor", uc).text(ad);
      if (yil && k.t !== null) {
        const o = x(yil) + g / 2, uc = o < m.s + 80 ? "start" : o > G - 80 ? "end" : "middle", X = uc === "middle" ? o : uc === "start" ? Math.max(m.s, o - 6) : Math.min(G, o + 6);
        if (o + 4 < G) ust.append("line").attr("class", "dogum-cizgi").attr("x1", o).attr("x2", G).attr("y1", y(k.t)).attr("y2", y(k.t));
        yaz("dogum-ad", X, y(k.t) + 22, `${h.kisAdi(yil)}: ${derece(k.t)}`, uc);
      }
      if (uzat) {
        ust.attr("opacity", 0).transition().delay(kislar.length * 17 + 500).duration(500).attr("opacity", 1);
        buzlar.attr("transform", "scale(1,0)").transition().delay((q) => (q.yil === yil ? kislar.length * 17 : q.i * 17)).duration((q) => (q.yil === yil ? 900 : 620)).ease(d3.easeCubicOut).attr("transform", "scale(1,1)");
      }
      ic.append("rect").attr("x", m.s).attr("width", G - m.s).attr("y", -m.u).attr("height", Y).attr("fill", "transparent").style("cursor", "pointer").style("touch-action", "pan-y")
        .on("pointermove pointerdown", (e) => { const q = yakin(e); ipucu(e, `${h.kisAdi(q.yil)} kışı\n${derece(q.t)}`); buzlar.attr("opacity", (z) => (z === q ? 1 : 0.55)); })
        .on("pointerleave", (e) => { ipucu(e, null); buzlar.attr("opacity", 1); })
        .on("click", (e) => { giris.value = yakin(e).yil; goster(+giris.value, false); });
      const yakin = (e) => { const X = d3.pointer(e, svg.node())[0]; return d3.least(kislar, (q) => Math.abs(x(q.yil) + g / 2 - X)); };
      // Eriyen damlalar yalnızca süs
      ciz = () => {
        const q = kislar[Math.floor(Math.random() * kislar.length)], X = x(q.yil) + g / 2;
        ic.append("circle").attr("class", "damla").attr("cx", X).attr("cy", y(q.t)).attr("r", dar ? 1.6 : 2.4).attr("fill", q.yil === yil ? "#ff9a3d" : "#bfe0f2")
          .transition().duration(900 + Math.random() * 500).ease(d3.easeQuadIn).attr("cy", Y - m.u).attr("opacity", 0).remove();
      };
    }, () => azHareket() || !canli); // canlıysa buzlar, grafik ekrana girince uzar
    if (acildi && !azHareket()) damla = d3.interval(() => { const r = kutu.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight && !document.hidden) ciz?.(); }, 520, d3.now() + 1800);
  }

  function metin() {
    const { ort, ilk } = v.kislar, k = h.kisKarnesi(ort, ilk, yil), yer = h.bulunma(v.il);
    $("k-dogum").textContent = `Kaynak: Open-Meteo, ERA5 yeniden analizi (Copernicus/ECMWF), ${v.il} il merkezi. Dönem: Ekim ${ilk - 1} – Mart ${k.son}, her kış 1 Ekim – 31 Mart ortalaması. Model verisidir; eski yıllarda ölçüm az olduğu için o yıllar daha belirsiz. Kesik çizgi son 10 kışın ortalaması.`;
    tablo($("t-dogum"), ["Kış", "Ortalama (°C)"], ort.map((t, i) => [h.kisAdi(ilk + i), t === null ? null : h.sayi(t, 2)]).reverse());
    const kutup = `En soğuk kış ${h.kisAdi(k.soguk.yil)} (${derece(k.soguk.t)}), en ılık kış ${h.kisAdi(k.ilik.yil)} (${derece(k.ilik.t)}).`;
    let buyuk, alt;
    if (!yil) { buyuk = `En soğuğu ${h.kisAdi(k.soguk.yil)}`; alt = `${yer} ${k.n} kışın ${kutup[0].toLocaleLowerCase("tr")}${kutup.slice(1)}`; }
    else if (k.t === null) { buyuk = "Bu kışın verisi yok"; alt = kutup; }
    else {
      const f = Math.abs(k.fark), sogukMu = k.sogukSira <= k.ilikSira, s = sogukMu ? k.sogukSira : k.ilikSira, tur = sogukMu ? "soğuk" : "ılık";
      buyuk = f < 0.05 ? "Bugünkü kışlarla aynı" : `${h.sayi(f, 1)} derece daha ${k.fark < 0 ? "soğuktu" : "ılıktı"}`;
      const sonra = !k.sonraki ? "" : k.sogukSira > k.n / 2 ? "" : !k.sonraSoguk.length ? " Sen doğduktan sonra bu kadar soğuk bir kış hiç olmadı."
        : ` Sen doğduktan sonra bu kadar soğuk ${k.sonraSoguk.length === 1 ? `tek bir kış oldu: ${h.kisAdi(k.sonraSoguk[0])}` : `${k.sonraSoguk.length} kış daha oldu, sonuncusu ${h.kisAdi(k.sonraSoguk.at(-1))}`}.`;
      alt = `${h.kisAdi(yil)} kışı ${yer} ortalama ${derece(k.t)} geçti; son 10 kışın ortalaması ${derece(k.son10)}. ${k.n} kışın en ${tur} ${s === 1 ? "olanı" : `${s}. kışı`}.${sonra}`;
    }
    const b = document.createElement("strong"), p = document.createElement("p"); b.textContent = buyuk; p.textContent = alt;
    $("d-sonuc").replaceChildren(b, p);
  }

  function goster(y, canli = true) {
    yil = y; hata.textContent = ""; const ilkKez = !acildi; acildi = true;
    $("f-dogum").classList.remove("ortulu"); $("f-dogum").inert = false;
    metin(); grafik(canli || ilkKez);
  }

  $("d-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const y = /^\d{4}$/.test(giris.value.trim()) ? +giris.value : NaN, { ilk, ort } = v.kislar, son = ilk + ort.length - 1;
    if (y >= ilk && y <= son) { goster(y); if (matchMedia("(max-width: 760px)").matches) giris.blur(); return; }
    hata.textContent = Number.isNaN(y) ? "Dört haneli yıl yaz, örneğin 1990." : y < ilk ? `Veri Ekim ${ilk - 1}'ta başlıyor. ${ilk} ya da sonrasını yaz.` : `Biten son kış ${h.kisAdi(son)}. ${son} ya da öncesini yaz.`;
  });
  $("d-gec").addEventListener("click", () => { giris.value = ""; goster(null); });

  /** İl değişince: yazılmış yıl kalır, buzlar yeni ile göre yeniden uzar. */
  return (veri) => {
    v = veri; $("h-dogum").textContent = `Sen doğduğunda ${v.il} nasıl bir kış geçiriyordu?`;
    if (acildi) { metin(); grafik(true); }
    else { $("f-dogum").classList.add("ortulu"); $("f-dogum").inert = true; metin(); $("d-sonuc").replaceChildren(); grafik(false); }
  };
}
