// Saf hesaplar: ekrana dokunmaz, bu yüzden ayrı test edilebilir.

export const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
export const AY_KISA = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

export const ayAdi = (a) => `${AYLAR[+a.slice(5) - 1]} ${a.slice(0, 4)}`;
export const ayKisa = (a) => AY_KISA[+a.slice(5) - 1];

export function ayKaydir(a, n) {
  const t = +a.slice(0, 4) * 12 + (+a.slice(5) - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

const bicimler = new Map();
export function sayi(x, basamak = 0) {
  if (!bicimler.has(basamak)) {
    bicimler.set(basamak, new Intl.NumberFormat("tr-TR", { minimumFractionDigits: basamak, maximumFractionDigits: basamak }));
  }
  return bicimler.get(basamak).format(x);
}
export const yuzde = (oran, basamak = 0) => `%${sayi(Math.abs(oran) * 100, basamak)}`;

// Adres ve dosya adı: "Şanlıurfa" -> "sanliurfa". veri/guncelle.py içindeki duzle() ile aynı.
export const duzle = (s) => s.trim().toLocaleLowerCase("tr").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replaceAll("ı", "i").replace(/\s+/g, "-");

// Küçük illerde "0 milyon" yazmasın
export const milyon = (x, birim = "Sm³") => `${sayi(x / 1e6, Math.abs(x) >= 1e8 ? 0 : Math.abs(x) >= 1e6 ? 1 : 2)} milyon ${birim}`;

// Son 12 ay ile bir önceki yılın aynı ayları. İki aydan biri boş ya da şüpheliyse o ay toplamdan çıkar.
export function yilKiyasi(seri, deger) {
  const bul = new Map(seri.map((g) => [g.ay, g])), gecerli = (g) => g && deger(g) !== null && !g.supheli;
  const son12 = seri.slice(-12).map((g) => ({ ay: g.ay, a: g, b: bul.get(ayKaydir(g.ay, -12)) }));
  const cift = son12.filter((s) => gecerli(s.a) && gecerli(s.b)), topla = (k) => cift.reduce((t, s) => t + deger(s[k]), 0);
  const zirve = cift.reduce((z, s) => { const f = deger(s.a) - deger(s.b); return z && Math.abs(z.fark) >= Math.abs(f) ? z : { ay: s.ay, fark: f }; }, null);
  const disarida = son12.flatMap((s) => [s.a, s.b]).filter((g) => g && !gecerli(g)).sort((x, y) => x.ay.localeCompare(y.ay));
  return { son12, cift, bu: topla("a"), gecen: topla("b"), fark: topla("a") / topla("b") - 1, zirve, disarida };
}

// "Ankara'nın", "Muş'un", "Siirt'in"
export function tamlayan(ad) {
  const k = ad.toLocaleLowerCase("tr"), unlu = [...k].filter((h) => "aâeıioöuü".includes(h)).pop();
  const ek = { a: "ı", "â": "ı", "ı": "ı", e: "i", i: "i", o: "u", u: "u", "ö": "ü", "ü": "ü" }[unlu];
  return `${ad}'${"aâeıioöuü".includes(k.at(-1)) ? "n" : ""}${ek}n`;
}

// Tamlama kökenli adlar araya "n" alır: "Beypazarı'nda". "Tunceli", "Kocaeli", "Develi" ve "Dereli" almaz.
const TAMLAMA = /(pazarı|başı|dağı|altı|adası|ovası|hanı|oğlu|yolu|burnu|düzü|özü|yüzü|önü|içi|yeri|şehri|madeni|ereğlisi|(?<!^tunc|^koca|^dev|^der)eli)$/;

// "Çankaya'da", "Ayaş'ta", "Güdül'de", "Beypazarı'nda"
export function bulunma(ad) {
  const unlu = [...ad.toLocaleLowerCase("tr")].filter((h) => "aâeıioöuü".includes(h)).pop();
  const sert = "fstkçşhp".includes(ad.toLocaleLowerCase("tr").at(-1));
  return `${ad}'${TAMLAMA.test(ad.toLocaleLowerCase("tr")) ? "n" : ""}${sert ? "t" : "d"}${"aâıou".includes(unlu) ? "a" : "e"}`;
}

export const ortalama = (d) => d.reduce((a, b) => a + b, 0) / d.length;
export const idg = (t) => (t <= 15 ? 18 - t : 0);

// Bu kış ile geçen kışın aynı günleri. Eksik gün varsa ikisinden de çıkarılır.
export function kisKiyasi(gunluk, sezon) {
  const gun = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const kayma = gun(sezon.onceki_bas, sezon.bas);
  const n = Math.min(gun(sezon.bas, sezon.bit), gun(sezon.onceki_bas, sezon.onceki_bit)) + 1;
  const cift = [];
  for (let i = 0; i < n; i++) {
    const bu = gunluk[i + kayma], gecen = gunluk[i];
    cift.push({ i, bu: bu ?? null, gecen: gecen ?? null });
  }
  const tam = cift.filter((c) => c.bu !== null && c.gecen !== null);
  const bu = tam.map((c) => c.bu), gecen = tam.map((c) => c.gecen);
  const topla = (d) => d.reduce((a, t) => a + idg(t), 0);
  return { cift, n: tam.length, ortBu: ortalama(bu), ortGecen: ortalama(gecen), fark: ortalama(bu) - ortalama(gecen), idgBu: topla(bu), idgGecen: topla(gecen) };
}

export function yediGun(cift, alan) {
  return cift.map((_, i) => {
    if (i < 6) return null;
    const d = cift.slice(i - 6, i + 1).map((c) => c[alan]);
    return d.includes(null) ? null : ortalama(d);
  });
}

// Gaz ile ısıtma derece-gün eşleşmesi. Tam olmayan ay, boş ya da kaynakta şüpheli değer hesaba girmez.
export function noktalar(gaz, aylik) {
  return gaz.flatMap((g) => {
    const bu = aylik[g.ay], once = aylik[ayKaydir(g.ay, -1)];
    if (g.konut === null || g.supheli || !bu?.tam || !once?.tam) return [];
    return [{ ay: g.ay, y: g.konut / 1e6, ayni: bu.idg, iki: (bu.idg + once.idg) / 2 }];
  });
}

export function regresyon(d, x) {
  const n = d.length, xs = d.map(x), ys = d.map((p) => p.y);
  const mx = ortalama(xs), my = ortalama(ys);
  const sxx = xs.reduce((a, v) => a + (v - mx) ** 2, 0);
  const egim = xs.reduce((a, v, i) => a + (v - mx) * (ys[i] - my), 0) / sxx;
  const taban = my - egim * mx;
  const kalan = ys.reduce((a, v, i) => a + (v - taban - egim * xs[i]) ** 2, 0);
  return { egim, taban, r2: 1 - kalan / ys.reduce((a, v) => a + (v - my) ** 2, 0), hata: Math.sqrt(kalan / (n - 2) / sxx), n };
}

// "Ekim–Mart arası her gün `delta` derece değişseydi": yalnızca gözlenen günler kaydırılır.
export function senaryo({ gunluk, ilkGun, gaz, aylar, model, delta }) {
  const ek = {};
  gunluk.forEach((t, i) => {
    if (t === null) return;
    const a = new Date(Date.parse(ilkGun) + i * 864e5).toISOString().slice(0, 7);
    if (aylar.includes(a)) ek[a] = (ek[a] ?? 0) + idg(t + delta) - idg(t);
  });
  const satir = aylar.map((a) => {
    const dx = ((ek[a] ?? 0) + (ek[ayKaydir(a, -1)] ?? 0)) / 2;
    return { ay: a, gercek: gaz.find((g) => g.ay === a).konut / 1e6, dx, ek: dx * model.egim };
  });
  const top = (f) => satir.reduce((a, s) => a + f(s), 0);
  return { satir, gercek: top((s) => s.gercek), ek: top((s) => s.ek), pay: Math.abs(top((s) => s.dx)) * model.hata * 2 };
}

// Altı ayı da yayımlanmış ve şüphesiz son kış
export function sonKis(gaz) {
  const dolu = new Set(gaz.filter((g) => g.konut !== null && !g.supheli).map((g) => g.ay));
  for (let y = +gaz.at(-1).ay.slice(0, 4); y > 2022; y--) {
    const a = Array.from({ length: 6 }, (_, i) => ayKaydir(`${y - 1}-10`, i));
    if (a.every((x) => dolu.has(x))) return a;
  }
  return null;
}

// Elektrik: mesken tüketicisi başına kWh ile bu ay ve önceki ayın ortalama sıcaklığı
export function elektrikNoktalari(elektrik, aylik) {
  return elektrik.flatMap((e) => {
    const bu = aylik[e.ay], once = aylik[ayKaydir(e.ay, -1)];
    if (e.mwh === null || !e.tuketici || e.supheli || !bu?.tam || !once?.tam) return [];
    return [{ ay: e.ay, y: (e.mwh * 1000) / e.tuketici, t: (bu.ort + once.ort) / 2 }];
  });
}

// y = c + b·x + a·x² (en küçük kareler). Sıcaklıkta dip olabildiği için doğru yerine parabol.
export function parabol(d) {
  const m = ortalama(d.map((p) => p.t)), x = d.map((p) => p.t - m), y = d.map((p) => p.y), S = (f) => x.reduce((a, v, i) => a + f(v, y[i]), 0);
  const n = d.length, s1 = S((v) => v), s2 = S((v) => v ** 2), s3 = S((v) => v ** 3), s4 = S((v) => v ** 4);
  const M = [[n, s1, s2, S((_, k) => k)], [s1, s2, s3, S((v, k) => v * k)], [s2, s3, s4, S((v, k) => v * v * k)]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (j !== i) { const o = M[j][i] / M[i][i]; M[j] = M[j].map((v, k) => v - o * M[i][k]); }
  const [c, b, a] = M.map((r, i) => r[3] / r[i]), f = (t) => c + b * (t - m) + a * (t - m) ** 2;
  const my = ortalama(y), kalan = d.reduce((t, p) => t + (p.y - f(p.t)) ** 2, 0);
  return { f, a, dip: m - b / (2 * a), r2: 1 - kalan / y.reduce((t, v) => t + (v - my) ** 2, 0) };
}

// Eğri ancak ilişki güçlüyse anlatılır. Bir yöne "artıyor" demek için eğri o uçta dipten en az %10 yüksek olmalı.
export function elektrikYorumu(d) {
  const e = parabol(d), t = d.map((p) => p.t), alt = Math.min(...t), ust = Math.max(...t);
  const dip = e.a > 0 ? Math.min(ust, Math.max(alt, e.dip)) : e.f(alt) < e.f(ust) ? alt : ust;
  const artar = (uc) => e.f(uc) >= e.f(dip) * 1.1, soguk = artar(alt), sicak = artar(ust);
  return { ...e, alt, ust, dip, soguk, sicak, guclu: e.r2 >= 0.6 && e.a > 0 && (soguk || sicak) };
}

// İki ilin son 12 ayı, abone ya da tüketici başına. İkisinden biri boş ya da şüpheliyse o ay ikisinin toplamından da çıkar.
export function ilKiyasi(a, b, basina) {
  const bul = new Map(b.map((g) => [g.ay, g]));
  const satir = a.slice(-12).map((g) => {
    const d = bul.get(g.ay), s = { ay: g.ay, a: basina(g), b: d ? basina(d) : null, aSupheli: g.supheli, bSupheli: d?.supheli };
    return { ...s, gecer: s.a !== null && s.b !== null && !s.aSupheli && !s.bSupheli };
  });
  const gecen = satir.filter((s) => s.gecer), t = (k) => gecen.reduce((x, s) => x + s[k], 0);
  return { satir, n: gecen.length, a: t("a"), b: t("b"), fark: t("a") / t("b") - 1 };
}

// Su: kişi başı litre TÜİK'in, dağıtılan payı iki TÜİK miktarının oranı. Eksik değer varsa pay da yok.
export function suYillari(su, ulke) {
  const tr = new Map(ulke.map((u) => [u.yil, u.litre]));
  return su.map((s) => {
    const pay = s.cekilen && s.dagitilan !== null ? s.dagitilan / s.cekilen : null;
    return { yil: s.yil, litre: s.litre, pay, dagitilan: s.litre === null || pay === null ? null : s.litre * pay, turkiye: tr.get(s.yil) ?? null };
  });
}

// En çok ve en az gaz yakılan ay; şüpheli ve boş aylar dışarıda. Altı aydan azı varsa kıyas yok.
export function gazKati(aylar) {
  const t = aylar.filter((g) => g.konut > 0 && !g.supheli);
  if (t.length < 6) return null;
  const cok = t.reduce((a, b) => (b.konut > a.konut ? b : a)), az = t.reduce((a, b) => (b.konut < a.konut ? b : a));
  return { kat: cok.konut / az.konut, cok, az, n: t.length };
}

// Kaydırıcıyla verilen tahminin gerçeğe uzaklığı, gerçeğin yüzdesi olarak değerlendirilir.
export function isabet(tahmin, gercek) {
  const f = Math.abs(tahmin - gercek) / gercek;
  return f <= 0.05 ? "Tam isabet." : f <= 0.2 ? "Çok yaklaştın." : tahmin < gercek ? "Gerçek daha yüksek." : "Gerçek daha düşük.";
}

// Kış, bittiği yılla anılır: 1990 -> "1989–90"
export const kisAdi = (y) => `${y - 1}–${y % 100 ? String(y).slice(2) : y}`;

// Bir kışın öbür kışlar arasındaki yeri. ort: ilk yıldan başlayan kış ortalamaları; boş kışlar sayılmaz.
export function kisKarnesi(ort, ilk, yil) {
  const dolu = ort.map((t, i) => ({ yil: ilk + i, t })).filter((k) => k.t !== null), son10 = ortalama(dolu.slice(-10).map((k) => k.t));
  const bu = dolu.find((k) => k.yil === yil), soguk = dolu.reduce((a, b) => (b.t < a.t ? b : a)), ilik = dolu.reduce((a, b) => (b.t > a.t ? b : a));
  const ortak = { son10, son10Bas: dolu.at(-10).yil, n: dolu.length, soguk, ilik, son: dolu.at(-1).yil };
  if (!bu) return { ...ortak, t: null };
  return { ...ortak, t: bu.t, fark: bu.t - son10, sogukSira: 1 + dolu.filter((k) => k.t < bu.t).length, ilikSira: 1 + dolu.filter((k) => k.t > bu.t).length,
    sonraki: dolu.filter((k) => k.yil > yil).length, sonraSoguk: dolu.filter((k) => k.yil > yil && k.t <= bu.t).map((k) => k.yil) };
}

// Son 12 ayda abone başına gaza göre çoktan aza. Bir ayı bile şüpheli ya da boş olan il sıraya girmez.
export function ilSirasi(iller) {
  const sirali = iller.filter((i) => i.son_yil.gaz !== null).sort((a, b) => b.son_yil.gaz - a.son_yil.gaz);
  return { sirali, disarida: iller.filter((i) => i.son_yil.gaz === null) };
}

export const ortanca = (d) => { const s = [...d].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// Isıtma ihtiyacı birbirine yakın iller: ±200 derece-gün, yılın her gününe yayılınca yaklaşık yarım derece
export const BANT = 200;
export const ayniSoguk = (iller, idg) => iller.filter((i) => i.son_yil.gaz !== null && i.son_yil.idg !== null && Math.abs(i.son_yil.idg - idg) <= BANT).sort((a, b) => b.son_yil.gaz - a.son_yil.gaz);

// Bir ili aynı soğuktaki öbür illerin ortancasıyla kıyaslar. Üçten az benzeri varsa kıyas yok.
export function sogukKiyasi(iller, il) {
  if (il.son_yil.idg === null) return { es: [], fark: null };
  const es = ayniSoguk(iller, il.son_yil.idg).filter((i) => i !== il);
  if (il.son_yil.gaz === null || es.length < 3) return { es, fark: null };
  const orta = ortanca(es.map((i) => i.son_yil.gaz));
  return { es, orta, fark: il.son_yil.gaz / orta - 1 };
}
