// İki il kıyası ve paylaşım kartı. Fatura bölümüne yazılan değerler buraya hiç gelmez.
import * as h from "./hesap.js";
import { TURLER } from "./fatura.js";
import { aynaGrafigi, tablo } from "./grafikler.js";
import { kartCiz } from "./kart.js";

const $ = (id) => document.getElementById(id);
const basina = (tur) => (g) => { const t = TURLER[tur].tuketim(g), b = TURLER[tur].bolen(g); return t === null || !b ? null : t / b; };
const sureYaz = (n) => (n === 12 ? "son 12 ayda" : `kıyaslanabilen ${n} ayda`);

// [metin, renk sınıfı] parçaları: sayfa başlığı ve kart aynı cümleyi kullanır
function baslik(a, b, k, T) {
  const bas = `${h.bulunma(a)} ${T.bolenAdi} başına ${T.ad} tüketimi ${h.bulunma(b)}`;
  if (!k.n) return [[`${a} ile ${b} için kıyaslanabilecek ay yok.`]];
  if (Math.abs(k.fark) < 0.005) return [[`${bas}kiyle neredeyse aynı.`]];
  return [[`${bas}kinden`], [`${h.yuzde(k.fark)} daha ${k.fark > 0 ? "fazla" : "az"}.`, k.fark > 0 ? "kor" : "soguk"]];
}

export function kiyasKur({ iller, ilIndir, sezon, tarihYaz, azHareket, hata }) {
  const sec = $("k-il"), tuval = $("kart"), durum = $("kart-durum"), paylas = $("kart-paylas");
  let ben = null, diger = null, tur = "gaz", kartTuru = "ilce", sira = 0, dosya = null, son = null;
  sec.replaceChildren(...[...iller].sort((a, b) => a.ad.localeCompare(b.ad, "tr")).map((i) => new Option(i.ad, i.slug)));
  const adres = () => `#${ben.slug}/${h.duzle(ben.ilce)}/${diger}`;

  async function yaz() {
    const bu = ++sira;
    let v2, topo2;
    try { [v2, topo2] = await ilIndir(diger); } catch { if (bu === sira) hata(); return; }
    if (bu !== sira) return;
    const T = TURLER[tur], v1 = ben.veri, k = h.ilKiyasi(v1[tur], v2[tur], basina(tur)), a = v1.il, b = v2.il;
    son = { k, T, v2, topo2, parcalar: baslik(a, b, k, T) };
    $("h-kiyas").replaceChildren(...son.parcalar.flatMap(([m, r]) => { const s = document.createElement("span"); s.textContent = m; if (r) s.className = r; return [s, " "]; }));
    const cift = k.satir.filter((s) => s.gecer), hava = (v, f) => cift.map((s) => v.merkez.aylik[s.ay]).reduce((t, q) => (t === null || !q?.tam ? null : t + q[f]), 0);
    const alan = tur === "gaz" ? "idg" : "ort", h1 = hava(v1, alan), h2 = hava(v2, alan);
    const havaYaz = !k.n || h1 === null || h2 === null ? "" : tur === "gaz"
      ? ` Aynı aylarda ısıtma ihtiyacı ${h.bulunma(a)} ${h.sayi(h1)}, ${h.bulunma(b)} ${h.sayi(h2)} derece-gün.`
      : ` Aynı aylarda ortalama sıcaklık ${h.bulunma(a)} ${h.sayi(h1 / k.n, 1)} °C, ${h.bulunma(b)} ${h.sayi(h2 / k.n, 1)} °C.`;
    const disari = k.satir.filter((s) => !s.gecer).map((s) => `${h.ayAdi(s.ay)} (${[[a, s.a, s.aSupheli], [b, s.b, s.bSupheli]].filter(([, x, q]) => x === null || q).map(([ad, , q]) => `${ad}: ${q ?? "veri yok"}`).join(", ")})`);
    const sure = sureYaz(k.n);
    $("p-kiyas").textContent = (k.n ? `${sure[0].toLocaleUpperCase("tr")}${sure.slice(1)} ${T.bolenAdi} başına toplam ${h.bulunma(a)} yaklaşık ${h.sayi(k.a)} ${T.birim}, ${h.bulunma(b)} ${h.sayi(k.b)} ${T.birim}.` : "")
      + havaYaz + (disari.length ? ` Hesaba katılmayan ay: ${disari.join("; ")}.` : "");
    $("n-kiyas").hidden = tur !== "gaz";
    const donem = `Dönem: ${h.ayAdi(k.satir[0].ay)} – ${h.ayAdi(k.satir.at(-1).ay)}.`;
    $("k-kiyas").textContent = `Kaynak: ${T.kaynak}, ${a} ve ${b} il geneli; sıcaklık Open-Meteo, il merkezleri. ${donem}`;
    const not = (s) => [s.aSupheli && `${a} şüpheli: ${s.aSupheli}`, s.bSupheli && `${b} şüpheli: ${s.bSupheli}`].filter(Boolean).join("; ");
    tablo($("t-kiyas"), ["Ay", `${a} (${T.birim})`, `${b} (${T.birim})`, "Not"], k.satir.toReversed().map((s) => [h.ayAdi(s.ay), s.a === null ? null : h.sayi(s.a, 1), s.b === null ? null : h.sayi(s.b, 1), not(s)]));
    requestAnimationFrame(() => { if (bu === sira) aynaGrafigi($("g-kiyas"), k.satir, { a, b, renk: T.renk, birim: T.birim, basina: `${T.bolenAdi} başına` }, azHareket); });
    await kart(bu);
  }

  async function kart(bu) {
    const v = ben.veri, { k, T, v2, topo2, parcalar } = son, iki = kartTuru === "iki" && k.n > 0;
    const sinir = "Sınırlar: geoBoundaries, © OpenStreetMap katkıcıları.";
    const yil = (seri, t) => { const y = h.yilKiyasi(seri, TURLER[t].tuketim); return { f: y.fark, n: y.cift.length }; };
    const veri = iki
      ? { tur: "iki", parcalar, renk: T.renk, iller: [{ ad: v.il, topo: ben.topo, deger: k.a }, { ad: v2.il, topo: topo2, deger: k.b }].map((i) => ({ ...i, yazi: `${h.sayi(i.deger)} ${T.birim}` })),
        alt: `${T.bolenAdi} başına, ${k.n === 12 ? "son 12 ay" : `kıyaslanabilen ${k.n} ay`}`,
        dip: `İl geneli ${T.kapsam}, yaklaşık. Şekillerin yüksekliği tüketimle orantılı. Dönem: ${h.ayAdi(k.satir[0].ay)} – ${h.ayAdi(k.satir.at(-1).ay)}. Kaynak: EPDK. ${sinir}` }
      : { tur: "ilce", topo: ben.topo, ilce: ben.ilce, soguk: ben.kis.fark < 0,
        parcalar: Math.abs(ben.kis.fark) < 0.05 ? [[`${h.bulunma(ben.ilce)} bu kış geçen kışla aynı sıcaklıkta.`]]
          : [[`${h.bulunma(ben.ilce)} bu kış geçen kıştan`], [`${h.sayi(Math.abs(ben.kis.fark), 1)} derece daha ${ben.kis.fark < 0 ? "soğuk" : "ılık"}.`, ben.kis.fark < 0 ? "soguk" : "kor"]],
        yillar: [["gaz", "gaz"], ["elektrik", "elektrik"]].map(([t, ad]) => ({ ad: `${h.tamlayan(v.il)} evlerinde ${ad}`, ...yil(v[t], t) }))
          .map((y) => ({ ad: y.ad, artti: y.f > 0, yazi: !y.n ? "kıyas yok" : Math.abs(y.f) < 0.0005 ? "aynı" : `${h.yuzde(y.f, 1)} ${y.f > 0 ? "fazla" : "az"}`, alt: !y.n ? "" : `${y.n === 12 ? "son 12 ay" : `kıyaslanabilen ${y.n} ay`}, geçen yıla göre` })),
        dip: `Sıcaklık: ilçe merkezi, ${tarihYaz(sezon.bas)} – ${tarihYaz(sezon.bit)}, bir yıl önceki aynı günlerle. Gaz (${h.ayAdi(v.gaz.at(-1).ay)} ayına kadar) ve elektrik (${h.ayAdi(v.elektrik.at(-1).ay)} ayına kadar): il geneli konut. Kaynak: Open-Meteo, EPDK. ${sinir}` };
    dosya = null; durum.textContent = "";
    await kartCiz(tuval, veri);
    if (bu !== sira) return;
    tuval.setAttribute("aria-label", `Paylaşım kartı: ${veri.parcalar.map(([m]) => m).join(" ")}`);
    const ad = `enerji-haritasi-${iki ? `${ben.slug}-${diger}-${tur}` : `${ben.slug}-${h.duzle(ben.ilce)}`}.png`;
    const blob = await new Promise((r) => tuval.toBlob(r, "image/png"));
    if (bu !== sira) return;
    dosya = new File([blob], ad, { type: "image/png" });
    paylas.hidden = !navigator.canShare?.({ files: [dosya] });
  }

  sec.addEventListener("change", () => { diger = sec.value; history.replaceState(null, "", adres()); yaz(); });
  document.querySelectorAll("[name=k-tur]").forEach((r) => r.addEventListener("change", () => { tur = r.value; yaz(); }));
  document.querySelectorAll("[name=k-kart]").forEach((r) => r.addEventListener("change", () => { kartTuru = r.value; if (son) kart(++sira); }));
  $("kart-indir").addEventListener("click", () => {
    if (!dosya) return;
    const a = document.createElement("a"), u = URL.createObjectURL(dosya);
    a.href = u; a.download = dosya.name; a.click();
    setTimeout(() => URL.revokeObjectURL(u), 10000);
    durum.textContent = "Kart indirildi.";
  });
  paylas.addEventListener("click", async () => {
    try { if (dosya) await navigator.share({ files: [dosya], title: "Türkiye Enerji Haritası" }); } catch (e) { if (e.name !== "AbortError") durum.textContent = "Paylaşılamadı. Kartı indirip gönderebilirsin."; }
  });
  $("kart-baglanti").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(new URL(adres(), location.href).href); durum.textContent = "Bağlantı kopyalandı."; } catch { durum.textContent = "Kopyalanamadı. Adres çubuğundaki bağlantıyı kullan."; }
  });

  /** yer: { slug, ilce, veri, topo, kis }, istenen: adres çubuğundaki ikinci il (varsa) */
  return (yer, istenen) => {
    ben = yer; son = null;
    if (iller.some((i) => i.slug === istenen)) diger = istenen;
    if (!diger || diger === ben.slug) diger = ben.slug === "istanbul" ? "ankara" : "istanbul";
    for (const o of sec.options) o.disabled = o.value === ben.slug;
    sec.value = diger;
    yaz();
  };
}
