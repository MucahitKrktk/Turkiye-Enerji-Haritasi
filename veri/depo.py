"""Open-Meteo'nun herkese açık veri deposundan (AWS Open Data, CC BY 4.0) sıcaklık okur.

Neden API değil: 973 ilçenin ilk indirmesi ücretsiz API'nin günlük sınırını aşıyor.
Depodaki dosyalar API'nin kullandığı ECMWF IFS verisinin kendisi; yalnızca gereken
hücreler aralık isteğiyle okunur, dosyanın tamamı inmez.
"""
from __future__ import annotations

import datetime as dt
import http.client
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from functools import cache

SUNUCU = "openmeteo.s3.amazonaws.com"
KOK = "/data/ecmwf_ifs/"
ERA5 = "/data/copernicus_era5/"  # 1940'tan beri, 0,25° ızgara: [enlem, boylam, saat]
BLOK = 504  # bir dosyadaki saat sayısı (21 gün)


class Bulunamadi(Exception):
    pass


class Http:
    """omfiles'ın istediği en küçük dosya sistemi: boyut ve aralık okuma."""

    def __init__(self):
        self.yerel = threading.local()

    def _iste(self, yontem: str, yol: str, baslik: dict | None = None):
        for deneme in range(5):
            try:
                b = getattr(self.yerel, "baglanti", None)
                if b is None:
                    b = self.yerel.baglanti = http.client.HTTPSConnection(SUNUCU, timeout=30)
                b.request(yontem, yol, headers=baslik or {})
                y = b.getresponse()
                govde = y.read()
                if y.status in (403, 404):
                    raise Bulunamadi(yol)
                if y.status not in (200, 206):
                    raise OSError(f"{y.status} {yol}")
                return y, govde
            except Bulunamadi:
                raise
            except (OSError, http.client.HTTPException):
                self.yerel.baglanti = None
                if deneme == 4:
                    raise
                time.sleep(0.5 * 2**deneme)

    def size(self, yol, *_, **__):
        return int(self._iste("HEAD", yol)[0].getheader("Content-Length"))

    def cat_file(self, path, start=None, end=None, **_):
        return self._iste("GET", path, {"Range": f"bytes={start}-{end - 1}"})[1]


def saat_no(gun: dt.date) -> int:
    """Türkiye saatiyle günün başladığı an, 1970'ten beri UTC saat olarak."""
    return (gun - dt.date(1970, 1, 1)).days * 24 - 3


def parcalar(hucreler: set[int], bosluk: int = 80) -> list[tuple[int, int]]:
    """Yakın hücreleri tek istekte birleştirir: {5, 7, 900} -> [(5, 8), (900, 901)]"""
    c: list[list[int]] = []
    for h in sorted(hucreler):
        if c and h - c[-1][1] <= bosluk:
            c[-1][1] = h + 1
        else:
            c.append([h, h + 1])
    return [(a, b) for a, b in c]


def saatlik_oku(istek: dict[int, set[int]]) -> dict[tuple[int, int], "object"]:
    """{blok: hücreler} -> {(blok, hücre): 504 saatlik sıcaklık dizisi}"""
    import numpy as np
    from omfiles import OmFileReader

    fs = Http()
    ac = lambda ad: OmFileReader.from_fsspec(fs, f"{KOK}temperature_2m/{ad}.om")

    @cache
    def yillik(yil: int):
        """Eski yıllar tek dosyada; o yılların 21 günlük dosyaları eksik ya da silinmiş olabilir."""
        try:
            fs.size(f"{KOK}temperature_2m/year_{yil}.om")
            return ac(f"year_{yil}")
        except Bulunamadi:
            return None

    def blok_ac(b: int):
        """Bloğun okunacağı dosyalar ve her birindeki saat aralığı."""
        bas, c = dt.datetime(1970, 1, 1) + dt.timedelta(hours=b * BLOK), []
        for yil in sorted({bas.year, (bas + dt.timedelta(hours=BLOK - 1)).year}):
            y0 = int((dt.datetime(yil, 1, 1) - bas).total_seconds() // 3600)
            y1 = int((dt.datetime(yil + 1, 1, 1) - bas).total_seconds() // 3600)
            s0, s1 = max(0, y0), min(BLOK, y1)
            dosya = yillik(yil)
            c.append((dosya, s0 - y0, s1 - y0) if dosya else (ac(f"chunk_{b}"), s0, s1))
        return b, c

    def oku(is_):
        b, (a, z), dosyalar = is_
        return b, a, np.concatenate([d[0, a:z, s0:s1].reshape(z - a, -1) for d, s0, s1 in dosyalar], axis=1)

    sonuc = {}
    with ThreadPoolExecutor(24) as h:
        acik = dict(h.map(blok_ac, sorted(istek)))
        isler = [(b, p, acik[b]) for b in sorted(istek) for p in parcalar(istek[b])]
        for n, (b, a, dizi) in enumerate(h.map(oku, isler), 1):
            for hucre in istek[b]:
                if 0 <= hucre - a < len(dizi):
                    sonuc[b, hucre] = dizi[hucre - a].copy()
            if n % 1000 == 0:
                print(f"  {n}/{len(isler)} parça", flush=True)
    return sonuc


def era5_ortalama(hucreler: dict[str, tuple[int, int]], araliklar: dict[int, tuple[int, int]]) -> dict[tuple[str, int], float | None]:
    """{ad: (i, j)} ve {anahtar: (ilk saat, son saat)} -> {(ad, anahtar): aralığın ortalaması}. Bir saat bile eksikse None."""
    import numpy as np
    from omfiles import OmFileReader

    fs = Http()
    saat = lambda yil: (dt.date(yil, 1, 1) - dt.date(1970, 1, 1)).days * 24

    @cache
    def ac(ad: str):
        try:
            fs.size(f"{ERA5}temperature_2m/{ad}.om")
            return OmFileReader.from_fsspec(fs, f"{ERA5}temperature_2m/{ad}.om")
        except Bulunamadi:
            return None

    def dosyalar(s0: int, s1: int):
        """Aralığı karşılayan dosyalar: eski yıllar yıllık, yeni yıllar 21 günlük dosyalarda."""
        s = s0
        while s < s1:
            yil = (dt.datetime(1970, 1, 1) + dt.timedelta(hours=s)).year
            if ac(f"year_{yil}"):
                bas, son = saat(yil), saat(yil + 1)
                ad = f"year_{yil}"
            else:
                bas = s // BLOK * BLOK
                son, ad = bas + BLOK, f"chunk_{s // BLOK}"
            yield ad, s - bas, min(son, s1) - bas
            s = min(son, s1)

    def oku(is_):
        ad, k = is_
        i, j = hucreler[ad]
        d = [np.ravel(ac(dosya)[i, j, a:z]) if ac(dosya) else np.array([np.nan]) for dosya, a, z in dosyalar(*araliklar[k])]
        o = float(np.concatenate(d).mean(dtype="float64"))
        return (ad, k), None if np.isnan(o) else o

    with ThreadPoolExecutor(24) as h:
        list(h.map(lambda a: list(dosyalar(*a)), araliklar.values()))  # dosya başlıkları bir kez açılsın
        return dict(h.map(oku, [(ad, k) for k in araliklar for ad in hucreler]))
