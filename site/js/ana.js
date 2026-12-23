/* global d3, topojson */
import * as h from "./hesap.js";
import { haritaKur, KOR } from "./harita.js";
import { havaGrafigi, ayGrafigi, iliskiGrafigi, elektrikGrafigi, suGrafigi, sogukGrafigi, tablo, ipucu, GAZ, ELEKTRIK } from "./grafikler.js";
import { faturaKur } from "./fatura.js";
import { kiyasKur } from "./kiyas.js";
import { buguKur } from "./bugu.js";
import { tahminKur } from "./tahmin.js";
import { dogumKur } from "./dogum.js";
import { apartmanKur } from "./apartman.js";
import { fenerKur } from "./fener.js";

const $ = (id) => document.getElementById(id);
const sorgu = matchMedia("(prefers-reduced-motion: reduce)");
const azHareket = () => sorgu.matches;
const oku = (yol) => fetch(yol).then((y) => { if (!y.ok) throw new Error(`${yol}: ${y.status}`); return y.json(); });
const HATA = "Veri yüklenemedi. Sayfayı yenileyip tekrar dene.";

const [ulke, illerTopo] = await Promise.all(["veri/iller.json", "veri/iller.topo.json"].map(oku))
  .catch((e) => { $("bildirim").textContent = HATA; throw e; });

const aylar = ulke.aylar, iller = ulke.iller, sz = ulke.sezon;
for (const i of iller) i.temiz = i.abone_basina.map((x, n) => (i.supheli.includes(n) ? null : x));
const enCok = d3.max(iller, (i) => d3.max(i.temiz)), enCokOrta = d3.max(ulke.ortanca);
const donem = `${h.ayAdi(aylar[0])} – ${h.ayAdi(aylar.at(-1))}`;
const tarihYaz = (t) => { const [y, a, g] = t.split("-"); return `${+g} ${h.AYLAR[a - 1]} ${y}`; };
const parca = (sinif, metin) => { const s = document.createElement("span"); s.className = sinif; s.textContent = metin; return s; };

// ---------- açılış: nefes alan harita ----------
let bugu = null, zeminSimdi = "#0b1b2a";
const acilis = $("acilis"), yazi = $("ay-yazi"), zaman = $("zaman"), oynat = $("oynat");
const harita = haritaKur($("harita"), illerTopo, {
  azHareket, metin: document.querySelector(".soru"), cizildi: () => bugu?.yenile(),
  tikla: (ad, mod) => adres(mod === "ulke" ? h.duzle(ad) : `${acik.slug}/${h.duzle(ad)}`),
  uzerine(e, ad, mod) {
    if (!ad || mod !== "ulke") { ipucu(e, null); return; }
    const i = iller.find((x) => x.ad === ad), n = +zaman.value, v = i.abone_basina[n];
    ipucu(e, `${ad}, ${h.ayAdi(aylar[n])}\n${v === null ? "veri yok" : `Abone başına ${h.sayi(v)} m³`}${i.supheli.includes(n) ? "\nKaynakta şüpheli" : ""}`);
  },
});
const zeminRengi = d3.scaleLinear([-2, 8, 17, 27], ["#06182a", "#0d2230", "#24292b", "#3d2d1f"]).clamp(true);
let konum = 0, oynuyor = !azHareket(), sonKare = 0, yazilanAy = -1;
const SURE = 1100; // bir ayın ekranda kalma süresi (ms)

zaman.max = aylar.length - 1;
$("nefes-donem").textContent = `Dönem: ${donem}.`;
$("nefes-ust").textContent = `${h.sayi(enCok)} m³`;

function aniCiz(p) {
  const i = Math.floor(p) % aylar.length, j = (i + 1) % aylar.length, t = d3.easeCubicInOut(p % 1);
  const kar = (d) => (d[i] === null || d[j] === null ? d[i] : d[i] + (d[j] - d[i]) * t);
  harita.isit(new Map(iller.map((o) => { const v = kar(o.temiz); return [o.ad, v === null ? null : v / enCok]; })));
  const isi = (kar(ulke.ortanca) ?? 0) / enCokOrta;
  acilis.style.setProperty("--zemin", zeminSimdi = zeminRengi(kar(ulke.sicaklik) ?? 12));
  yazi.style.fontVariationSettings = `"wdth" ${Math.round(52 + isi * 62)}, "wght" ${Math.round(180 + isi * 700)}`;
  im.setAttribute("x", i + 0.5 + (j ? t : 0) - 0.12);
  if (i === yazilanAy) return;
  yazilanAy = i;
  const o = ulke.ortanca[i], s = ulke.sicaklik[i];
  yazi.textContent = h.ayAdi(aylar[i]).split(" ")[0];
  $("nefes-ay").textContent = h.ayAdi(aylar[i]);
  $("nefes-deger").textContent = `${o === null ? "gaz verisi yok" : `illerin ortancası ${h.sayi(o)} m³`}${s === null ? "" : `, il merkezlerinin ortalaması ${h.sayi(s, 1)} °C`}`;
  zaman.value = i;
  zaman.setAttribute("aria-valuetext", `${h.ayAdi(aylar[i])}, ${$("nefes-deger").textContent}`);
}

const serit = d3.select("#serit").attr("viewBox", `0 0 ${aylar.length} 1`);
serit.selectAll("rect").data(ulke.ortanca.map((o) => (o ?? 0) / enCokOrta)).join("rect").attr("x", (_, i) => i + 0.12).attr("width", 0.76)
  .attr("y", (o) => 1 - o).attr("height", (o) => o)
  .attr("fill", (o) => d3.color(KOR((o * enCokOrta) / enCok)).formatHex());
const im = serit.append("rect").attr("width", 0.24).attr("y", 0).attr("height", 1).attr("fill", "#fff").node();

function dugmeYaz() {
  oynat.classList.toggle("durdu", !oynuyor);
  oynat.setAttribute("aria-label", oynuyor ? "Animasyonu durdur" : "Animasyonu oynat");
}
function dongu(t) {
  const gorunur = scrollY < innerHeight && !acilis.classList.contains("ilde");
  if (oynuyor && gorunur) {
    konum = (konum + Math.min(100, t - sonKare) / SURE) % aylar.length;
    aniCiz(konum);
  }
  sonKare = t;
  if (oynuyor) requestAnimationFrame(dongu);
}
oynat.addEventListener("click", () => { oynuyor = !oynuyor; dugmeYaz(); if (oynuyor) { sonKare = performance.now(); requestAnimationFrame(dongu); } });
zaman.addEventListener("input", () => { oynuyor = false; dugmeYaz(); konum = +zaman.value; aniCiz(konum); });

// Hareket kapalıysa en yüksek ayda sabit dur; açıksa son 24 ayın başından başla.
konum = azHareket() ? ulke.ortanca.indexOf(enCokOrta) : Math.max(0, aylar.length - 25);
aniCiz(konum);
dugmeYaz();
if (oynuyor) { sonKare = performance.now(); requestAnimationFrame(dongu); }

// Cam: yazı tipi gelmeden harfler ölçülmez. Düğme, silmek istemeyen ya da silemeyen içindir.
let camVar = true;
const cam = $("cam");
function camYaz() {
  const ulkede = !acilis.classList.contains("ilde");
  cam.hidden = !ulkede || !bugu;
  cam.textContent = camVar ? "Bütün camı sil" : "Camı yeniden buğula";
  if (ulkede) $("soru-alt").textContent = camVar && bugu ? "Camı sil, iline dokun." : "Haritada iline dokun ya da ilçeni yaz.";
  bugu?.ac(ulkede && camVar);
}
cam.addEventListener("click", () => { camVar = !camVar; camYaz(); });
document.fonts.load('750 60px "Anybody"').catch(() => {}).then(() => {
  bugu = buguKur($("bugu"), { harita: $("harita"), sahne: acilis, ust: document.querySelector(".soru"), baslik: $("soru-baslik"), alt: $("soru-alt"), azHareket, zemin: () => zeminSimdi });
  camYaz();
});

// ---------- yer seçimi ----------
const giris = $("yer"), liste = $("yer-liste");
const sirala = (a, b) => a.ad.localeCompare(b.ad, "tr") || a.alt.localeCompare(b.alt, "tr");
const ilYerleri = iller.map((i) => ({ ad: i.ad, alt: "il", ara: h.duzle(i.ad), git: i.slug })).sort(sirala);
const yerler = [...ilYerleri, ...iller.flatMap((i) => i.ilceler.map((a) => ({ ad: a, alt: i.ad, ara: h.duzle(a), git: `${i.slug}/${h.duzle(a)}` }))).sort(sirala)];
let bulunan = [], etkin = -1;

function listele() {
  const q = h.duzle(giris.value);
  bulunan = q ? yerler.filter((y) => y.ara.startsWith(q)).slice(0, 40) : ilYerleri;
  etkin = q && bulunan.length ? 0 : -1;
  liste.replaceChildren(...bulunan.map((y, i) => {
    const li = document.createElement("li"), s = document.createElement("span");
    li.id = `yer-${i}`; li.role = "option"; li.append(y.ad, s); s.textContent = y.alt;
    li.addEventListener("pointerdown", (e) => e.preventDefault());
    li.addEventListener("click", () => sec(i));
    return li;
  }));
  if (!bulunan.length) {
    const li = document.createElement("li");
    li.textContent = "Bu adla il ya da ilçe bulunamadı."; li.setAttribute("aria-disabled", "true"); li.role = "option";
    liste.append(li);
  }
  ac(true); isaretle();
}
function ac(d) { liste.hidden = !d; giris.setAttribute("aria-expanded", d); if (!d) giris.removeAttribute("aria-activedescendant"); }
function isaretle() {
  [...liste.children].forEach((li, i) => li.setAttribute("aria-selected", i === etkin));
  if (etkin >= 0) { giris.setAttribute("aria-activedescendant", `yer-${etkin}`); liste.children[etkin].scrollIntoView({ block: "nearest" }); }
}
function sec(i) {
  const y = bulunan[i];
  if (!y) return;
  ac(false); giris.value = ""; giris.blur(); adres(y.git);
}
giris.addEventListener("input", listele);
giris.addEventListener("focus", listele);
giris.addEventListener("blur", () => ac(false));
giris.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (liste.hidden) { listele(); return; }
    const n = bulunan.length; if (n) { etkin = etkin < 0 && e.key === "ArrowUp" ? n - 1 : (etkin + (e.key === "ArrowDown" ? 1 : -1) + n) % n; isaretle(); }
  } else if (e.key === "Enter") { e.preventDefault(); if (!liste.hidden && etkin >= 0) sec(etkin); }
  else if (e.key === "Escape") ac(false);
});

// Adres çubuğu durumu taşır: #ankara/cankaya paylaşılabilir, geri tuşu çalışır.
const adres = (a) => { if (location.hash === `#${a}`) uygula(); else location.hash = a; };
const inen = new Map(); // il -> veri ve ilçe sınırları; bir kez indirilir
function ilIndir(slug) {
  if (!inen.has(slug)) {
    const p = Promise.all([oku(`veri/il/${slug}.json`), oku(`veri/il/${slug}.topo.json`)]);
    p.catch(() => inen.delete(slug));
    inen.set(slug, p);
  }
  return inen.get(slug);
}
let acik = null, sira = 0;
async function uygula() {
  let yol = "";
  try { yol = decodeURIComponent(location.hash.slice(1)); } catch { /* bozuk bağlantı: ülke haritası açılır */ }
  const [slug, ilceSlug, kiyasSlug] = yol.split("/"), bu = ++sira;
  const il = iller.find((i) => i.slug === slug), ad = il && ilceSlug && il.ilceler.find((a) => h.duzle(a) === ilceSlug);
  $("bildirim").textContent = "";
  let veri = null, topo = null;
  if (il) {
    try { [veri, topo] = await ilIndir(slug); } catch (e) { if (bu === sira) $("bildirim").textContent = HATA; throw e; }
    if (bu !== sira) return; // bu arada başka yer seçildi
  }
  ipucu(null, null);
  acik = il ?? null;
  acilis.classList.toggle("ilde", !!il);
  $("secim").hidden = !il;
  $("hikayeye").hidden = !ad;
  $("hikaye").hidden = !ad;
  if (!il) {
    $("soru-baslik").textContent = "Sen neredesin?";
    harita.ulkeye();
  } else if (!ad) {
    $("soru-baslik").textContent = `${h.tamlayan(il.ad)} neresindesin?`;
    $("soru-alt").textContent = "İlçene dokun ya da adını yaz.";
    harita.ile(il.ad, topo);
  } else {
    const k = ilceyiYaz(veri, ad, slug);
    $("soru-baslik").textContent = ad;
    $("soru-alt").textContent = Math.abs(k.fark) < 0.05 ? "Bu kış şimdiye kadar geçen kışla aynı sıcaklıkta." : "Burada bu kış geçen kıştan daha mı soğuk? Tahminini hazırla, cevap aşağıda.";
    harita.ilceye(il.ad, topo, ad);
    kiyas({ slug, ilce: ad, veri, topo, kis: k }, kiyasSlug);
  }
  camYaz();
  document.title = `${ad ? `${ad}, ${il.ad} | ` : il ? `${il.ad} | ` : ""}Türkiye Enerji Haritası`;
}
const yukari = () => scrollTo({ top: 0, behavior: azHareket() ? "auto" : "smooth" });
$("hikayeye").addEventListener("click", () => $("hikaye").scrollIntoView({ behavior: azHareket() ? "auto" : "smooth" }));
$("geri").addEventListener("click", () => { location.hash = ""; });
$("degistir").addEventListener("click", () => { yukari(); location.hash = acik.slug; });

// ---------- 1. ilçenin havası ----------
let havaCiz = null, kuruluIl = null;
const fatura = faturaKur();
const kiyas = kiyasKur({ iller, ilIndir, sezon: sz, tarihYaz, azHareket, hata: () => { $("p-kiyas").textContent = HATA; } });
const [sinirlar] = Object.values(illerTopo.objects), komsuNo = topojson.neighbors(sinirlar.geometries);
const komsular = new Map(sinirlar.geometries.map((g, i) => [g.properties.il, komsuNo[i].map((n) => sinirlar.geometries[n].properties.il)]));
const dogum = dogumKur({ azHareket }), apartman = apartmanKur({ iller, komsular, aylar, azHareket }), fener = fenerKur({ iller, aylar, azHareket });
const farkMetni = (k) => `${h.sayi(Math.abs(k.fark), 1)} derece daha ${k.fark < 0 ? "soğuk" : "ılık"}`;

function ilceyiYaz(veri, ad, slug) {
  const i = veri.ilceler[ad], k = h.kisKiyasi(i.gunluk, sz);
  $("yer-adi").textContent = ad; $("yer-il").textContent = veri.il;
  if (Math.abs(k.fark) < 0.05) $("h-hava").textContent = `${h.bulunma(ad)} bu kış geçen kışla aynı sıcaklıkta.`;
  else $("h-hava").replaceChildren(`${h.bulunma(ad)} bu kış geçen kıştan `, parca(k.fark < 0 ? "soguk" : "kor", farkMetni(k)), ".");
  tahminKur($("b-hava"), `hava/${slug}/${ad}`, Math.abs(k.fark) < 0.05 ? null : {
    metin: `${h.bulunma(ad)} bu kış, geçen kışa göre nasıl gidiyor?`, secenek: [[-1, "Daha soğuk"], [1, "Daha ılık"]],
    sonuc: (t) => (t === null ? null : [Math.sign(k.fark) === t ? "Bildin." : "Ters köşe.", `${h.bulunma(ad)} bu kış ${farkMetni(k)}.`]),
  });
  const d = k.idgGecen >= 30 ? k.idgBu / k.idgGecen - 1 : null; // çok az ısıtma günü varken yüzde anlamsız
  const ihtiyac = d === null ? "" : ` Isıtma ihtiyacı (derece-gün) ${Math.abs(d) < 0.005 ? "neredeyse aynı" : `${h.yuzde(d)} daha ${d < 0 ? "az" : "fazla"}`}.`;
  $("p-hava").textContent = `1 Ekim'den bu yana ortalama ${h.sayi(k.ortBu, 2)} °C. Geçen yılın aynı günlerinde ${h.sayi(k.ortGecen, 2)} °C idi.${ihtiyac}`;
  $("k-hava").textContent = `Kaynak: Open-Meteo, ${ad} ilçe merkezi (${h.sayi(i.enlem, 2)}° K, ${h.sayi(i.boylam, 2)}° D). Dönem: ${tarihYaz(sz.bas)} – ${tarihYaz(sz.bit)} ve ${tarihYaz(sz.onceki_bas)} – ${tarihYaz(sz.onceki_bit)}. Çizgiler son 7 günün ortalaması.${k.n < k.cift.length ? ` ${k.cift.length - k.n} gün eksik.` : ""}`;
  const g = { ilce: ad, kiyas: k, bas: sz.onceki_bas };
  requestAnimationFrame(() => { if (havaCiz) havaCiz(g); else havaCiz = havaGrafigi($("g-hava"), g, azHareket); });
  const gun = (n) => { const t = new Date(Date.parse(sz.onceki_bas) + n * 864e5); return `${t.getUTCDate()} ${h.AYLAR[t.getUTCMonth()]}`; };
  tablo($("t-hava"), ["Gün", "Bu kış (°C)", "Geçen kış (°C)"], k.cift.map((c) => [gun(c.i), c.bu === null ? null : h.sayi(c.bu, 1), c.gecen === null ? null : h.sayi(c.gecen, 1)]));
  if (kuruluIl !== veri.il) { kuruluIl = veri.il; ilHikayesi(veri); }
  fatura(ad, i, veri.il, veri.gaz, veri.elektrik);
  return k;
}

// ---------- 2, 3, 5: il geneli bölümler (il değişince yeniden yazılır) ----------
let adimla = null, soguk = null;
const adimIzle = new IntersectionObserver((k) => { for (const q of k) if (q.isIntersecting) adimla?.(+q.target.dataset.adim); },
  { rootMargin: matchMedia("(max-width: 760px)").matches ? "-62% 0px -28% 0px" : "-45% 0px -45% 0px" });
document.querySelectorAll(".adim").forEach((a) => adimIzle.observe(a));
$("s-kaydir").addEventListener("input", () => soguk?.());

const SU_ADI = { Baraj: "baraj", Kuyu: "kuyu", Kaynak: "kaynak suyu", Akarsu: "akarsu", "Göl / Gölet / Deniz": "göl, gölet ya da deniz" };

// "Son 12 ay, geçen yıla göre" başlığı ve paragrafı; gaz ve elektrik ortak kullanır
function yilYaz(il, o) {
  const k = h.yilKiyasi(o.seri, o.deger), f = k.fark, y = (x) => h.milyon(x, o.birim), n = k.cift.length;
  const donem = `Dönem: ${h.ayAdi(h.ayKaydir(k.son12[0].ay, -12))} – ${h.ayAdi(k.son12.at(-1).ay)}.`;
  const disarida = k.disarida.length ? ` Hesaba katılmayan ay: ${k.disarida.map((g) => `${h.ayAdi(g.ay)} (${g.supheli ?? "veri yok"})`).join("; ")}.` : "";
  const ilce = " EPDK raporlarında ilçe düzeyinde tüketim olmadığı için bu bölüm bütün ili gösteriyor.";
  if (!n) {
    $(`h-${o.ek}`).textContent = `${il} için geçen yılla kıyaslanabilecek ay yok.`;
    $(`p-${o.ek}`).textContent = disarida + ilce;
    return { ...k, donem };
  }
  $(`h-${o.ek}`).replaceChildren(`${h.tamlayan(il)} evleri ${n === 12 ? "son 12 ayda" : `kıyaslanabilen ${n} ayda`} `, ...(Math.abs(f) < 0.0005 ? ["geçen yılki kadar"] : [parca(f > 0 ? "kor" : "soguk", `${h.yuzde(f, 1)} daha ${f > 0 ? "fazla" : "az"}`)]), ` ${o.fiil}.`);
  const son = k.son12.at(-1), ab = son.a[o.sayac] && son.b?.[o.sayac] ? son.a[o.sayac] / son.b[o.sayac] - 1 : 0;
  $(`p-${o.ek}`).textContent = `Toplam ${y(k.bu)}; bir yıl önceki aynı aylarda ${y(k.gecen)} idi. En büyük fark ${h.ayAdi(k.zirve.ay)} ayında: ${y(Math.abs(k.zirve.fark))} ${k.zirve.fark > 0 ? "fazla" : "az"}.`
    + (Math.abs(ab) >= 0.01 ? ` ${o.sayacAdi} sayısı ${ab * f > 0 ? "da" : "ise"} bir yılda ${h.yuzde(ab, 1)} ${ab > 0 ? "arttı" : "azaldı"}.` : "") + (o.fazladan?.(k) ?? "") + disarida + ilce;
  return { ...k, donem };
}

function ilHikayesi(veri) {
  const { il, gaz, elektrik, su } = veri, aylik = veri.merkez.aylik;
  document.querySelectorAll("[data-il]").forEach((e) => { e.textContent = il; });

  dogum(veri); apartman(il); fener(il);

  // --- aylık gaz ve aylık elektrik: aynı kurgu, ayrı kaynak
  const gazYil = yilYaz(il, { ek: "gaz", seri: gaz, deger: (g) => g.konut, birim: "Sm³", fiil: "gaz yaktı", sayac: "abone", sayacAdi: "Abone" });
  $("k-gaz").textContent = `Kaynak: EPDK aylık doğal gaz sektör raporları, ${il}, "Konutlar". ${gazYil.donem}`;
  const kat = h.gazKati(gazYil.son12.map((q) => q.a)), ayGaz = (g) => `${h.ayAdi(g.ay)} (${h.milyon(g.konut, "Sm³")})`;
  tahminKur($("b-gaz"), `gaz/${il}`, kat && {
    metin: `${il} evleri en çok gaz yaktıkları ayda, en az yaktıkları ayın kaç katını yaktı?`, kaydir: { az: 1, cok: 40, birim: (x) => `${x} kat` },
    sonuc: (t) => [`${h.sayi(kat.kat, 1)} kat`, `${t === null ? "" : `Sen ${t} kat dedin. ${h.isabet(t, kat.kat)} `}En çok ${ayGaz(kat.cok)}, en az ${ayGaz(kat.az)}.${kat.n < 12 ? ` Son 12 ayın şüpheli olmayan ${kat.n} ayına göre.` : " Son 12 aya göre."} Kaynak: EPDK, il geneli.`],
  });
  const not = (g) => (g.supheli ? `Şüpheli: ${g.supheli}` : g.hesap ? "Kaynakta il toplamı yok; şirket satırlarını topladık" : g.ilk ? `EPDK sonradan düzeltti; ilk yayımlanan ${h.sayi(g.ilk, 2)}` : "");
  const rapor = (g) => (g.rapor ? { url: g.rapor, ad: "EPDK raporu" } : null);
  tablo($("t-gaz"), ["Ay", "Konut tüketimi (Sm³)", "Kaynak", "Not"], gaz.toReversed().map((g) => [h.ayAdi(g.ay), g.konut === null ? null : h.sayi(g.konut, 2), rapor(g), not(g)]));
  const kwh = (e) => (e.mwh === null ? null : e.mwh * 1000), basina = (e) => (e.mwh === null || !e.tuketici ? null : kwh(e) / e.tuketici);
  const elkYil = yilYaz(il, { ek: "elektrik", seri: elektrik, deger: kwh, birim: "kWh", fiil: "elektrik kullandı", sayac: "tuketici", sayacAdi: "Mesken tüketicisi",
    fazladan: (k) => ` Tüketici başına ayda ortalama ${h.sayi(k.bu / d3.sum(k.cift, (c) => c.a.tuketici))} kWh düşüyor.` });
  $("k-elektrik").textContent = `Kaynak: EPDK elektrik piyasası aylık sektör raporları, ${il}, "Mesken", faturalanan tüketim. ${elkYil.donem}`;
  tablo($("t-elektrik"), ["Ay", "Mesken tüketimi (MWh)", "Tüketici başına (kWh)", "Kaynak", "Not"], elektrik.toReversed().map((e) => [h.ayAdi(e.ay), e.mwh === null ? null : h.sayi(e.mwh, 2), basina(e) === null ? null : h.sayi(basina(e), 1), rapor(e), not(e)]));

  // --- sıcaklık ve elektrik: her ilde aynı cümle doğru değil, eğri yalnızca ilişki güçlüyse var
  const ep = h.elektrikNoktalari(elektrik, aylik), ey = h.elektrikYorumu(ep), enAz = d3.least(ep, (q) => q.y), enFazla = d3.greatest(ep, (q) => q.y);
  $("h-elkhava").textContent = ey.guclu
    ? `${h.bulunma(il)} elektrik ${ey.soguk && ey.sicak ? "hem soğukta hem sıcakta" : ey.soguk ? "soğuk aylarda" : "sıcak aylarda"} artıyor.`
    : `${h.bulunma(il)} sıcaklık, elektriği tek başına açıklamıyor.`;
  $("p-elkhava").textContent = (ey.guclu
    ? `Eğrinin en düşük yeri ortalama ${h.sayi(ey.dip)} °C civarında: tüketici başına ayda yaklaşık ${h.sayi(ey.f(ey.dip))} kWh. Uyum (R²) ${h.sayi(ey.r2, 2)}.`
    : `Noktalar belirgin bir eğri oluşturmuyor (R² ${h.sayi(ey.r2, 2)}), bu yüzden eğri çizmedik.`)
    + ` En yüksek ay ${h.ayAdi(enFazla.ay)} (${h.sayi(enFazla.y)} kWh), en düşük ay ${h.ayAdi(enAz.ay)} (${h.sayi(enAz.y)} kWh).`;
  $("n-elkhava").hidden = !ey.guclu;
  $("k-elkhava").textContent = `Kaynak: elektrik EPDK (${il} il geneli, mesken tüketimi ÷ mesken tüketici sayısı), sıcaklık Open-Meteo (${il} il merkezi). Dönem: ${h.ayAdi(ep[0].ay)} – ${h.ayAdi(ep.at(-1).ay)}, ${ep.length} ay.${ep.length < elektrik.length ? ` ${elektrik.length - ep.length} ay eksik ya da şüpheli olduğu için yok.` : ""}`;
  tablo($("t-elkhava"), ["Ay", "Ortalama sıcaklık, önceki ayla (°C)", "Tüketici başına (kWh)"], ep.toReversed().map((q) => [h.ayAdi(q.ay), h.sayi(q.t, 1), h.sayi(q.y, 1)]));

  // --- su: yıllık ve iki yılda bir; konut ayrımı yok, bunu metin de söyler
  const sy = h.suYillari(su, ulke.su_turkiye), s1 = sy.at(-1), s0 = sy.at(-2), kay = su.at(-1), fark = s0?.litre ? s1.litre / s0.litre - 1 : null;
  $("h-su").replaceChildren(`${s1.yil} yılında ${h.bulunma(il)} kişi başına günde `, parca("su", `${h.sayi(s1.litre)} litre`), " su çekildi.");
  $("p-su").textContent = (s1.pay === null ? "" : `Bunun ${h.yuzde(s1.pay)} kadarı dağıtıldı. Kalan ${h.yuzde(1 - s1.pay)} sızıntı, kaçak ya da ölçülmeyen kullanım olabilir; TÜİK bu tabloda nedenini ayırmıyor. `)
    + `Türkiye ortalaması ${h.sayi(s1.turkiye)} litre.`
    + (fark === null ? "" : Math.abs(fark) < 0.005 ? ` ${s0.yil} yılıyla neredeyse aynı.` : ` ${s0.yil} yılına göre ${h.yuzde(fark)} ${fark > 0 ? "fazla" : "az"}.${Math.abs(fark) > 0.4 ? " Bu kadar büyük bir değişimin nedenini TÜİK açıklamıyor." : ""}`)
    + ` Suyun geldiği yer: ${Object.entries(kay.kaynak).filter(([, v]) => v / kay.cekilen >= 0.005).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${h.yuzde(v / kay.cekilen)} ${SU_ADI[k] ?? k}`).join(", ")}.`;
  tahminKur($("b-su"), `su/${il}`, s1.pay === null ? null : {
    metin: `${il} genelinde ${s1.yil} yılında şebekeye çekilen her 100 litre suyun kaç litresi dağıtıldı?`, kaydir: { az: 0, cok: 100, birim: (x) => `${x} litre` },
    sonuc: (t) => [`100 litrenin ${h.sayi(s1.pay * 100)} litresi`, `${t === null ? "" : `Sen ${t} litre dedin. ${h.isabet(t, s1.pay * 100)} `}Kaynak: TÜİK, ${s1.yil}, il geneli.`],
  });
  $("k-su").textContent = `Kaynak: TÜİK Su ve Atıksu İstatistikleri, ${il} il geneli, belediye şebekeleri. Dönem: ${sy.map((s) => s.yil).join(", ")}; her değer bütün bir yılın ortalaması. Kişi başına dağıtılan litreyi TÜİK'in iki miktarının oranından biz hesapladık.`;
  tablo($("t-su"), ["Yıl", "Kişi başı çekilen (litre/gün)", "Çekilen (bin m³)", "Dağıtılan (bin m³)", "Dağıtılan pay", "Türkiye, kişi başı (litre/gün)"],
    su.map((s, i) => [s.yil, s.litre === null ? null : h.sayi(s.litre, 1), s.cekilen === null ? null : h.sayi(s.cekilen), s.dagitilan === null ? null : h.sayi(s.dagitilan), sy[i].pay === null ? null : h.yuzde(sy[i].pay, 1), h.sayi(sy[i].turkiye, 1)]).reverse());

  // --- sıcaklık ve gaz
  const p = h.noktalar(gaz, aylik);
  const m = { ayni: h.regresyon(p, (q) => q.ayni), iki: h.regresyon(p, (q) => q.iki) };
  const sapma = (q) => q.y - m.ayni.taban - m.ayni.egim * q.ayni;
  const aykiri = d3.greatest(p, (q) => Math.abs(sapma(q))), once = p.find((q) => q.ay === h.ayKaydir(aykiri.ay, -1)), s = sapma(aykiri);
  const yon = (x) => `${h.yuzde(x)} ${x < 0 ? "azaldı" : "arttı"}`;
  $("p-aykiri").textContent = `${h.ayAdi(aykiri.ay)} ayında gaz, çizginin gösterdiğinden ${h.milyon(Math.abs(s) * 1e6)} ${s > 0 ? "fazla" : "az"}.`
    + (once?.ayni >= 60 ? ` Bir önceki aya göre ısıtma ihtiyacı ${yon(aykiri.ayni / once.ayni - 1)}, gaz ${yon(aykiri.y / once.y - 1)}.` : "");
  const gecikme = m.iki.r2 > m.ayni.r2 + 0.005, uyum = `Uyum (R²) ${h.sayi(m.ayni.r2, 2)} iken ${h.sayi(m.iki.r2, 2)} oluyor.`;
  $("h-gecikme").textContent = gecikme ? "Gaz, havayı geriden izliyor." : "Önceki ay burada pek bir şey eklemiyor.";
  $("p-gecikme").textContent = `Aynı ay yerine bu ayla önceki ayın ortalamasını koyunca ${gecikme ? "noktalar çizgiye yaklaşıyor" : "noktalar çizgiye belirgin biçimde yaklaşmıyor"}. ${uyum} Çizgiye göre 100 derece-günlük artış, il genelinde ayda yaklaşık ${h.milyon(m.iki.egim * 1e8)} fazla gazla birlikte görülüyor.`;
  $("n-gecikme").hidden = !gecikme;
  $("k-iliski").textContent = `Kaynak: gaz EPDK (${il} il geneli, konut), sıcaklık Open-Meteo (${il} il merkezi). Dönem: ${h.ayAdi(p[0].ay)} – ${h.ayAdi(p.at(-1).ay)}, ${p.length} ay.${p.length < gaz.length ? ` ${gaz.length - p.length} ay eksik ya da şüpheli olduğu için yok.` : ""}`;
  tablo($("t-iliski"), ["Ay", "Derece-gün", "Önceki ayla ortalama", "Gaz (milyon Sm³)"], p.toReversed().map((q) => [h.ayAdi(q.ay), h.sayi(q.ayni, 1), h.sayi(q.iki, 1), h.sayi(q.y, q.y < 10 ? 2 : 1)]));

  // --- daha soğuk olsaydı: yalnızca ilişki güçlüyse ve son kışın altı ayı da temizse
  const kis = h.sonKis(gaz), kisVar = kis && kis[0] >= sz.onceki_bas.slice(0, 7), guclu = m.iki.r2 >= 0.7;
  $("b-soguk").hidden = !(kisVar && guclu);
  $("n-tahmin").hidden = kisVar && guclu;
  if (!(kisVar && guclu)) {
    $("n-tahmin").textContent = `"Daha soğuk olsaydı" tahminini ${il} için göstermiyoruz: ${guclu ? "son kışın bazı ayları kaynakta eksik ya da şüpheli" : "sıcaklıkla gaz arasındaki ilişki burada yeterince güçlü değil"}.`;
    soguk = null;
  }
  let ciz = null, tavan = 0;
  const sen = (delta) => ({ ...h.senaryo({ gunluk: veri.merkez.gunluk, ilkGun: sz.onceki_bas, gaz, aylar: kis, model: m.iki, delta }), delta, tavan });
  if (kisVar && guclu) {
    tavan = d3.max(sen(-6).satir, (q) => q.gercek + q.ek);
    const zemin = d3.interpolateRgbBasis(["#a9c6d8", "#c5d7e1", "#dfe7ea", "#efe6d3"]), kaydir = $("s-kaydir");
    soguk = () => {
      const d = +kaydir.value, r = sen(d), ad = d === 0 ? "aynı" : `${h.sayi(Math.abs(d), d % 1 ? 1 : 0)} derece daha ${d < 0 ? "soğuk" : "ılık"}`;
      $("s-derece").textContent = ad;
      kaydir.setAttribute("aria-valuetext", ad);
      $("b-soguk").style.setProperty("--soguk-zemin", zemin((d + 6) / 9));
      $("s-sonuc").textContent = d === 0 ? "Kaydırıcıyı oynat, farkı gör." : `Tahminen ${h.yuzde(r.ek / r.gercek)} daha ${d < 0 ? "fazla" : "az"} gaz: ${h.milyon(Math.abs(r.ek) * 1e6)}.`;
      $("s-aciklama").textContent = `Bu bir tahmin, ölçüm değil. ${h.ayAdi(kis[0])} – ${h.ayAdi(kis[5])} arasında her gün bu kadar farklı olsaydı, gaz grafiğindeki çizgiye göre ne olurdu diye hesaplandı.${d === 0 ? "" : ` Çizginin eğimindeki belirsizlik ±${h.milyon(r.pay * 1e6)}.`} Yalıtım, fiyat, yeni abone ve alışkanlık değişimi hesaba katılmadı; büyük farklarda tahmin zayıflar.`;
      ciz?.(r);
    };
    soguk();
    $("k-soguk").textContent = `Kaynak: gerçekleşen tüketim EPDK (${il} il geneli, konut), sıcaklık Open-Meteo (${il} il merkezi). Dönem: ${h.ayAdi(kis[0])} – ${h.ayAdi(kis[5])}. Taralı kısım bizim tahminimiz.`;
  }

  requestAnimationFrame(() => {
    if (kuruluIl !== il) return;
    const cubuk = (son12, deger) => son12.map((q) => {
      const mil = (g) => (g && deger(g) !== null ? deger(g) / 1e6 : null);
      return { ay: q.ay, bu: mil(q.a), gecen: mil(q.b), buSupheli: q.a.supheli, gecenSupheli: q.b?.supheli };
    });
    ayGrafigi($("g-gaz"), cubuk(gazYil.son12, (g) => g.konut), GAZ, il, azHareket);
    ayGrafigi($("g-elektrik"), cubuk(elkYil.son12, kwh), ELEKTRIK, il, azHareket);
    elektrikGrafigi($("g-elkhava"), ep, ey, [enAz.ay, enFazla.ay], il, azHareket);
    suGrafigi($("g-su"), sy, il, azHareket);
    adimla = iliskiGrafigi($("g-iliski"), p, m, aykiri.ay, il, azHareket);
    if (soguk) ciz = sogukGrafigi($("g-soguk"), sen(+$("s-kaydir").value), il, azHareket);
  });
}

$("uretim").textContent = `Veriler ${tarihYaz(ulke.uretim)} tarihinde güncellendi. Son gaz verisi: ${h.ayAdi(aylar.at(-1))}, son elektrik verisi: ${h.ayAdi(ulke.elektrik_son)}, son su verisi: ${ulke.su_turkiye.at(-1).yil}.`;
addEventListener("hashchange", uygula);
uygula();
