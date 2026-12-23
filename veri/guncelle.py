#!/usr/bin/env python3
"""Türkiye Enerji Haritası veri güncelleme betiği.

Tek komut:  python3 veri/guncelle.py
Otomatik çalışırken:  python3 veri/guncelle.py --sor   (yeni şüpheli ya da boş ay varsa siteye yazmaz, 2 koduyla çıkar)

1. EPDK'nın aylık doğal gaz ve elektrik sektör raporlarını indirir (yalnızca yenileri).
2. 81 ilin "Konutlar" gazını, "Mesken" elektriğini ve abone sayılarını okur, şüpheli ayları işaretler.
3. TÜİK'in iki yılda bir yayımladığı belediye su istatistiklerini okur.
4. 81 il merkezi ve 973 ilçenin günlük ortalama sıcaklığını okur (yalnızca eksik günler).
5. 81 il merkezinin 1940'tan beri kış ortalamalarını okur (yalnızca eksik kışlar).
6. Sitenin okuduğu JSON dosyalarını site/veri/ altına yazar.

Kural: Kaynakta olmayan değer None kalır. Hiçbir ay tahminle doldurulmaz.
"""
from __future__ import annotations

import datetime as dt
import html
import http.client
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path
from statistics import median

KOK = Path(__file__).resolve().parent.parent
HAM = KOK / "veri" / "ham"
CIKTI = KOK / "site" / "veri"

EPDK = "https://www.epdk.gov.tr"
GAZ_SAYFASI = EPDK + "/Detay/Icerik/3-0-95/dogal-gazaylik-sektor-raporu"

ELEKTRIK_SAYFASI = EPDK + "/Detay/Icerik/3-0-23/elektrikaylik-sektor-raporlar"

# TÜİK'in herkese açık veri tarayıcısı; giriş istemez
TUIK_VERI = "https://databrowser2.tuik.gov.tr/api/core/nodes/1/datasets/TR,{},1.0/data"
TUIK_SU = {"miktar": "DF_SU_ATIKSU_BELEDIYE_CEKILEN_DAGITILAN_V1", "kisi": "DF_SU_ATIKSU_SEBEKE_TESIS_BELEDIYE_NITELIK_V1"}
SU_KAYNAKLARI = ["Baraj", "Kuyu", "Kaynak", "Akarsu", "Göl / Gölet / Deniz"]

GAZ_BASLANGIC = "2023-01"
MERKEZ_BASLANGIC = dt.date(2022, 12, 1)
ILCE_BASLANGIC = dt.date(2025, 9, 1)
ILK_KIS = 1941  # bittiği yılla anılır: 1 Ekim 1940 – 31 Mart 1941. ERA5 1 Ocak 1940'ta başlıyor.

AYLAR = ["OCAK", "ŞUBAT", "MART", "NİSAN", "MAYIS", "HAZİRAN",
         "TEMMUZ", "AĞUSTOS", "EYLÜL", "EKİM", "KASIM", "ARALIK"]

# Kuralla yakalanmayan, elle doğrulanmış kusurlar
ELLE_SUPHELI = {(a, il): "il tablosu, EPDK'nın aynı rapordaki Türkiye tablosuyla uyuşmuyor"
                for a, il in [("2025-04", "TOKAT"), ("2025-04", "AMASYA")]}


# ---------- yardımcılar ----------

def buyuk(s: str) -> str:
    """Türkçe kurallarıyla büyük harf. Şapka atılır: EPDK 'HAKKARİ', sınır dosyası 'Hakkâri' yazıyor."""
    return s.replace("i", "İ").replace("ı", "I").upper().replace("Â", "A").strip()


def duzle(s: str) -> str:
    """Adres ve dosya adı: 'Şanlıurfa' -> 'sanliurfa', '19 Mayıs' -> '19-mayis'. Sitedeki duzle() ile aynı."""
    s = unicodedata.normalize("NFD", s.replace("İ", "i").replace("I", "ı").lower())
    return re.sub(r"\s+", "-", "".join(h for h in s if not unicodedata.combining(h)).replace("ı", "i").strip())


def sayi(x) -> float | None:
    """EPDK sayısı: Excel'de sayı, Word'de '1.234,56'. Boş hücre None kalır."""
    if x is None or x == "":
        return None
    if isinstance(x, (int, float)):
        return float(x)
    try:
        return float(x.strip().replace(".", "").replace(",", "."))
    except ValueError:
        return None


def donem_bul(s: str) -> str | None:
    """'Ekim 2025' ya da '2025 Ekim' -> '2025-10'."""
    s = buyuk(s.replace("\n", " "))
    ay = "|".join(AYLAR)
    m = re.search(rf"({ay})\s*(20\d\d)", s)
    if m:
        return f"{m[2]}-{AYLAR.index(m[1]) + 1:02d}"
    m = re.search(rf"(20\d\d)\s*({ay})", s)
    return f"{m[1]}-{AYLAR.index(m[2]) + 1:02d}" if m else None


def getir(url: str, deneme: int = 4, govde: bytes | None = None) -> tuple[bytes, dict]:
    istek = urllib.request.Request(url, data=govde, headers={"User-Agent": "Mozilla/5.0"} | ({"Content-Type": "application/json", "userLang": "tr"} if govde else {}))
    for i in range(deneme):
        try:
            with urllib.request.urlopen(istek, timeout=90) as y:
                return y.read(), dict(y.headers)
        except urllib.error.HTTPError as e:
            if e.code == 429 and i < deneme - 1:  # dakikalık kota
                print("  kota doldu, 61 sn bekleniyor…", flush=True)
                time.sleep(61)
                continue
            raise
        except (urllib.error.URLError, http.client.HTTPException, ConnectionError, TimeoutError):  # yarıda kesilen indirme de
            if i == deneme - 1:
                raise
            time.sleep(2 * (i + 1))
    raise RuntimeError(url)


def json_yaz(yol: Path, veri) -> None:
    yol.parent.mkdir(parents=True, exist_ok=True)
    gecici = yol.with_suffix(".tmp")
    gecici.write_text(json.dumps(veri, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    gecici.replace(yol)


# ---------- EPDK raporları: indirme ----------

def rapor_listesi(adres: str) -> list[dict]:
    sayfa = getir(adres)[0].decode("utf-8", "replace")
    bulunan = re.findall(r'DownloadDocument\?id=([^"]+)" target="_blank" title="([^"]*)"', sayfa)
    if len(bulunan) < 40:
        raise RuntimeError(f"EPDK sayfasında yalnızca {len(bulunan)} belge bulundu; sayfa yapısı değişmiş olabilir.")
    return [{"id": i, "baslik": html.unescape(t).strip()} for i, t in bulunan]


def rapor_url(kimlik: str) -> str:
    return f"{EPDK}/Detay/DownloadDocument?id={urllib.parse.quote(kimlik, safe='')}"


def rapor_indir(r: dict, tur: str) -> dict:
    """Bağlantı başlıkları güvenilir değil; tür dosya adından, dönem içerikten okunur."""
    ad = re.sub(r"\W", "_", r["id"])
    if (HAM / tur / f"{ad}.json").exists():  # okunmuş; ham rapor silinmiş olsa da yeniden inmez
        return {**r, "dosya": f"{ad}.docx"}
    for uz in ("docx", "xlsx", "pdf"):
        if (HAM / tur / f"{ad}.{uz}").exists():
            return {**r, "dosya": f"{ad}.{uz}"}
    govde, baslik = getir(rapor_url(r["id"]))
    m = re.search(r"\.(docx|xlsx|pdf)\b", str({k.lower(): v for k, v in baslik.items()}.get("content-disposition", "")))
    if not m:
        return {**r, "dosya": None}
    yol = HAM / tur / f"{ad}.{m[1]}"
    # PDF'lerin tabloları Excel ekinde de var; yeniden indirilmesin diye boş iz bırakılır.
    yol.write_bytes(b"" if m[1] == "pdf" else govde)
    return {**r, "dosya": yol.name}


# ---------- doğal gaz: okuma ----------

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def word_tablolari(yol: Path):
    kok = ET.fromstring(zipfile.ZipFile(yol).read("word/document.xml"))
    metin = lambda e: "".join(t.text or "" for t in e.iter(W + "t")).strip()
    onceki = ""
    for e in kok.find(W + "body"):
        if e.tag == W + "p" and metin(e):
            onceki = metin(e)
        elif e.tag == W + "tbl":
            yield onceki, [[metin(c) for c in s.findall(W + "tc")] for s in e.iter(W + "tr")]
            onceki = ""


def word_oku(yol: Path) -> dict:
    c = {"donem": None, "konut": {}, "abone": {}, "uyari": [], "hesap": []}
    for baslik, satirlar in word_tablolari(yol):
        if "Abone ve Serbest" in baslik and len(satirlar) > 100:
            c["donem"] = donem_bul(baslik)
            for s in satirlar:
                if len(s) > 1 and sayi(s[1]) is not None:
                    c["abone"][buyuk(s[0])] = sayi(s[1])
        # "Tablo 8.x": il başına şirket satırları ve TOPLAM satırı
        il = sutun = None
        toplanan = 0.0
        for s in [*satirlar, None]:
            if il and (s is None or "Lisans Tipi" in s) and toplanan:
                # TOPLAM satırı unutulmuş: kaynaktaki şirket satırlarının toplamı kullanılır
                c["konut"][il] = round(toplanan, 2)
                c["hesap"].append(il)
                c["uyari"].append(f"{il}: TOPLAM satırı yok, şirket satırları toplandı")
            if s is None:
                break
            if "Lisans Tipi" in s and "Konutlar" in s:
                il, sutun, toplanan = buyuk(s[0]), s.index("Konutlar"), 0.0
            elif il and len(s) > sutun:
                if any(buyuk(h) == "TOPLAM" for h in s[:2]):
                    deger = sayi(s[sutun])
                    if abs((deger or 0) - toplanan) > 1:
                        c["uyari"].append(f"{il}: TOPLAM satırı şirket satırlarıyla tutmuyor")
                    c["konut"][il] = deger
                    il = None
                else:
                    toplanan += sayi(s[sutun]) or 0
    return c


def excel_oku(yol: Path) -> dict:
    import openpyxl

    c = {"donem": None, "konut": {}, "abone": {}, "uyari": [], "hesap": []}
    with open(yol, "rb") as f:
        kitap = openpyxl.load_workbook(f, data_only=True, read_only=True)
        ilk = kitap[kitap.sheetnames[0]]
        c["donem"] = donem_bul(" ".join(str(h) for s in ilk.iter_rows(max_row=3, values_only=True) for h in s if h))
        for sayfa in kitap.sheetnames[1:]:
            hedef = sutun = None
            for s in kitap[sayfa].iter_rows(values_only=True):
                dolu = [h for h in s if h is not None]
                if not dolu:
                    continue
                ilk_h = str(dolu[0]).strip()
                if re.match(r"Tablo[ -]*\d+", ilk_h):
                    sutun = None
                    hedef = ("konut" if "İller ve Sektörlere Göre Aylık" in ilk_h
                             else "abone" if "Abone ve Serbest" in ilk_h else None)
                elif hedef == "abone" and len(dolu) > 1 and isinstance(dolu[1], (int, float)):
                    c["abone"][buyuk(ilk_h)] = float(dolu[1])
                elif hedef == "konut" and "Konutlar" in s:
                    sutun = s.index("Konutlar")
                elif hedef == "konut" and sutun is not None:
                    # Tablonun son satırında ad yoktur: Türkiye toplamı
                    c["konut"][buyuk(ilk_h) or "TÜRKİYE"] = sayi(s[sutun])
    return c


# ---------- elektrik: okuma ----------
# Raporun kendi ayının yanında başka aylar da var: Word'de bir önceki yılın aynı ayı, 2026 Excel'inde yılın bütün ayları.

ELEKTRIK_TABLO = {"Faturalanan Elektrik Tüketiminin": "mwh", "Tüketici Sayısının": "sayi"}


def elektrik_satirlari(c: dict, hedef: str, satirlar) -> None:
    """İl adı yalnızca ilin ilk satırında yazar; "Mesken" satırı onun altındadır."""
    il, sutunlar, en = None, {}, 0
    for s in satirlar:
        yeni = {i: a for i, h in enumerate(s) if h and (a := donem_bul(str(h)))}
        if yeni:
            sutunlar, en = yeni, len(s)
            continue
        if s and s[0] and str(s[0]).strip():
            il = buyuk(str(s[0]))
        if il and len(s) > 1 and s[1] == "Mesken":
            if len(s) == en:  # Excel: değer, ay başlığının altındaki hücrede
                deger = {a: sayi(s[i]) for i, a in sutunlar.items()}
            else:  # Word: her ayın yanında başlıkta görünmeyen bir yüzde sütunu var, sayılar sırayla alınır
                v = [x for h in s[2:] if "%" not in str(h) and (x := sayi(h)) is not None]
                deger = dict(zip(sorted(sutunlar.values()), v)) if len(v) == len(sutunlar) else {}
            for a, v in deger.items():
                if v is not None:
                    c[hedef].setdefault(a, {})[il] = v


def istanbul_topla(c: dict) -> None:
    """2026 dosyaları İstanbul'u iki dağıtım bölgesi olarak veriyor."""
    for hedef in ("mwh", "sayi"):
        for iller in c[hedef].values():
            yaka = [iller.pop(k, None) for k in ("İSTANBUL (ANADOLU)", "İSTANBUL (AVRUPA)")]
            if None not in yaka:
                iller["İSTANBUL"] = round(sum(yaka), 6)


def elektrik_word_oku(yol: Path) -> dict:
    c = {"donem": None, "mwh": {}, "sayi": {}, "ulke": {}}
    for baslik, satirlar in word_tablolari(yol):
        hedef = next((v for k, v in ELEKTRIK_TABLO.items() if k in baslik), None)
        c["donem"] = c["donem"] or donem_bul(baslik)
        if hedef and len(satirlar) > 400:
            elektrik_satirlari(c, hedef, satirlar)
        elif hedef == "mwh" and "Dönemler Arası" in baslik and len(satirlar) < 15 and "ulke_ham" not in c:
            m = next((s for s in satirlar if s[0] == "Mesken"), None)  # ilk tablo aylık, ikincisi yılbaşından beri
            c["ulke_ham"] = m and [sayi(h) for h in m[1:] if "%" not in h]
    c["donem"] = max(c["mwh"], default=c["donem"])
    if ham := c.pop("ulke_ham", None):
        c["ulke"] = dict(zip(sorted(c["mwh"]), ham))
    return c


def elektrik_excel_oku(yol: Path) -> dict:
    import openpyxl

    c = {"donem": None, "mwh": {}, "sayi": {}, "ulke": {}}
    with open(yol, "rb") as f:
        kitap = openpyxl.load_workbook(f, data_only=True, read_only=True)
        for sayfa in kitap.sheetnames[1:]:
            hedef, biriken = None, []
            for s in [*kitap[sayfa].iter_rows(values_only=True), ("Tablo son",)]:
                ilk_h = next((str(h) for h in s if h is not None), "")
                if ilk_h.startswith("Tablo"):
                    if hedef:
                        elektrik_satirlari(c, hedef, biriken)
                    biriken = []
                    hedef = next((v for k, v in ELEKTRIK_TABLO.items() if k in ilk_h and "Aylık Gelişimi" in ilk_h), None)
                elif hedef:
                    biriken.append(s)
    c["ulke"] = {a: v.pop("TÜRKİYE") for a, v in c["mwh"].items() if "TÜRKİYE" in v}
    for v in c["sayi"].values():
        v.pop("TÜRKİYE", None)
    istanbul_topla(c)
    c["donem"] = max(c["mwh"], default=None)
    return c


def elektrik_topla(raporlar: list[dict]) -> tuple[dict, list[str]]:
    """Her ayın EPDK'da en son yayımlanan değeri. İlk yayımlanandan binde birden çok ayrılan il 'ilk' ile not edilir."""
    aylar, uyarilar = {}, []
    for r in sorted(raporlar, key=lambda r: r["donem"] or ""):
        if (r["donem"] or "9999") < GAZ_BASLANGIC:
            continue
        if not r["mwh"]:
            uyarilar.append(f"elektrik, okunamadı: {r['baslik']}")
            continue
        for a in sorted(r["mwh"]):
            if a < GAZ_BASLANGIC:
                continue
            onceki, iller = aylar.get(a), r["mwh"][a]
            if len(iller) != 81 or len(r["sayi"].get(a, {})) != 81:
                uyarilar.append(f"elektrik {a}: 81 yerine {len(iller)} il okundu ({r['baslik']})")
            ilk = {**iller, **(onceki["ilk"] if onceki else {})}
            aylar[a] = {"id": r["id"], "konut": iller, "abone": r["sayi"].get(a, {}), "ilk": ilk, "ulke": r["ulke"].get(a)}
    for a, d in sorted(aylar.items()):
        fark = sum(d["konut"].values()) - d["ulke"] if d["ulke"] else None
        if fark is None or abs(fark) > 1:
            uyarilar.append(f"elektrik {a}: " + ("ülke toplamı okunamadı" if fark is None else f"iller Türkiye toplamından {fark:,.0f} MWh farklı"))
    return aylar, uyarilar


OKUYUCU = {("gaz", ".docx"): word_oku, ("gaz", ".xlsx"): excel_oku,
           ("elektrik", ".docx"): elektrik_word_oku, ("elektrik", ".xlsx"): elektrik_excel_oku}


def rapor_oku(r: dict, tur: str) -> dict | None:
    """Raporu okur; sonucu ham dosyanın yanına yazar ki bir daha okunmasın."""
    if not r["dosya"] or r["dosya"].endswith(".pdf"):
        return None
    yol = HAM / tur / r["dosya"]
    onbellek = yol.with_suffix(".json")
    if onbellek.exists():
        c = json.loads(onbellek.read_text(encoding="utf-8"))
    else:
        c = OKUYUCU[tur, yol.suffix](yol)
        json_yaz(onbellek, c)
    return {**r, **c}


def gaz_topla(raporlar: list[dict]) -> tuple[dict, list[str]]:
    aylar, uyarilar = {}, []
    for r in raporlar:
        d = r["donem"]
        if not d or not r["konut"]:
            uyarilar.append(f"okunamadı: {r['baslik']}")
            continue
        if d in aylar:
            uyarilar.append(f"{d}: iki rapor var, sayfada üstte olan kullanıldı")
            continue
        iller = {k: v for k, v in r["konut"].items() if k not in ("TÜRKİYE", "TOPLAM", "GENEL TOPLAM")}
        if len(iller) != 81:
            uyarilar.append(f"{d}: 81 yerine {len(iller)} il okundu")
        ulke = r["konut"].get("TÜRKİYE")
        fark = sum(v or 0 for v in iller.values()) - ulke if ulke else 0
        if abs(fark) > 1000:
            uyarilar.append(f"{d}: il tabloları Türkiye tablosundan {fark:,.0f} Sm³ farklı")
        uyarilar += [f"{d}: {u}" for u in r["uyari"]]
        aylar[d] = {**r, "konut": iller}
    return aylar, uyarilar


def abone_basina(ay: dict, il: str) -> float | None:
    k, a = ay["konut"].get(il), ay["abone"].get(il)
    return k / a if k is not None and a else None


def supheli_bul(aylar: dict, elle: dict = ELLE_SUPHELI) -> dict[tuple[str, str], str]:
    """Kaynakta olağandışı duran değerler. Silinmez; sitede işaretlenir ve hesaplara katılmaz.

    Ölçü: ilin abone başına tüketimi ÷ o ay 81 ilin ortancası. Bu oran, aynı ilin başka
    yıllardaki aynı ayının ortancasından 2 kattan çok saparsa değer şüphelidir. Hava bütün
    ülkede birlikte değiştiği için soğuk bir kış tek başına bu sınırı aşmaz.
    """
    supheli = {k: v for k, v in elle.items() if k[0] in aylar}
    oran: dict[tuple[str, str], float] = {}
    for a, d in aylar.items():
        ab = {il: x for il in d["konut"] if (x := abone_basina(d, il)) is not None}
        orta = median(ab.values()) if ab else 0
        if orta:
            oran |= {(a, il): x / orta for il, x in ab.items()}
    for (a, il), o in oran.items():
        k = aylar[a]["konut"][il]
        onceki = aylar.get(f"{int(a[:4]) - (a[5:] == '01')}-{(int(a[5:]) - 2) % 12 + 1:02d}")
        diger = [x for (b, i), x in oran.items() if i == il and b[5:] == a[5:] and b != a]
        if not k:
            supheli[a, il] = "kaynakta sıfır yazıyor"
        elif onceki and onceki["konut"].get(il) == k:
            supheli[a, il] = "kaynakta bir önceki ayın aynısı yazıyor"
        elif len(diger) >= 2 and not 0.5 <= o / (median(diger) or 1) <= 2:
            supheli[a, il] = f"başka yılların aynı ayına göre olağandışı {'düşük' if o < median(diger) else 'yüksek'}"
    return supheli


# ---------- TÜİK belediye su istatistikleri (iki yılda bir) ----------

def jsonstat(d: dict, **secim: str) -> dict[tuple[str, str], float]:
    """JSON-stat tablosundan {(yıl, yer adı): değer}. Boyutlar koduyla değil görünen adıyla seçilir;
    seçilmeyen boyutta tek anlamlı değer kalmıyorsa hata verir."""
    kat = {b: d["dimension"][b]["category"] for b in d["id"]}
    sira = {b: (k["index"] if isinstance(k["index"], list) else sorted(k["index"], key=k["index"].get)) for b, k in kat.items()}
    cikti: dict[tuple[str, str], float] = {}
    for i, v in (d["value"].items() if isinstance(d["value"], dict) else enumerate(d["value"])):
        if v is None:
            continue
        i, yer = int(i), {}
        for b, n in zip(reversed(d["id"]), reversed(d["size"])):
            i, r = divmod(i, n)
            yer[b] = kat[b]["label"][sira[b][r]]
        if any(yer[b] != a for b, a in secim.items()):
            continue
        k = (yer["TIME_PERIOD"], yer["REF_AREA"])
        if k in cikti:
            raise ValueError(f"TÜİK tablosunda {k} için birden çok değer var: {secim}")
        cikti[k] = float(v)
    return cikti


def su_oku(miktar: dict, kisi: dict) -> tuple[dict, list[str]]:
    """{yıl: {İL: {litre, cekilen, dagitilan, kaynak}}}; miktarlar bin m³, litre kişi başı günlük çekilen su."""
    cek = "Kaynaklara Göre Çekilen Su Miktarı"
    alan = {"litre": jsonstat(kisi, BELEDIYE_NITELIK_SU="Kişi Başı Çekilen Günlük Ortalama Su Miktarı"),
            "cekilen": jsonstat(miktar, SU_MIKTAR=cek, SU_KAYNAK_TUR="Toplam"),
            "dagitilan": jsonstat(miktar, SU_MIKTAR="Dağıtılan Su Miktarı", BELEDIYE_NITELIK_SU="Toplam")}
    kaynak = {t: jsonstat(miktar, SU_MIKTAR=cek, SU_KAYNAK_TUR=t) for t in SU_KAYNAKLARI}
    yillar, uyarilar = {}, []
    for y, yer in sorted(set().union(*alan.values())):
        yillar.setdefault(y, {})[buyuk(yer)] = {**{a: d.get((y, yer)) for a, d in alan.items()},
                                                "kaynak": {t: d.get((y, yer)) for t, d in kaynak.items()}}
    for y, iller in yillar.items():
        tr = iller["TÜRKİYE"]
        for a in ("cekilen", "dagitilan"):
            t = sum(v[a] or 0 for i, v in iller.items() if i != "TÜRKİYE")
            if tr[a] is None or abs(t - tr[a]) > 1:
                uyarilar.append(f"su {y}: illerin {a} toplamı {t:.0f}, Türkiye satırı {tr[a]}")
        for i, v in iller.items():
            if v["cekilen"] and v["dagitilan"] and v["dagitilan"] > v["cekilen"]:
                uyarilar.append(f"su {y} {i}: dağıtılan su çekilenden fazla")
    return yillar, uyarilar


def su_al() -> tuple[dict, list[str]]:
    """TÜİK'e ulaşılamazsa son indirilen kopyayı kullanır; su iki yılda bir değiştiği için aylık güncellemeyi durdurmaz."""
    uyarilar, d = [], {}
    (HAM / "su").mkdir(parents=True, exist_ok=True)
    for ad, tablo in TUIK_SU.items():
        yol = HAM / "su" / f"{ad}.json"
        try:
            d[ad] = json.loads(getir(TUIK_VERI.format(tablo), govde=b"[]")[0])
            if not d[ad].get("value"):
                raise ValueError("tablo boş geldi")
            json_yaz(yol, d[ad])
        except (OSError, ValueError, http.client.HTTPException) as e:
            if not yol.exists():
                raise
            d[ad] = json.loads(yol.read_text(encoding="utf-8"))
            uyarilar.append(f"su: TÜİK'e ulaşılamadı, önceki kopya kullanıldı ({e})")
    yillar, u = su_oku(**d)
    return yillar, uyarilar + u


def ay_araligi(ilk: str, son: str) -> list[str]:
    y, a = map(int, ilk.split("-"))
    c = []
    while f"{y}-{a:02d}" <= son:
        c.append(f"{y}-{a:02d}")
        y, a = (y + 1, 1) if a == 12 else (y, a + 1)
    return c


# ---------- hava ----------

def isitma_derece_gun(t: float) -> float:
    """Günlük ortalama 15 °C ve altındaysa 18 - t, değilse 0."""
    return 18 - t if t <= 15 else 0.0


def hava_indir(noktalar: dict, dun: dt.date) -> dict[str, dict[str, float]]:
    """Günlük ortalama sıcaklık. Son 10 gün yenilenir, çünkü kaynak onları sonradan düzeltebilir."""
    import numpy as np

    from depo import BLOK, saat_no, saatlik_oku

    yol = HAM / "hava.json"
    kayit = json.loads(yol.read_text(encoding="utf-8")) if yol.exists() else {}
    bas, istek = {}, {}
    for ad, n in noktalar.items():
        k = kayit.setdefault(ad, {"bas": str(n["bas"]), "t": []})
        ilk = dt.date.fromisoformat(k["bas"])
        bas[ad] = ilk + dt.timedelta(days=max(0, min(len(k["t"]), (dun - ilk).days + 1) - 10))
        for b in range(saat_no(bas[ad]) // BLOK, (saat_no(dun) + 23) // BLOK + 1):
            istek.setdefault(b, set()).add(n["hucre"])
    saatlik = saatlik_oku(istek)
    for ad, n in noktalar.items():
        k, s0, s1 = kayit[ad], saat_no(bas[ad]), saat_no(dun) + 24
        b0 = s0 // BLOK
        dizi = np.concatenate([saatlik[b, n["hucre"]] for b in range(b0, (s1 - 1) // BLOK + 1)])
        gun = dizi[s0 - b0 * BLOK:s1 - b0 * BLOK].reshape(-1, 24).mean(axis=1) + n["duzeltme"]
        # Bir saati bile eksik gün boş kalır
        k["t"][(bas[ad] - dt.date.fromisoformat(k["bas"])).days:] = [None if np.isnan(t) else round(float(t), 1) for t in gun]
    json_yaz(yol, kayit)
    c = {}
    for ad, k in kayit.items():
        ilk = dt.date.fromisoformat(k["bas"])
        c[ad] = {str(ilk + dt.timedelta(days=i)): t for i, t in enumerate(k["t"]) if t is not None}
    return c


def biten_kislar(dun: dt.date) -> list[int]:
    """Bitmiş ve ERA5'e girmiş kışlar. ERA5 birkaç gün geriden gelir; 10 gün beklenir."""
    y = dun.year if dun >= dt.date(dun.year, 4, 10) else dun.year - 1
    return list(range(ILK_KIS, y + 1))


def kislari_al(yerler: dict, dun: dt.date) -> tuple[dict[str, list[float | None]], list[str]]:
    """{il: her kışın (1 Ekim – 31 Mart) ortalama sıcaklığı}. Bütün kışlar aynı kaynaktan (ERA5) okunur ki kıyaslanabilsin."""
    from depo import era5_ortalama, saat_no

    yol, yillar = HAM / "kislar.json", biten_kislar(dun)
    kayit = json.loads(yol.read_text(encoding="utf-8")) if yol.exists() else {}
    eksik = [y for y in yillar if any(kayit.get(il, {}).get(str(y)) is None for il in yerler)]
    if eksik:
        hucre = {il: (k["merkez"]["era5"]["i"], k["merkez"]["era5"]["j"]) for il, k in yerler.items()}
        # On kış birden: yarıda kesilirse baştan başlamaz
        for n in range(0, len(eksik), 10):
            okunan = era5_ortalama(hucre, {y: (saat_no(dt.date(y - 1, 10, 1)), saat_no(dt.date(y, 4, 1))) for y in eksik[n:n + 10]})
            for (il, y), t in okunan.items():
                kayit.setdefault(il, {})[str(y)] = None if t is None else round(t + yerler[il]["merkez"]["era5"]["duzeltme"], 2)
            json_yaz(yol, kayit)
            print(f"  {min(n + 10, len(eksik))}/{len(eksik)} kış", flush=True)
    c = {il: [kayit[il][str(y)] for y in yillar] for il in yerler}
    bos = sum(t is None for d in c.values() for t in d)
    return c, [f"kış ortalamaları: {bos} değer eksik, boş bırakıldı"] if bos else []


def aylik_hava(gunler: dict[str, float]) -> dict:
    """Yalnızca bütün günleri olan aylar 'tam' sayılır."""
    ay: dict[str, list[float]] = {}
    for g, t in sorted(gunler.items()):
        ay.setdefault(g[:7], []).append(t)
    c = {}
    for a, ts in ay.items():
        y, m = map(int, a.split("-"))
        gun = ((dt.date(y + m // 12, m % 12 + 1, 1)) - dt.date(y, m, 1)).days
        c[a] = {"idg": round(sum(map(isitma_derece_gun, ts)), 1), "ort": round(sum(ts) / len(ts), 2), "tam": len(ts) == gun}
    return c


def sezon(dun: dt.date) -> dict:
    """Kış = 1 Ekim – 31 Mart. Yazın son tamamlanan kış gösterilir; önceki kışın aynı günleriyle kıyaslanır."""
    y = dun.year if dun.month >= 10 else dun.year - 1
    bas, bit = dt.date(y, 10, 1), min(dun, dt.date(y + 1, 3, 31))
    onceki_bit = dt.date(bit.year - 1, bit.month, min(bit.day, 28) if bit.month == 2 else bit.day)
    return {"bas": str(bas), "bit": str(bit), "onceki_bas": str(dt.date(y - 1, 10, 1)), "onceki_bit": str(onceki_bit)}


# ---------- yayın denetimi ----------

def son_yil(seri: list[dict], aylik: dict) -> dict:
    """Son 12 ayda abone başına gaz (m³) ve ısıtma derece-gün. Bir ay bile boş ya da şüpheliyse gaz None: il sıraya girmez."""
    s = seri[-12:]
    temiz = len(s) == 12 and all(a["konut"] is not None and a["abone"] and not a.get("supheli") for a in s)
    hava = [aylik.get(a["ay"], {}) for a in s]
    return {"gaz": round(sum(a["konut"] / a["abone"] for a in s), 3) if temiz else None,
            "idg": round(sum(h["idg"] for h in hava), 1) if len(s) == 12 and all(h.get("tam") for h in hava) else None}


def sorulacaklar(eski: dict | None, yeni: dict) -> list[str]:
    """Yayındaki il dosyasında olmayan şüpheli ya da boş aylar. Daha önce yayımlanmış olanlar yeniden sorulmaz."""
    c = []
    for tur, alan, ad in (("gaz", "konut", "gaz"), ("elektrik", "mwh", "elektrik")):
        once = {a["ay"]: a for a in (eski or {}).get(tur, [])}
        for a in yeni[tur]:
            o = once.get(a["ay"])
            if a.get("supheli") and not (o and o.get("supheli")):
                c.append(f"{yeni['il']}, {a['ay']} {ad}: {a['supheli']}")
            elif a[alan] is None and not (o and o[alan] is None):
                c.append(f"{yeni['il']}, {a['ay']} {ad}: değer yok")
    return c


# ---------- ana akış ----------

def raporlari_al(adres: str, tur: str, ilk_yil: int) -> list[dict]:
    (HAM / tur).mkdir(parents=True, exist_ok=True)
    liste = [r for r in rapor_listesi(adres) if int(max(re.findall(r"20\d\d", r["baslik"]), default="9999")) >= ilk_yil][:80]
    with ThreadPoolExecutor(4) as h:
        liste = list(h.map(rapor_indir, liste, [tur] * len(liste)))
    with ProcessPoolExecutor(4) as h:
        return [r for r in h.map(rapor_oku, liste, [tur] * len(liste)) if r]


def main() -> int:
    sor = "--sor" in sys.argv[1:]
    print("EPDK gaz raporları…", flush=True)
    raporlar = raporlari_al(GAZ_SAYFASI, "gaz", 2023)
    aylar, uyarilar = gaz_topla([r for r in raporlar if (r["donem"] or "9999") >= GAZ_BASLANGIC])
    print("EPDK elektrik raporları…", flush=True)
    # 2023 ayları 2024 raporlarının karşılaştırma sütunundan gelir
    elektrik, u = elektrik_topla(raporlari_al(ELEKTRIK_SAYFASI, "elektrik", 2024))
    uyarilar += u
    e_aylar = ay_araligi(GAZ_BASLANGIC, max(elektrik))
    uyarilar += [f"elektrik {a}: rapor yok, boş bırakıldı" for a in e_aylar if a not in elektrik]
    e_supheli = supheli_bul(elektrik, {})
    son = max(aylar)
    ay_listesi = ay_araligi(GAZ_BASLANGIC, son)
    uyarilar += [f"{a}: rapor yok, boş bırakıldı" for a in ay_listesi if a not in aylar]
    supheli = supheli_bul(aylar)

    print("TÜİK su istatistikleri…", flush=True)
    su, u = su_al()
    uyarilar += u

    dun = dt.date.today() - dt.timedelta(days=1)
    yerler = json.loads((KOK / "veri" / "yerler.json").read_text(encoding="utf-8"))
    print("Hava verisi…", flush=True)
    noktalar = {}
    for il, k in yerler.items():
        noktalar[f"{il}/*"] = {**k["merkez"], "bas": MERKEZ_BASLANGIC}
        noktalar |= {f"{il}/{a}": {**n, "bas": ILCE_BASLANGIC} for a, n in k["ilceler"].items()}
    hava = hava_indir(noktalar, dun)
    print("Kış ortalamaları (1940'tan beri)…", flush=True)
    kislar, u = kislari_al(yerler, dun)
    uyarilar += u
    sz = sezon(dun)
    ilk = dt.date.fromisoformat(sz["onceki_bas"])
    gunler = [str(ilk + dt.timedelta(days=i)) for i in range((dun - ilk).days + 1)]

    dosyalar: dict[Path, dict] = {}  # hepsi hazır olmadan siteye hiçbir şey yazılmaz
    soru: list[str] = []
    ozet, merkez_ort = [], {a: [] for a in ay_listesi}
    for il, k in yerler.items():
        ad, seri = buyuk(il), []
        for a in ay_listesi:
            r = aylar.get(a)
            s = {"ay": a, "konut": r and r["konut"].get(ad), "abone": r and r["abone"].get(ad), "rapor": r and rapor_url(r["id"])}
            if (a, ad) in supheli:
                s["supheli"] = supheli[a, ad]
            if r and ad in r["hesap"]:
                s["hesap"] = True
            seri.append(s)
        if all(s["konut"] is None for s in seri):
            uyarilar.append(f"{il}: hiçbir raporda bulunamadı, ad eşleşmesini kontrol et")
        e_seri = []
        for a in e_aylar:
            r = elektrik.get(a)
            s = {"ay": a, "mwh": r and r["konut"].get(ad), "tuketici": r and r["abone"].get(ad), "rapor": r and rapor_url(r["id"])}
            if (a, ad) in e_supheli:
                s["supheli"] = e_supheli[a, ad]
            if s["mwh"] is not None and (i := r["ilk"].get(ad)) and abs(s["mwh"] / i - 1) > 0.001:
                s["ilk"] = i
            e_seri.append(s)
        if all(s["mwh"] is None for s in e_seri):
            uyarilar.append(f"{il}: hiçbir elektrik raporunda bulunamadı, ad eşleşmesini kontrol et")
        su_seri = [{"yil": int(y), **v[ad]} for y, v in su.items() if ad in v]
        if len(su_seri) < len(su):
            uyarilar.append(f"{il}: su tablosunda {len(su) - len(su_seri)} yıl bulunamadı")
        merkez = aylik_hava(hava[f"{il}/*"])
        yol = CIKTI / "il" / f"{k['slug']}.json"
        dosyalar[yol] = {
            "il": il, "kislar": {"ilk": ILK_KIS, "ort": kislar[il]}, "gaz": seri, "elektrik": e_seri, "su": su_seri, "merkez": {"gunluk": [hava[f"{il}/*"].get(g) for g in gunler], "aylik": merkez},
            "ilceler": {a: {"enlem": n["enlem"], "boylam": n["boylam"], "gunluk": [hava[f"{il}/{a}"].get(g) for g in gunler],
                            "aylik": aylik_hava(hava[f"{il}/{a}"])} for a, n in k["ilceler"].items()}}
        soru += sorulacaklar(json.loads(yol.read_text(encoding="utf-8")) if yol.exists() else None, dosyalar[yol])
        for a in ay_listesi:
            if merkez.get(a, {}).get("tam"):
                merkez_ort[a].append(merkez[a]["ort"])
        ab = [abone_basina(aylar[a], ad) if a in aylar else None for a in ay_listesi]
        ozet.append({"ad": il, "slug": k["slug"], "ilceler": list(k["ilceler"]), "abone_basina": [x if x is None else round(x, 1) for x in ab], "son_yil": son_yil(seri, merkez),
                     "supheli": [i for i, a in enumerate(ay_listesi) if (a, ad) in supheli]})
    # Ülke değeri: şüpheli olmayan illerin ortancası (81 ilin toplamı değil)
    orta = [median(v) if (v := [o["abone_basina"][i] for o in ozet if o["abone_basina"][i] is not None and i not in o["supheli"]]) else None
            for i in range(len(ay_listesi))]
    dosyalar[CIKTI / "iller.json"] = {
        "uretim": str(dt.date.today()), "sezon": sz, "aylar": ay_listesi, "elektrik_son": e_aylar[-1], "su_turkiye": [{"yil": int(y), **v["TÜRKİYE"]} for y, v in su.items()], "ortanca": orta,
        "sicaklik": [round(sum(v) / 81, 2) if len(v) == 81 else None for v in merkez_ort.values()], "iller": ozet}
    if sor and soru:
        print(f"\nSite GÜNCELLENMEDİ: onay bekleyen {len(soru)} yeni değer var.")
        print("\n".join(f"  • {x}" for x in soru))
        return 2
    for yol, veri in dosyalar.items():
        json_yaz(yol, veri)
    bos = sum(x is None for o in ozet for x in o["abone_basina"])
    print(f"{len(ozet)} il, {len(noktalar) - len(ozet)} ilçe: gaz {ay_listesi[0]} – {son} ({len(ay_listesi)} ay, boş değer {bos}, "
          f"şüpheli {len(supheli)}); hava {dun} tarihine kadar")
    bos = sum(ad not in d["konut"] for d in elektrik.values() for ad in map(buyuk, yerler))
    print(f"Elektrik {e_aylar[0]} – {e_aylar[-1]} ({len(e_aylar)} ay, boş değer {bos}, şüpheli {len(e_supheli)})")

    print(f"Su: {', '.join(su)} (81 ilden {min(sum(buyuk(i) in v for i in yerler) for v in su.values())} il)")

    if uyarilar:
        print("\nKaynak uyarıları:")
        for u in uyarilar:
            print("  •", u)
    return 0


if __name__ == "__main__":
    sys.exit(main())
