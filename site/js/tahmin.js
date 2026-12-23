// "Önce sen tahmin et": bölümün cevabı, tahmin edilene ya da geçilene kadar buğunun arkasında kalır.
// Tahmin yalnızca sayfa açıkken bellekte durur; kaydedilmez, gönderilmez.
const yeni = (ad, sinif, metin) => { const e = document.createElement(ad); if (sinif) e.className = sinif; if (metin) e.textContent = metin; return e; };
const verilen = new Map();

/** soru null ise bölüm açık kalır. secenek: [[değer, ad]] ya da kaydir: {az, cok, bas, birim}. sonuc(tahmin|null) -> [büyük yazı, açıklama] ya da null */
export function tahminKur(bolum, anahtar, soru) {
  bolum.querySelector(":scope > .tahmin")?.remove();
  const icerik = [...bolum.children];
  const ort = (d) => { bolum.classList.toggle("ortulu", d); for (const e of icerik) e.inert = d; };
  if (!soru) { ort(false); return; }
  const kutu = yeni("div", "tahmin"), sonuc = yeni("div", "tahmin-sonuc");
  sonuc.setAttribute("role", "status");
  const bitir = (t) => { verilen.set(anahtar, t); ort(false); form.remove(); const s = soru.sonuc(t); if (s) sonuc.replaceChildren(yeni("strong", "", s[0]), yeni("p", "", s[1])); kutu.classList.add("bitti"); };
  const form = yeni("form");
  form.append(yeni("p", "tahmin-ust", "Önce sen tahmin et"), yeni("p", "tahmin-soru", soru.metin));
  const dugmeler = yeni("div", "tahmin-dugme");
  if (soru.secenek) for (const [d, ad] of soru.secenek) { const b = yeni("button", "dugme", ad); b.type = "button"; b.addEventListener("click", () => bitir(d)); dugmeler.append(b); }
  else {
    const { az, cok, birim } = soru.kaydir, k = yeni("input"), deger = yeni("output", "tahmin-deger");
    Object.assign(k, { type: "range", min: az, max: cok, step: 1, value: Math.round((az + cok) / 2) }); k.setAttribute("aria-label", soru.metin);
    // Kaydırıcıya dokunmayan birine "sen şunu dedin" denmez
    let oynadi = false;
    deger.textContent = birim("?");
    k.addEventListener("input", () => { oynadi = true; deger.textContent = birim(+k.value); k.setAttribute("aria-valuetext", birim(+k.value)); });
    form.append(deger, k);
    const b = yeni("button", "dugme", "Camı sil, cevabı göster"); b.type = "submit"; dugmeler.append(b);
    form.addEventListener("submit", (e) => { e.preventDefault(); if (oynadi) bitir(+k.value); else { deger.textContent = "Önce kaydırıcıyı oynat"; k.focus(); } });
  }
  const gec = yeni("button", "duz", "Tahmin etmeden göster"); gec.type = "button"; gec.addEventListener("click", () => bitir(null)); dugmeler.append(gec);
  form.append(dugmeler); kutu.append(form, sonuc); bolum.prepend(kutu);
  if (verilen.has(anahtar)) bitir(verilen.get(anahtar)); else ort(true);
}
