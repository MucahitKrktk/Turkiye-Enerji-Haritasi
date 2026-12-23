// Çalıştır:  node --test testler/hesap.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as h from "../site/js/hesap.js";

test("bulunma eki", () => {
  assert.deepEqual(["Çankaya", "Ayaş", "Güdül", "Kalecik", "Altındağ", "Beypazarı", "Marmaraereğlisi", "Kırklareli", "Kocaeli", "Tunceli", "Develi", "Dereli", "Karasu"].map(h.bulunma),
    ["Çankaya'da", "Ayaş'ta", "Güdül'de", "Kalecik'te", "Altındağ'da", "Beypazarı'nda", "Marmaraereğlisi'nde", "Kırklareli'nde", "Kocaeli'de", "Tunceli'de", "Develi'de", "Dereli'de", "Karasu'da"]);
});

test("tamlayan eki ve adres adı", () => {
  assert.deepEqual(["Ankara", "Muş", "Siirt", "Bolu", "Hakkâri", "Iğdır", "Düzce"].map(h.tamlayan),
    ["Ankara'nın", "Muş'un", "Siirt'in", "Bolu'nun", "Hakkâri'nin", "Iğdır'ın", "Düzce'nin"]);
  assert.deepEqual(["Şanlıurfa", "İstanbul", "Iğdır", "Hakkâri", "19 Mayıs", " Bolu Merkez "].map(h.duzle),
    ["sanliurfa", "istanbul", "igdir", "hakkari", "19-mayis", "bolu-merkez"]);
});

test("şüpheli ay modele ve son kışa girmez", () => {
  const aylik = Object.fromEntries([1, 2, 3].map((a) => [`2026-0${a}`, { idg: 100 * a, tam: true }]));
  const gaz = [2, 3].map((a) => ({ ay: `2026-0${a}`, konut: 1e6, supheli: a === 3 ? "neden" : undefined }));
  assert.deepEqual(h.noktalar(gaz, aylik).map((x) => x.ay), ["2026-02"]);
  const kis = Array.from({ length: 18 }, (_, i) => ({ ay: h.ayKaydir("2024-10", i), konut: 1, supheli: i === 14 ? "neden" : undefined }));
  assert.equal(h.sonKis(kis)[0], "2024-10");
});

test("ay kaydırma yıl sınırını geçer", () => {
  assert.equal(h.ayKaydir("2026-01", -1), "2025-12");
  assert.equal(h.ayKaydir("2025-10", 5), "2026-03");
});

test("kış kıyası aynı günleri eşler, eksik günü iki taraftan da atar", () => {
  const sezon = { onceki_bas: "2025-10-01", onceki_bit: "2025-10-03", bas: "2026-10-01", bit: "2026-10-03" };
  const g = Array(368).fill(99);
  [g[0], g[1], g[2]] = [10, 12, 14];
  [g[365], g[366], g[367]] = [8, null, 12];
  const k = h.kisKiyasi(g, sezon);
  assert.equal(k.n, 2);
  assert.equal(k.fark, -2);
  assert.equal(k.idgBu, 10 + 6);
});

test("boş ya da yarım ay modele girmez", () => {
  const aylik = { "2026-01": { idg: 500, tam: true }, "2026-02": { idg: 400, tam: true }, "2026-03": { idg: 9, tam: false } };
  const p = h.noktalar([{ ay: "2026-01", konut: 1e6 }, { ay: "2026-02", konut: 2e6 }, { ay: "2026-03", konut: 3e6 }], aylik);
  assert.deepEqual(p.map((x) => [x.ay, x.iki]), [["2026-02", 450]]);
});

test("regresyon doğruyu bulur", () => {
  const r = h.regresyon([1, 2, 3, 4].map((x) => ({ x, y: 5 + 2 * x })), (p) => p.x);
  assert.ok(Math.abs(r.egim - 2) < 1e-9 && Math.abs(r.taban - 5) < 1e-9 && r.r2 > 0.999999);
});

test("senaryo: fark sıfırsa ek sıfır, soğuksa artı", () => {
  const aylar = Array.from({ length: 6 }, (_, i) => h.ayKaydir("2025-10", i));
  const o = { gunluk: Array(182).fill(5), ilkGun: "2025-10-01", gaz: aylar.map((ay) => ({ ay, konut: 1e8 })), aylar, model: { egim: 0.8, hata: 0.02 } };
  assert.equal(h.senaryo({ ...o, delta: 0 }).ek, 0);
  const s = h.senaryo({ ...o, delta: -3 });
  assert.equal(s.satir[0].dx, (31 * 3) / 2); // Ekim: önceki ay (Eylül) kaydırılmaz
  assert.ok(s.ek > 0);
});

test("son kış yalnızca altı ayı da doluysa seçilir", () => {
  const gaz = Array.from({ length: 24 }, (_, i) => ({ ay: h.ayKaydir("2024-10", i), konut: 1 }));
  assert.equal(h.sonKis(gaz)[0], "2025-10");
  gaz.find((g) => g.ay === "2026-02").konut = null;
  assert.equal(h.sonKis(gaz)[0], "2024-10");
});

test("yıl kıyası: şüpheli ay iki yıldan da çıkar", () => {
  const seri = Array.from({ length: 24 }, (_, i) => ({ ay: h.ayKaydir("2024-11", i), mwh: i < 12 ? 10 : 12, supheli: i === 14 ? "neden" : undefined }));
  const k = h.yilKiyasi(seri, (g) => g.mwh);
  assert.deepEqual([k.cift.length, k.bu, k.gecen, k.disarida.map((g) => g.ay)], [11, 132, 110, ["2026-01"]]);
  assert.equal(h.yilKiyasi(seri.map((g) => ({ ...g, mwh: null })), (g) => g.mwh).zirve, null);
});

test("elektrik eğrisi: dibi bulur, dağınık noktaya eğri uydurmaz", () => {
  const u = Array.from({ length: 30 }, (_, i) => ({ t: i, y: 100 + 0.5 * (i - 17) ** 2 })), k = h.elektrikYorumu(u);
  assert.ok(Math.abs(k.dip - 17) < 1e-6 && k.r2 > 0.9999 && k.guclu && k.soguk && k.sicak);
  assert.equal(h.elektrikYorumu(u.map((p, i) => ({ ...p, y: 100 + (i % 2) * 5 }))).guclu, false);
});

test("elektrik noktası: tüketici başına kWh, şüpheli ay girmez", () => {
  const aylik = { "2026-01": { ort: 2, tam: true }, "2026-02": { ort: 6, tam: true }, "2026-03": { ort: 9, tam: true } };
  const e = [{ ay: "2026-02", mwh: 300, tuketici: 2000 }, { ay: "2026-03", mwh: 300, tuketici: 2000, supheli: "neden" }];
  assert.deepEqual(h.elektrikNoktalari(e, aylik), [{ ay: "2026-02", y: 150, t: 4 }]);
});

test("iki il kıyası: birinde şüpheli olan ay ikisinden de çıkar", () => {
  const seri = (y, supheli) => Array.from({ length: 14 }, (_, i) => ({ ay: h.ayKaydir("2025-09", i), y, supheli: i === supheli ? "neden" : undefined }));
  const k = h.ilKiyasi(seri(20), seri(10, 5), (g) => g.y);
  assert.deepEqual([k.satir.length, k.n, k.a, k.b, k.fark], [12, 11, 220, 110, 1]);
  assert.equal(h.ilKiyasi(seri(20), [], (g) => g.y).n, 0);
});

test("su: dağıtılan pay iki miktarın oranı, eksik değerden pay çıkmaz", () => {
  const y = h.suYillari([{ yil: 2022, litre: 200, cekilen: 1000, dagitilan: null }, { yil: 2024, litre: 200, cekilen: 1000, dagitilan: 650 }], [{ yil: 2024, litre: 255 }]);
  assert.deepEqual(y, [{ yil: 2022, litre: 200, pay: null, dagitilan: null, turkiye: null }, { yil: 2024, litre: 200, pay: 0.65, dagitilan: 130, turkiye: 255 }]);
});

test("gaz katı: şüpheli ve boş ay sayılmaz, az ay varsa kıyas yok", () => {
  const a = [12, 6, 3, 2, 4, 8].map((konut, i) => ({ ay: `2026-0${i + 1}`, konut }));
  const k = h.gazKati([...a, { ay: "2026-07", konut: 0.1, supheli: "x" }, { ay: "2026-08", konut: null }]);
  assert.deepEqual([k.kat, k.cok.ay, k.az.ay, k.n], [6, "2026-01", "2026-04", 6]);
  assert.equal(h.gazKati(a.slice(1)), null);
});

test("isabet: yakınlık gerçeğe göre", () => {
  assert.deepEqual([65, 70, 40, 90].map((t) => h.isabet(t, 65)), ["Tam isabet.", "Çok yaklaştın.", "Gerçek daha yüksek.", "Gerçek daha düşük."]);
});

test("kış karnesi: sıra, son 10 kış ve doğumdan sonraki soğuk kışlar; boş kış sayılmaz", () => {
  const ort = [5, 1, null, 3, 4, 2, 6, 7, 8, 9, 6, 7, 1]; // 1941–1953
  const k = h.kisKarnesi(ort, 1941, 1944);
  assert.deepEqual([k.n, k.t, k.sogukSira, k.ilikSira, k.sonraki, k.sonraSoguk, k.son10Bas], [12, 3, 4, 9, 9, [1946, 1953], 1944]);
  assert.equal(k.son10, 5.3);
  assert.equal(h.kisKarnesi(ort, 1941, 1943).t, null);
  assert.deepEqual([h.kisAdi(1990), h.kisAdi(2000)], ["1989–90", "1999–2000"]);
});

test("il sırası ve aynı soğuk: şüpheli il girmez, üçten az benzer varsa kıyas yok", () => {
  const il = (ad, gaz, idg) => ({ ad, son_yil: { gaz, idg } });
  const d = [il("A", 900, 2000), il("B", 1000, 2100), il("C", null, 2000), il("D", 1200, 1850), il("E", 500, 4000), il("F", 800, 2200)];
  const s = h.ilSirasi(d);
  assert.deepEqual([s.sirali.map((i) => i.ad).join(""), s.disarida.map((i) => i.ad).join("")], ["DBAFE", "C"]);
  const k = h.sogukKiyasi(d, d[0]);
  assert.deepEqual([k.es.map((i) => i.ad).join(""), k.orta, k.fark.toFixed(3)], ["DBF", 1000, "-0.100"]);
  assert.equal(h.sogukKiyasi(d, d[4]).fark, null);
  assert.equal(h.sogukKiyasi(d, d[2]).fark, null);
});
