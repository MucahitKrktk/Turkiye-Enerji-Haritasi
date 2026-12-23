"""Çalıştır:  python3 -m unittest discover veri"""
import datetime as dt
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import depo
import epias_karsilastir as epias
import guncelle as g


class Okuma(unittest.TestCase):
    def test_sayi(self):
        self.assertEqual(g.sayi("88.325.766,70"), 88325766.70)
        self.assertEqual(g.sayi(12), 12.0)
        self.assertEqual(g.sayi("0,00"), 0.0)

    def test_bos_hucre_sifir_olmaz(self):
        self.assertIsNone(g.sayi(""))
        self.assertIsNone(g.sayi(None))

    def test_donem(self):
        self.assertEqual(g.donem_bul("Tablo 5.3 Ekim 2025 Doğal Gaz"), "2025-10")
        self.assertEqual(g.donem_bul("2024Şubat"), "2024-02")
        self.assertIsNone(g.donem_bul("Tablo 8.1"))

    def test_turkce_buyuk_harf(self):
        self.assertEqual(g.buyuk("Iğdır"), "IĞDIR")
        self.assertEqual(g.buyuk("İzmir"), "İZMİR")
        self.assertEqual(g.buyuk("Hakkâri"), "HAKKARİ")


class Toplama(unittest.TestCase):
    def rapor(self, donem, il81=81, ulke=None):
        k = {f"İL{i}": 10.0 for i in range(il81)}
        if ulke:
            k["TÜRKİYE"] = ulke
        return {"id": donem, "baslik": donem, "donem": donem, "konut": k, "abone": {}, "uyari": [], "hesap": []}

    def test_eksik_il_ve_ulke_farki_uyarilir(self):
        _, u = g.gaz_topla([self.rapor("2025-01", 80), self.rapor("2025-02", ulke=50_000.0)])
        self.assertEqual(len(u), 2)

    def test_ulke_toplami_il_sayilmaz(self):
        a, u = g.gaz_topla([self.rapor("2025-01", ulke=810.0)])
        self.assertNotIn("TÜRKİYE", a["2025-01"]["konut"])
        self.assertEqual(u, [])

    def test_ay_araligi(self):
        self.assertEqual(g.ay_araligi("2024-11", "2025-02"), ["2024-11", "2024-12", "2025-01", "2025-02"])


    def test_duzle(self):
        self.assertEqual([g.duzle(x) for x in ("Şanlıurfa", "İstanbul", "Iğdır", "Hakkâri", "19 Mayıs", "Bolu Merkez")],
                         ["sanliurfa", "istanbul", "igdir", "hakkari", "19-mayis", "bolu-merkez"])


class Supheli(unittest.TestCase):
    """10 il, 3 yıl; bütün iller abone başına 100, X ili istenen değerde."""
    def aylar(self, **x):
        c = {}
        for a in ("2023-12", "2024-01", "2024-12", "2025-01", "2025-12", "2026-01"):
            kat = 1.0 if a.endswith("12") else 1.5
            c[a] = {"konut": {**{f"İ{i}": 100.0 * kat for i in range(10)}, "X": x.get("_" + a.replace("-", ""), 90.0 * kat)},
                    "abone": {**{f"İ{i}": 1.0 for i in range(10)}, "X": 1.0}}
        return c

    def test_temiz_veri_isaretlenmez(self):
        self.assertEqual(g.supheli_bul(self.aylar()), {})

    def test_sifir_tekrar_ve_sapma(self):
        self.assertIn("sıfır", g.supheli_bul(self.aylar(_202412=0.0))["2024-12", "X"])
        self.assertIn("aynısı", g.supheli_bul(self.aylar(_202501=90.0))["2025-01", "X"])
        self.assertEqual(list(g.supheli_bul(self.aylar(_202601=30.0))), [("2026-01", "X")])
        self.assertIn("yüksek", g.supheli_bul(self.aylar(_202601=400.0))["2026-01", "X"])


class Word(unittest.TestCase):
    def test_toplam_satiri_yoksa_sirketler_toplanir(self):
        bas = lambda il: [il, "Lisans Tipi", "Konutlar"]
        tablo = [bas("MUŞ"), ["A", "Dağıtım", "10,50"], ["B", "Dağıtım", "4,00"], bas("VAN"), ["C", "Dağıtım", "7,00"], ["TOPLAM", "", "7,00"]]
        eski, g.word_tablolari = g.word_tablolari, lambda _: [("Tablo 8.1", tablo)]
        try:
            c = g.word_oku(Path("x"))
        finally:
            g.word_tablolari = eski
        self.assertEqual((c["konut"], c["hesap"]), ({"MUŞ": 14.5, "VAN": 7.0}, ["MUŞ"]))


class Elektrik(unittest.TestCase):
    def test_word_yuzde_sutunlari_atlanir(self):
        c = {"mwh": {}, "sayi": {}}
        g.elektrik_satirlari(c, "mwh", [["", "", "2023Ocak", "2024Ocak", ""], ["ADANA", "Aydınlatma", "1,00", "0,1%", "2,00", "0,1%", "9%"],
                                        ["", "Mesken", "1.010,50", "5,61%", "1.284,25", "5,65%", "7,66%"], ["VAN", "Mesken", "", "", "7,00", "1%", ""]])
        # Van'da iki aydan biri boş: hangisi olduğu belli değil, ikisi de alınmaz
        self.assertEqual(c["mwh"], {"2023-01": {"ADANA": 1010.5}, "2024-01": {"ADANA": 1284.25}})

    def test_excel_bos_hucre_ayi_kaydirmaz(self):
        c = {"mwh": {}, "sayi": {}}
        g.elektrik_satirlari(c, "mwh", [("", "", "2026\nOcak", "2026\nŞubat"), ("İl Adı", "Tüketici Grubu", "Miktar", "Miktar"),
                                        ("ADANA", "Aydınlatma", 1, 2), (None, "Mesken", None, 5.5)])
        self.assertEqual(c["mwh"], {"2026-02": {"ADANA": 5.5}})

    def test_istanbul_iki_yaka_toplanir_eksikse_toplanmaz(self):
        c = {"mwh": {"2026-01": {"İSTANBUL (ANADOLU)": 2.0, "İSTANBUL (AVRUPA)": 3.0}}, "sayi": {"2026-01": {"İSTANBUL (AVRUPA)": 3.0}}}
        g.istanbul_topla(c)
        self.assertEqual(c, {"mwh": {"2026-01": {"İSTANBUL": 5.0}}, "sayi": {"2026-01": {}}})

    def test_son_yayimlanan_deger_kalir_ilk_not_edilir(self):
        def rapor(donem, deger, ulke):
            iller = {f"İL{i}": 10.0 for i in range(80)} | {"X": deger}
            return {"id": donem, "baslik": donem, "donem": donem, "mwh": {"2024-10": iller}, "sayi": {"2024-10": iller}, "ulke": {"2024-10": ulke}}
        a, u = g.elektrik_topla([rapor("2025-10", 12.0, 812.0), rapor("2024-10", 10.0, 810.0)])
        self.assertEqual((a["2024-10"]["konut"]["X"], a["2024-10"]["ilk"]["X"], a["2024-10"]["id"], u), (12.0, 10.0, "2025-10", []))
        self.assertIn("Türkiye toplamından", g.elektrik_topla([rapor("2024-10", 10.0, 900.0)])[1][0])


class Epias(unittest.TestCase):
    def test_uc_grup_toplanir_baska_profil_girmez(self):
        a, b, d = epias.GRUPLAR
        self.assertEqual(epias.mesken_topla([{"province": "Hakkari", "consumerSector": "Mesken", a: 1, b: 2, d: None},
                                             {"province": "Hakkari", "consumerSector": "Sanayi", a: 9}]), {"HAKKARİ": 3})


class Su(unittest.TestCase):
    @staticmethod
    def tablo(boyutlar, degerler):
        return {"id": list(boyutlar), "size": [len(v) for v in boyutlar.values()], "value": degerler,
                "dimension": {b: {"category": {"index": {str(i): i for i in range(len(v))}, "label": {str(i): a for i, a in enumerate(v)}}}
                              for b, v in boyutlar.items()}}

    def test_su_oku(self):
        yer, yil = ["Türkiye", "Hakkari"], ["2022", "2024"]
        miktar = self.tablo({"SU_MIKTAR": ["Dağıtılan Su Miktarı", "Kaynaklara Göre Çekilen Su Miktarı"], "SU_KAYNAK_TUR": ["-", "Toplam", "Kuyu"],
                             "BELEDIYE_NITELIK_SU": ["-", "Toplam"], "REF_AREA": yer, "TIME_PERIOD": yil},
                            # dağıtılan/-/Toplam: 4–7, çekilen/Toplam/-: 32–35, çekilen/Kuyu/-: 40–43
                            {"4": "70", "5": "80", "6": "70", "7": "120", "32": "100", "33": "110", "34": "100", "35": "110", "43": "9.5"})
        kisi = self.tablo({"BELEDIYE_NITELIK_SU": ["Toplam Belediye Nüfusu", "Kişi Başı Çekilen Günlük Ortalama Su Miktarı"], "REF_AREA": yer,
                           "TIME_PERIOD": yil}, {"3": "999", "7": "254.8"})
        su, uyari = g.su_oku(miktar, kisi)
        h = su["2024"]["HAKKARİ"]
        self.assertEqual((h["litre"], h["cekilen"], h["dagitilan"], h["kaynak"]["Kuyu"], h["kaynak"]["Baraj"]), (254.8, 110, 120, 9.5, None))
        self.assertIsNone(su["2022"]["HAKKARİ"]["litre"])
        self.assertEqual(uyari, ["su 2024: illerin dagitilan toplamı 120, Türkiye satırı 80.0", "su 2024 HAKKARİ: dağıtılan su çekilenden fazla"])

    def test_belirsiz_secim_hata_verir(self):
        t = self.tablo({"SU_KAYNAK_TUR": ["Kuyu", "Baraj"], "REF_AREA": ["Türkiye"], "TIME_PERIOD": ["2024"]}, {"0": 1, "1": 2})
        with self.assertRaises(ValueError):
            g.jsonstat(t)


class Hava(unittest.TestCase):
    def test_turkiye_gunu_utc_21de_baslar(self):
        self.assertEqual(depo.saat_no(dt.date(1970, 1, 2)), 21)

    def test_yakin_hucreler_tek_istek(self):
        self.assertEqual(depo.parcalar({7, 5, 900}), [(5, 8), (900, 901)])

    def test_derece_gun(self):
        self.assertEqual(g.isitma_derece_gun(5), 13)
        self.assertEqual(g.isitma_derece_gun(15), 3)
        self.assertEqual(g.isitma_derece_gun(15.1), 0)

    def test_eksik_gunlu_ay_tam_sayilmaz(self):
        gun = {f"2026-02-{i:02d}": 5.0 for i in range(1, 29)}
        self.assertTrue(g.aylik_hava(gun)["2026-02"]["tam"])
        gun.pop("2026-02-10")
        self.assertFalse(g.aylik_hava(gun)["2026-02"]["tam"])

    def test_sezon(self):
        self.assertEqual(g.sezon(dt.date(2026, 12, 22)),
                         {"bas": "2026-10-01", "bit": "2026-12-22", "onceki_bas": "2025-10-01", "onceki_bit": "2025-12-22"})
        self.assertEqual(g.sezon(dt.date(2027, 7, 5))["bit"], "2027-03-31")
        self.assertEqual(g.sezon(dt.date(2028, 2, 29))["onceki_bit"], "2027-02-28")


class YayinDenetimi(unittest.TestCase):
    def seri(self, **degis):
        s = [{"ay": a, "konut": 1000.0, "abone": 10.0} for a in g.ay_araligi("2025-11", "2026-10")]
        s[3].update(degis)
        return s

    def test_son_yil_supheli_ay_varsa_siraya_girmez(self):
        aylik = {a: {"idg": 100.0, "tam": True} for a in g.ay_araligi("2025-11", "2026-10")}
        self.assertEqual(g.son_yil(self.seri(), aylik), {"gaz": 1200.0, "idg": 1200.0})
        self.assertIsNone(g.son_yil(self.seri(supheli="neden"), aylik)["gaz"])
        self.assertIsNone(g.son_yil(self.seri(konut=None), aylik)["gaz"])
        self.assertIsNone(g.son_yil(self.seri(), {**aylik, "2026-01": {"idg": 5.0, "tam": False}})["idg"])

    def test_yalnizca_yeni_kusur_sorulur(self):
        il = lambda *gaz: {"il": "X", "gaz": list(gaz), "elektrik": []}
        a, b = {"ay": "2026-09", "konut": 0.0, "supheli": "sıfır"}, {"ay": "2026-10", "konut": None}
        self.assertEqual(g.sorulacaklar(il(a), il(a)), [])
        self.assertEqual(len(g.sorulacaklar(il(a), il(a, b))), 1)
        self.assertEqual(len(g.sorulacaklar(None, il(a, b))), 2)
        self.assertEqual(g.sorulacaklar(il(a, b), il(a, b)), [])

    def test_biten_kislar(self):
        self.assertEqual(g.biten_kislar(dt.date(2026, 12, 22))[-1], 2026)
        self.assertEqual(g.biten_kislar(dt.date(2027, 4, 5))[-1], 2026)
        self.assertEqual(g.biten_kislar(dt.date(2027, 4, 10))[-1], 2027)


if __name__ == "__main__":
    unittest.main()
