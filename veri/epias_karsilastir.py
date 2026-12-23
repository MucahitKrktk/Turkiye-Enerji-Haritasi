#!/usr/bin/env python3
"""EPDK'nın mesken elektriğini EPİAŞ Şeffaflık Platformu ile karşılaştırır. Siteye veri yazmaz.

Giriş bilgisi yalnızca ortam değişkeninden okunur; dosyaya, ekrana ya da siteye yazılmaz:
    EPIAS_KULLANICI ve EPIAS_SIFRE tanımlıyken  .venv/bin/python veri/epias_karsilastir.py 2026-10

EPİAŞ üç grubu ayrı verir: serbest tüketiciler, hakkını kullanmayanlar, hakkı olmayanlar. EPDK'nın
"faturalanan tüketim"iyle karşılaştırılabilmesi için üçü toplanır. Alan adları EPİAŞ'ın teknik belgesinden.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

from guncelle import CIKTI, buyuk

GIRIS = "https://giris.epias.com.tr/cas/v1/tickets"
SERVIS = "https://seffaflik.epias.com.tr/electricity-service/v1/consumption/data/consumption-quantity"
GRUPLAR = ("serbestTuketiciTuketimMiktari", "stHakkiBulunmayanTuketiciTuketimMiktari", "stHakkiniKullanmayanTuketiciTuketimMiktari")


def gonder(adres: str, govde: bytes, basliklar: dict) -> str:
    with urllib.request.urlopen(urllib.request.Request(adres, data=govde, headers=basliklar), timeout=90) as y:
        return y.read().decode("utf-8")


def bilet_al() -> str:
    k, s = os.environ.get("EPIAS_KULLANICI"), os.environ.get("EPIAS_SIFRE")
    if not k or not s:
        sys.exit("EPIAS_KULLANICI ve EPIAS_SIFRE ortam değişkenleri tanımlı değil; karşılaştırma yapılmadı.")
    try:
        return gonder(GIRIS, urllib.parse.urlencode({"username": k, "password": s}).encode(), {"Accept": "text/plain"}).strip()
    except urllib.error.HTTPError as e:
        sys.exit(f"EPİAŞ girişi kabul etmedi (HTTP {e.code}).")


def mesken_topla(satirlar: list[dict]) -> dict[str, float]:
    c: dict[str, float] = {}
    for s in satirlar:
        if "MESKEN" in buyuk(s.get("consumerSector") or "") and s.get("province"):
            il = buyuk(s["province"])
            c[il] = c.get(il, 0) + sum(s.get(g) or 0 for g in GRUPLAR)
    return c


def main() -> None:
    bilet = bilet_al()
    ulke = json.loads((CIKTI / "iller.json").read_text(encoding="utf-8"))
    ay = sys.argv[1] if len(sys.argv) > 1 else ulke["elektrik_son"]
    yanit = json.loads(gonder(SERVIS, json.dumps({"period": f"{ay}-01T00:00:00+03:00"}).encode(),
                              {"TGT": bilet, "Content-Type": "application/json", "Accept": "application/json"}))
    epias = mesken_topla(yanit.get("items") or [])
    if len(epias) != 81:
        print(f"Dikkat: EPİAŞ yanıtında 81 yerine {len(epias)} ilin mesken verisi bulundu.")
    print(f"{ay}\n{'İl':<16}{'EPDK MWh':>14}{'EPİAŞ MWh':>14}{'Fark':>9}")
    for i in ulke["iller"]:
        seri = json.loads((CIKTI / "il" / f"{i['slug']}.json").read_text(encoding="utf-8"))["elektrik"]
        e = next((s["mwh"] for s in seri if s["ay"] == ay), None)
        p = epias.get(buyuk(i["ad"]))
        fark = f"{(p / e - 1) * 100:+.1f}%" if e and p is not None else "yok"
        print(f"{i['ad']:<16}{'yok' if e is None else format(e, '.0f'):>14}{'yok' if p is None else format(p, '.0f'):>14}{fark:>9}")


if __name__ == "__main__":
    main()
