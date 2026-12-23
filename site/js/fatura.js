// Fatura kıyası. Girilen değerler yalnızca bu sayfanın belleğinde durur; kaydedilmez, gönderilmez.
import { ayAdi, ayKaydir, bulunma, sayi, tamlayan, yuzde } from "./hesap.js";

const $ = (id) => document.getElementById(id);
const cevir = (s) => {
  const t = s.trim();
  if (!t) return null;
  // "1.234,5" ve "120.5" yazımlarının ikisi de kabul edilir
  const n = Number(t.includes(",") ? t.replaceAll(".", "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replaceAll(".", "") : t);
  return Number.isFinite(n) && n >= 0 && n < 100000 ? n : NaN;
};

// İki fatura türü: birim, il ortalamasının nasıl hesaplandığı ve kaynağı
export const TURLER = {
  gaz: { ad: "gaz", kapsam: "konut gazı", kaynak: "EPDK aylık doğal gaz sektör raporları, \"Konutlar\" ÷ toplam abone sayısı", birim: "m³", renk: "#c8401c", ornek: "örneğin 120", tuketim: (g) => g.konut, bolen: (g) => g.abone, bolenAdi: "abone",
    not: "Abone başına değer yaklaşıktır: EPDK il geneli konut tüketimi ÷ EPDK toplam abone sayısı. Abone sayısı konut dışını da içerir; merkezi ısıtmalı binalarda tek abonelik birçok daireyi kapsayabilir." },
  elektrik: { ad: "elektrik", kapsam: "mesken elektriği", kaynak: "EPDK elektrik piyasası aylık sektör raporları, \"Mesken\" ÷ mesken tüketici sayısı", birim: "kWh", renk: "#7a3fa6", ornek: "örneğin 180", tuketim: (e) => (e.mwh === null ? null : e.mwh * 1000), bolen: (e) => e.tuketici, bolenAdi: "tüketici",
    not: "Tüketici başına değer: EPDK il geneli mesken tüketimi ÷ EPDK mesken tüketici sayısı." },
};

function cubuklar(satirlar, birim) {
  const enCok = Math.max(...satirlar.map((s) => s.deger), 1), kutu = document.createElement("div");
  for (const s of satirlar) {
    const k = document.createElement("div"), ad = document.createElement("span"), d = document.createElement("div"), i = document.createElement("i"), v = document.createElement("strong");
    k.className = "kiyas-cubuk"; ad.textContent = s.ad; v.textContent = `${sayi(s.deger, s.deger % 1 ? 1 : 0)} ${birim}`;
    i.style.width = `${(s.deger / enCok) * 78}%`; i.style.background = s.renk;
    d.append(i, v); k.append(ad, d); kutu.append(k);
  }
  return kutu;
}
function kiyas(satirlar, metin, birim) {
  const k = document.createElement("div"), p = document.createElement("p");
  k.className = "kiyas"; p.className = "kiyas-metin"; p.textContent = metin;
  k.append(cubuklar(satirlar, birim), p);
  return k;
}
const yon = (o) => (Math.abs(o) < 0.005 ? "neredeyse aynı" : `${yuzde(o)} daha ${o > 0 ? "fazla" : "az"}`);

export function faturaKur() {
  const ay = $("f-ay"), bu = $("f-deger"), once = $("f-onceki"), sonuc = $("f-sonuc");
  let ilce = null, hava = null, il = null, seriler = null, seri = null, sonAy = null, tur = "gaz";
  const yazilan = { gaz: ["", ""], elektrik: ["", ""] };
  $("fatura-form").addEventListener("submit", (e) => e.preventDefault());

  function yaz() {
    const a = ay.value, o = ayKaydir(a, -1), x = cevir(bu.value), y = cevir(once.value), T = TURLER[tur];
    $("f-onceki-etiket").textContent = `Bir önceki fatura: ${ayAdi(o)} (${T.birim})`;
    $("f-hata").textContent = Number.isNaN(x) || Number.isNaN(y) ? "Sayı olarak yaz, örneğin 120 ya da 85,5." : "";
    if (x === null || Number.isNaN(x)) {
      const p = document.createElement("p"); p.className = "bos"; p.textContent = "Bir değer yazınca kıyas burada görünecek.";
      sonuc.replaceChildren(p); return;
    }
    const cikti = [];
    if (y) {
      const h1 = hava.aylik[a], h0 = hava.aylik[o], d = x / y - 1;
      let m = `Bir önceki faturana göre ${yon(d)}.`;
      if (tur === "elektrik" && h1?.tam && h0?.tam) m += ` Aynı iki ayda ${tamlayan(ilce)} ortalama sıcaklığı ${sayi(h1.ort, 1)} °C ve ${sayi(h0.ort, 1)} °C idi.`;
      else if (h1?.tam && h0?.tam && h0.idg > 30) m += ` Aynı iki ayda ${ilce} için ısıtma ihtiyacı ${yon(h1.idg / h0.idg - 1)}.`;
      cikti.push(kiyas([{ ad: ayAdi(a), deger: x, renk: T.renk }, { ad: ayAdi(o), deger: y, renk: "#7d8f99" }], m, T.birim));
    }
    const g = seri.find((q) => q.ay === a);
    if (g?.supheli) {
      const p = document.createElement("p");
      p.textContent = `${ayAdi(a)} için il ortalaması göstermiyoruz: EPDK'nın ${il} değeri şüpheli (${g.supheli}).`;
      cikti.push(p);
    } else if (g && T.tuketim(g) && T.bolen(g)) {
      const ort = T.tuketim(g) / T.bolen(g);
      cikti.push(kiyas([{ ad: "Sen", deger: x, renk: T.renk }, { ad: `${il}, ${T.bolenAdi} başına`, deger: ort, renk: "#12232e" }],
        `${bulunma(il)} ${T.bolenAdi} başına yaklaşık ${sayi(ort)} ${T.birim} düşüyor. Seninki ${yon(x / ort - 1)}.`, T.birim));
    } else {
      const p = document.createElement("p");
      p.textContent = `${ayAdi(a)} için il ortalaması yok. EPDK'nın yayımladığı son ay ${ayAdi(sonAy)}.`;
      cikti.push(p);
    }
    sonuc.replaceChildren(...cikti);
  }
  for (const e of [ay, bu, once]) e.addEventListener("input", yaz);
  const kaynakYaz = () => { $("k-fatura").textContent = `${TURLER[tur].not} Kaynak: EPDK, Open-Meteo. Dönem: ${ayAdi(seri[0].ay)} – ${ayAdi(sonAy)}.`; };
  function turSec(yeni) {
    yazilan[tur] = [bu.value, once.value]; tur = yeni; [bu.value, once.value] = yazilan[tur];
    seri = seriler[tur]; sonAy = seri.at(-1).ay; bu.placeholder = TURLER[tur].ornek;
    $("f-deger-etiket").textContent = `Bu faturadaki tüketim (${TURLER[tur].birim})`;
    kaynakYaz(); yaz();
  }
  document.querySelectorAll("[name=f-tur]").forEach((r) => r.addEventListener("change", () => turSec(r.value)));

  return (ad, veri, yeniIl, gaz, elektrik) => {
    ilce = ad; hava = veri; il = yeniIl; seriler = { gaz, elektrik }; seri = seriler[tur]; sonAy = seri.at(-1).ay; kaynakYaz();
    const secili = ay.value, aylar = Object.keys(veri.aylik).filter((a) => veri.aylik[a].tam).toReversed();
    ay.replaceChildren(...aylar.map((a) => new Option(ayAdi(a), a)));
    ay.value = aylar.includes(secili) ? secili : aylar.includes(sonAy) ? sonAy : aylar[0];
    yaz();
  };
}
