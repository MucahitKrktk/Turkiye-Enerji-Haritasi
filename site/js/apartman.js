// İl sırası: 81 il, 9 katlı bir apartman. İlk pencere abone başına en çok gaz yakan il.
/* global d3 */
import * as h from "./hesap.js";
import { ipucu, tablo } from "./grafikler.js";
import { KOR } from "./harita.js";

const $ = (id) => document.getElementById(id), SVG = "http://www.w3.org/2000/svg";
const m3 = (i) => `${h.sayi(i.son_yil.gaz)}\u00a0m³`;

export function apartmanKur({ iller, komsular, aylar, azHareket }) {
  const { sirali, disarida } = h.ilSirasi(iller), n = sirali.length, [enAz, enCok] = d3.extent(sirali, (i) => i.son_yil.gaz);
  const parlak = d3.scaleLinear([enAz, enCok], [0.3, 1]), kutu = $("g-sira"), kaydir = $("a-kaydir"), deger = $("a-deger"), sonuc = $("a-sonuc");
  const verilen = new Map(); // il -> tahmin edilen pencere ya da null (geçildi); yalnızca bellekte
  let il = null, secilen = null, acik = false;
  const pencereler = [...sirali, ...disarida].map((i, s) => {
    const p = document.createElement("span"); p.className = "pencere"; p.dataset.no = s;
    if (s >= n) p.classList.add("perde");
    else p.style.setProperty("--isik", KOR(parlak(i.son_yil.gaz)));
    kutu.append(p); return p;
  });
  kaydir.max = n;
  const donem = `${h.ayAdi(aylar.at(-12))} – ${h.ayAdi(aylar.at(-1))}`;
  $("k-sira").textContent = `Kaynak: EPDK aylık doğal gaz sektör raporları, il geneli "Konutlar" tüketimi ÷ abone sayısı. Dönem: ${donem}, 12 ayın toplamı. Pencere ne kadar parlaksa abone başına o kadar çok gaz yakılmış.${disarida.length ? ` Perdesi kapalı ${disarida.length} il sırada yok, çünkü bu 12 ayda şüpheli ya da eksik değerleri var: ${disarida.map((i) => i.ad).sort((a, b) => a.localeCompare(b, "tr")).join(", ")}.` : ""}`;
  tablo($("t-sira"), ["Sıra", "İl", "Abone başına, 12 ay (m³)"], [...sirali.map((i, s) => [s + 1, i.ad, h.sayi(i.son_yil.gaz, 1)]), ...disarida.map((i) => ["–", i.ad, "şüpheli ya da eksik ay var"])]);

  function insan() { // pencerede el sallayan kişi: yalnızca senin ilinde
    const s = document.createElementNS(SVG, "svg"); s.setAttribute("viewBox", "0 0 40 40"); s.setAttribute("aria-hidden", "true");
    for (const [d, sinif] of [["M20 13a6 6 0 1 1 .01 0ZM8 40c0-14 5-21 12-21s12 7 12 21Z", ""], ["M27 24L34 13", "kol"]]) { const y = document.createElementNS(SVG, "path"); y.setAttribute("d", d); if (sinif) y.setAttribute("class", sinif); s.append(y); }
    return s;
  }
  function sec(no) {
    secilen = no; pencereler.forEach((p, s) => p.classList.toggle("secilen", s === no - 1));
    kaydir.value = no; kaydir.setAttribute("aria-valuetext", `${no}. pencere`); deger.textContent = `${no}. pencere`;
  }
  function goster(tahmin, canli) {
    acik = true; verilen.set(il.ad, tahmin);
    const s = sirali.indexOf(il), yakin = new Set(komsular.get(il.ad));
    $("a-form").hidden = true; kutu.classList.add("yandi");
    pencereler.forEach((p, i) => { // ışıklar son sıradan ilk sıraya doğru yanar
      p.style.transitionDelay = canli && !azHareket() && i < n ? `${(n - 1 - i) * 24}ms` : "0ms";
      p.classList.toggle("secilen", tahmin !== null && i === tahmin - 1);
    });
    // Senin pencerene sıra en son gelir; bu arada il değiştiyse işaretlenmez
    const gecikme = canli && !azHareket() ? n * 24 + 300 : 0, bu = il;
    const isaretle = () => {
      if (!acik || il !== bu) return;
      pencereler.forEach((p, i) => {
        p.style.transitionDelay = "0ms"; p.replaceChildren();
        p.classList.toggle("sen", i === s); p.classList.toggle("komsu", i < n && yakin.has(sirali[i].ad)); if (i === s) p.append(insan());
      });
      $("a-anahtar").hidden = s < 0;
    };
    if (gecikme) setTimeout(isaretle, gecikme); else isaretle();
    // Telefonda düğme apartmanın altında: ışıklar yanarken apartman görünsün
    if (canli && kutu.getBoundingClientRect().top < 40) kutu.scrollIntoView({ block: "center", behavior: azHareket() ? "auto" : "smooth" });
    const b = document.createElement("strong"), a = document.createElement("p"), parca = [];
    if (s < 0) { b.textContent = "Perdesi kapalı"; parca.push(`${il.ad} sıralamada yok: son 12 ayın en az birinde EPDK değeri şüpheli ya da eksik. Tahminle doldurmadık.`); }
    else {
      b.textContent = `${n} il içinde ${s + 1}.`;
      if (tahmin !== null) parca.push(tahmin === s + 1 ? `Sen de ${tahmin}. dedin, tam pencereyi buldun.` : `Sen ${tahmin}. pencereyi gösterdin (mavi çerçeve), ${Math.abs(tahmin - s - 1)} pencere uzaktaydın.`);
      parca.push(`${h.bulunma(il.ad)} abone başına son 12 ayda yaklaşık ${m3(il)} gaz yakıldı.`);
    }
    const ks = sirali.map((i, q) => [i, q + 1]).filter(([i]) => yakin.has(i.ad)).map(([i, q]) => `${i.ad} ${q}.`);
    if (ks.length) parca.push(`Komşuları: ${ks.join(", ")}`);
    parca.push(`En çok ${sirali[0].ad} (${m3(sirali[0])}), en az ${sirali.at(-1).ad} (${m3(sirali.at(-1))}).`);
    a.textContent = parca.join(" "); b.style.animationDelay = a.style.animationDelay = `${gecikme}ms`;
    sonuc.replaceChildren(b, a);
  }
  kutu.addEventListener("click", (e) => { const p = e.target.closest(".pencere"); if (p && !acik && +p.dataset.no < n) sec(+p.dataset.no + 1); });
  const bilgi = (e) => {
    const p = e.target.closest?.(".pencere"), s = p ? +p.dataset.no : -1;
    if (s < 0) { ipucu(e, null); return; }
    ipucu(e, s >= n ? `${acik ? disarida[s - n].ad : "Perdesi kapalı"}\nşüpheli ya da eksik ay var` : acik ? `${s + 1}. ${sirali[s].ad}\n${m3(sirali[s])}` : `${s + 1}. pencere`);
  };
  kutu.addEventListener("pointermove", bilgi); kutu.addEventListener("pointerdown", bilgi); kutu.addEventListener("pointerleave", (e) => ipucu(e, null));
  kaydir.addEventListener("input", () => sec(+kaydir.value));
  $("a-form").addEventListener("submit", (e) => { e.preventDefault(); if (secilen) goster(secilen, true); else deger.textContent = "Önce bir pencere seç"; });
  $("a-gec").addEventListener("click", () => goster(null, true));

  return (ad) => {
    il = iller.find((i) => i.ad === ad); secilen = null; acik = false;
    $("h-sira").textContent = `${ad} hangi pencerede oturuyor?`;
    kutu.setAttribute("aria-label", `${n} ilin abone başına gaz sırası, 81 pencereli apartman. Değerler tabloda.`);
    pencereler.forEach((p) => { p.classList.remove("sen", "komsu", "secilen"); p.style.transitionDelay = "0ms"; p.replaceChildren(); });
    if (il.son_yil.gaz === null || verilen.has(ad)) { goster(verilen.get(ad) ?? null, false); return; }
    kutu.classList.remove("yandi"); sonuc.replaceChildren(); $("a-form").hidden = false; $("a-anahtar").hidden = true;
    kaydir.value = Math.ceil(n / 2); kaydir.removeAttribute("aria-valuetext"); deger.textContent = "Hangi pencere?";
  };
}
