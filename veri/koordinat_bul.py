#!/usr/bin/env python3
"""81 il ve 973 ilçenin merkezini ve hava modeli hücresini bulur (bir kez çalıştırılır).

Kullanım:  python veri/koordinat_bul.py <sinirlar.geojson> <duzeltilmis.geojson>
Bu betiği veri/harita_yap.sh çağırır. Sınır dosyasında "il" ve "ilce" alanları olmalı.

Merkez kaynağı: Open-Meteo Geocoding (GeoNames); orada olmayanlar için OpenStreetMap.
Aday nokta ilçenin sınırları içinde değilse kabul edilmez.
"""
from __future__ import annotations

import json
import math
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from depo import ERA5, Http
from depo import KOK as DEPO_KOK
from guncelle import duzle, getir

CIKTI = Path(__file__).parent / "yerler.json"
GEO_API = "https://geocoding-api.open-meteo.com/v1/search?"
HAVA_API = "https://archive-api.open-meteo.com/v1/archive?"

# Sınır dosyasındaki İngilizce ya da yanlış yazılmış adlar -> resmî ad
AD_DUZELT = {"Prince Islands": "Adalar", "Imbros": "Gökçeada", "Gediz Merkez": "Gediz", "Karakeçeli": "Karakeçili",
             "Ulukisla": "Ulukışla", "Ayvacik": "Ayvacık", "Şarkîkaraağaç": "Şarkikaraağaç", "İbradi": "İbradı", "Ilıç": "İliç"}
# GeoNames'te ilçenin adıyla geçmeyen merkezler
DIGER_AD = {"Süleymanpaşa": "Tekirdağ", "Yunusemre": "Muradiye", "Şehzadeler": "Manisa", "Tuşba": "İskele", "İpekyolu": "Van",
            "Haliliye": "Şanlıurfa", "Karesi": "Balıkesir", "Atakum": "Kurupelit", "19 Mayıs": "Ondokuzmayıs", "Aziziye": "Ilıca",
            "Yakutiye": "Erzurum", "Ortahisar": "Trabzon", "Artuklu": "Mardin", "Onikişubat": "Kahramanmaraş", "Efeler": "Aydın",
            "Defne": "Harbiye", "Konak": "İzmir", "Marmaraereğlisi": "Marmara Ereğlisi", "Seydikemer": "Kemer",
            "Şebinkarahisar": "Şebin Karahisar"}
DIGER_AD_IL = {("Diyarbakır", "Yenişehir"): "Diyarbakır"}
# Merkezi OpenStreetMap'ten alınanlar
OSM = {("Mersin", "Bozyazı"), ("Tunceli", "Pülümür"), ("Balıkesir", "Altıeylül"), ("Şanlıurfa", "Eyyübiye"), ("Diyarbakır", "Sur"),
       ("Kahramanmaraş", "Dulkadiroğlu"), ("Adana", "Çukurova"), ("Samsun", "Canik"), ("Sakarya", "Erenler"),
       ("İstanbul", "Eyüpsultan"), ("İstanbul", "Adalar"), ("Tekirdağ", "Ergene"), ("Kocaeli", "Başiskele")}


def duzgun_ad(il: str, ad: str) -> str:
    if ad in AD_DUZELT:
        return AD_DUZELT[ad]
    if ad == il or re.search(r"\bmerkezi?\b|District$", ad, re.I):
        return f"{il} Merkez"
    return ad


def halka_icinde(x, y, halka):
    ic, j = False, len(halka) - 1
    for i in range(len(halka)):
        (xi, yi), (xj, yj) = halka[i][:2], halka[j][:2]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            ic = not ic
        j = i
    return ic


def icinde(x, y, geo):
    parca = geo["coordinates"] if geo["type"] == "MultiPolygon" else [geo["coordinates"]]
    return any(halka_icinde(x, y, p[0]) and not any(halka_icinde(x, y, d) for d in p[1:]) for p in parca)


ONBELLEK: dict[str, list] = {}  # servis dakikada 600 istekle sınırlı; yarıda kalan iş baştan sormasın


def geonames(ad: str) -> list[dict]:
    if ad not in ONBELLEK:
        ONBELLEK[ad] = _geonames(ad)
    return ONBELLEK[ad]


def _geonames(ad: str) -> list[dict]:
    q = urllib.parse.urlencode({"name": ad, "count": 100, "language": "tr", "countryCode": "TR"})
    return [a for a in json.loads(getir(GEO_API + q)[0]).get("results", []) if str(a.get("feature_code", "")).startswith("PPL")]


def ilce_ara(o):
    il, ad, geo = o["properties"]["il"], o["properties"]["ilce"], o["geometry"]
    sorgu = il if ad == f"{il} Merkez" else DIGER_AD_IL.get((il, ad)) or DIGER_AD.get(ad, ad)
    uyan = [a for a in geonames(sorgu) if icinde(a["longitude"], a["latitude"], geo)]
    uyan.sort(key=lambda a: (a["feature_code"] not in ("PPLA", "PPLA2", "PPLC"), -(a.get("population") or 0)))
    return (il, ad), uyan[0] if uyan else None


def osm_ara(il: str, ad: str) -> dict:
    q = urllib.parse.urlencode({"q": f"{ad}, {il}, Türkiye", "format": "jsonv2", "limit": 5, "accept-language": "tr"})
    istek = urllib.request.Request("https://nominatim.openstreetmap.org/search?" + q, headers={"User-Agent": "harita-hazirlama/1.0"})
    time.sleep(1.1)  # OSM kullanım kuralı: saniyede en çok bir istek
    s = next(x for x in json.loads(urllib.request.urlopen(istek, timeout=30).read()) if x["type"] == "administrative")
    return {"latitude": float(s["lat"]), "longitude": float(s["lon"]), "feature_code": "OSM"}


def gauss_enlemleri(n: int = 1280):
    """O1280 ızgarasının enlem halkaları (Gauss-Legendre kökleri)."""
    import numpy as np

    k = np.arange(1, 2 * n + 1)
    aci = math.pi * (4 * k - 1) / (8 * n + 2)
    m = np.cos(aci + 1 / (32 * n**2) / np.tan(aci))
    for _ in range(3):
        p0, p1 = np.ones_like(m), m.copy()
        for j in range(2, 2 * n + 1):
            p0, p1 = p1, ((2 * j - 1) * m * p1 - (j - 1) * p0) / j
        m = m - p1 * (m * m - 1) / (2 * n * (m * p1 - p0))
    return np.degrees(np.arcsin(m))


def hucreleri_ekle(noktalar: list[dict]) -> None:
    """API'nin bu koordinat için seçtiği hücreyi ve yükselti düzeltmesini noktaya yazar."""
    import numpy as np
    from omfiles import OmFileReader

    enlem = gauss_enlemleri()
    adet = np.array([4 * min(i + 1, 2560 - i) + 16 for i in range(2560)])
    bas = np.concatenate([[0], np.cumsum(adet)])
    for s in range(0, len(noktalar), 100):
        p = noktalar[s:s + 100]
        q = urllib.parse.urlencode({"latitude": ",".join(str(n["enlem"]) for n in p), "longitude": ",".join(str(n["boylam"]) for n in p),
                                    "start_date": "2026-12-01", "end_date": "2026-12-01", "models": "ecmwf_ifs",
                                    "daily": "temperature_2m_mean", "timezone": "Europe/Istanbul"}, safe=",/")
        for n, y in zip(p, json.loads(getir(HAVA_API + q)[0]), strict=True):
            i = int(np.abs(enlem - y["latitude"]).argmin())
            j = y["longitude"] / 360 * adet[i]
            if abs(enlem[i] - y["latitude"]) > 1e-3 or abs(j - round(j)) > 0.01:
                raise RuntimeError(f"hücre ızgaraya oturmuyor: {n}")
            n["hucre"], n["yukselti"] = int(bas[i] + round(j) % adet[i]), y["elevation"]
    r = OmFileReader.from_fsspec(Http(), DEPO_KOK + "static/HSURF.om")
    with ThreadPoolExecutor(16) as h:
        model = list(h.map(lambda n: float(r[0, n["hucre"]:n["hucre"] + 1].ravel()[0]), noktalar))
    for n, m in zip(noktalar, model, strict=True):
        # Open-Meteo'nun yaptığı düzeltme: her 100 metre için 0,65 °C. Kıyıda model yükseltisi
        # negatif olabilir; -999 ise deniz hücresidir ve yükseltisi yoktur.
        n["duzeltme"] = round(((m if m > -900 else 0.0) - n.pop("yukselti")) * 0.0065, 4)


def era5_ekle(noktalar: list[dict]) -> None:
    """1940'tan beri kış ortalamaları için ERA5 hücresi. Hücreyi yine API seçer: kıyıda deniz yerine kara hücresini alır."""
    from omfiles import OmFileReader

    q = urllib.parse.urlencode({"latitude": ",".join(str(n["enlem"]) for n in noktalar), "longitude": ",".join(str(n["boylam"]) for n in noktalar),
                                "start_date": "2026-01-01", "end_date": "2026-01-01", "models": "era5", "daily": "temperature_2m_mean",
                                "timezone": "Europe/Istanbul"}, safe=",/")
    r = OmFileReader.from_fsspec(Http(), ERA5 + "static/HSURF.om")
    for n, y in zip(noktalar, json.loads(getir(HAVA_API + q)[0]), strict=True):
        i, j = (y["latitude"] + 90) * 4, (y["longitude"] + 180) * 4
        if abs(i - round(i)) > 1e-3 or abs(j - round(j)) > 1e-3:
            raise RuntimeError(f"ERA5 hücresi ızgaraya oturmuyor: {n}")
        m = float(r[round(i), round(j)])
        n["era5"] = {"i": round(i), "j": round(j), "duzeltme": round(((m if m > -900 else 0.0) - y["elevation"]) * 0.0065, 4)}


def main():
    kaynak, duzgun = map(Path, sys.argv[1:3])
    veri = json.loads(kaynak.read_text(encoding="utf-8"))
    ogeler = veri["features"]
    for o in ogeler:
        p = o["properties"]
        p["ilce"], p["slug"] = duzgun_ad(p["il"], p["ilce"]), duzle(p["il"])
    if len({(o["properties"]["il"], o["properties"]["ilce"]) for o in ogeler}) != 973:
        raise RuntimeError("973 farklı ilçe adı bekleniyordu")
    duzgun.write_text(json.dumps(veri, ensure_ascii=False), encoding="utf-8")

    geo_ogeler = [o for o in ogeler if (o["properties"]["il"], o["properties"]["ilce"]) not in OSM]
    bellek = duzgun.with_name("geonames.json")
    if bellek.exists():
        ONBELLEK.update(json.loads(bellek.read_text(encoding="utf-8")))
    try:
        with ThreadPoolExecutor(8) as h:
            bulunan = dict(h.map(ilce_ara, geo_ogeler))
    finally:
        bellek.write_text(json.dumps(ONBELLEK, ensure_ascii=False), encoding="utf-8")
    bulunan |= {k: osm_ara(*k) for k in sorted(OSM)}
    yok = [k for k, v in bulunan.items() if not v]
    if yok:
        raise RuntimeError(f"merkezi bulunamayan ilçeler: {yok}")

    nokta = lambda a: {"enlem": round(a["latitude"], 4), "boylam": round(a["longitude"], 4)}
    cikti = {}
    for il in sorted({o["properties"]["il"] for o in ogeler}, key=duzle):
        ilceler = {ad: a for (i, ad), a in sorted(bulunan.items(), key=lambda x: duzle(x[0][1])) if i == il}
        merkez = next((a for a in ilceler.values() if a["feature_code"] in ("PPLA", "PPLC")), None)
        if not merkez:
            sinir = [o["geometry"] for o in ogeler if o["properties"]["il"] == il]
            merkez = next(a for a in geonames(il) if a["feature_code"] in ("PPLA", "PPLC")
                          and any(icinde(a["longitude"], a["latitude"], g) for g in sinir))
        cikti[il] = {"slug": duzle(il), "merkez": nokta(merkez),
                     "ilceler": {ad: {**nokta(a), **({"kaynak": "OSM"} if a["feature_code"] == "OSM" else {})} for ad, a in ilceler.items()}}
    hucreleri_ekle([n for v in cikti.values() for n in (v["merkez"], *v["ilceler"].values())])
    era5_ekle([v["merkez"] for v in cikti.values()])
    CIKTI.write_text(json.dumps(cikti, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(cikti)} il, {sum(len(v['ilceler']) for v in cikti.values())} ilçe -> {CIKTI.name}")


if __name__ == "__main__":
    main()
