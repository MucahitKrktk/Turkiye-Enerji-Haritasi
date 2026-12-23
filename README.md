# Türkiye Enerji Haritası

**[Siteyi aç: mucahitkrktk.github.io/Turkiye-Enerji-Haritasi](https://mucahitkrktk.github.io/Turkiye-Enerji-Haritasi/)**

[![Buğulu camın arkasında, il il konut gazı tüketimini gösteren Türkiye haritası](gorsel/acilis.jpg)](https://mucahitkrktk.github.io/Turkiye-Enerji-Haritasi/)

Buğulu camı sil, ilçeni seç. Site sana yaşadığın yerin kışını ve ilindeki evlerin ne kadar doğalgaz ve elektrik kullandığını, belediye şebekesine ne kadar su çekildiğini anlatır. Cevabı hemen söylemez, önce tahmin ettirir.

## Neye yarar

- **Bu kış gerçekten daha mı soğuk?** 973 ilçede bu kışı geçen kışın aynı günleriyle kıyaslar.
- **Faturam normal mi?** Yazdığın tüketimi ilinin ortalamasıyla karşılaştırır. Yazdıkların tarayıcından çıkmaz.
- **Doğduğum kış nasıldı?** 1940'tan beri her kış, saçaktan sarkan bir buzdur.
- **İlim kaçıncı sırada?** 81 il, 81 pencereli bir apartmanda oturur.
- **Aynı soğukta kim daha çok gaz yakıyor?** Karanlıkta feneri gezdir, gör.
- **Hava daha soğuk olsaydı?** Kaydırıcıyı çek, tahmini gaz farkını gör.
- **İki il yan yana:** Kıyasla, kartını indir, paylaş.

| Doğduğun kış | İlinin penceresi | Aynı soğuktaki iller |
|---|---|---|
| ![1940'tan beri her kışı bir buz sarkıtı olarak gösteren grafik](gorsel/buzlar.jpg) | ![Işıkları yanan apartmanda Ankara'nın penceresi](gorsel/apartman.jpg) | ![Fener ışığında aynı soğuktaki illerin gaz tüketimi](gorsel/fener.jpg) |

## Söz verdiklerimiz

- Hiçbir sayı uydurulmaz. Kaynakta olmayan değer boş kalır, şüpheli değer işaretlenir ve hesaba katılmaz.
- Kullandığımız kaynaklarda ilçe düzeyinde gaz, elektrik ve su verisi yok. O bölümlerde il verisi gösterilir ve "il geneli" diye yazar.
- Site çerez kullanmaz, seni izlemez, başka hiçbir adrese istek göndermez. Fatura ve doğum yılı kaydedilmez. Siteyi barındıran GitHub, her web sunucusu gibi ziyaretçinin IP adresini kendi kayıtlarında tutabilir.

## Kendi bilgisayarında çalıştır

- **Güncelle:** `./guncelle.sh` (yeni EPDK raporlarını ve eksik hava günlerini indirir, `site/veri/` dosyalarını yeniden yazar). `veri/ham/` boşsa ilk çalıştırma yaklaşık 10 dakika sürer.
  İlk çalıştırmada 1940'tan beri kışlar da okunur, yaklaşık 12 dakika ekler; sonra yılda bir kış eklenir.
- **Sorarak güncelle:** `./guncelle.sh --sor`. Yeni bir şüpheli ya da boş ay varsa siteye hiçbir şey yazmaz, listeler ve 2 koduyla çıkar. Listeye bakıp onaylıyorsan `./guncelle.sh` çalıştır.
- **Kendiliğinden güncelleme:** `.github/workflows/guncelle.yml`. Her pazartesi `--sor` ile çalışır, siteyi GitHub Pages'te yayınlar. Şüpheli ay gelirse yayınlamaz, depoda "Onay bekleyen veri" konusu açar.
- **Aç:** `python3 -m http.server 8123 --directory site`, sonra <http://localhost:8123>
- **Test:** `.venv/bin/python -m unittest discover veri` ve `node --test testler/hesap.test.mjs`

`site/` klasörü tek başına yayınlanabilir. `veri/ham/` kaynaklardan okunmuş ara veridir, sitede yer almaz; ham EPDK raporları depoya da konmaz.

## Kaynaklar

| Veri | Kaynak | Not |
|---|---|---|
| Konut gazı, abone sayısı | EPDK aylık doğal gaz sektör raporları | İl geneli. Her ay kendi raporundaki ilk değeriyle durur; EPDK sonradan düzeltebilir. |
| Mesken elektriği, mesken tüketici sayısı | EPDK elektrik piyasası aylık sektör raporları | İl geneli, faturalanan tüketim. Her ayın en son yayımlanan değeri; düzeltilmişse ilk değer tabloda yazar. 2023 ayları 2024 raporlarının karşılaştırma sütunundan gelir. |
| Çekilen, dağıtılan ve kişi başı su | TÜİK Su ve Atıksu İstatistikleri | İl geneli, belediye şebekesi; konut ayrımı yok. İki yılda bir, yıllık (2020, 2022, 2024). TÜİK'in herkese açık veri tarayıcısından girişsiz okunur; belgelenmiş bir servis değildir, değişirse `su_al` son kopyayı kullanır ve uyarır. |
| Günlük sıcaklık | Open-Meteo, ECMWF IFS (CC BY 4.0) | İlçe merkezi koordinatı; model verisi. API yerine Open-Meteo'nun herkese açık veri deposundan okunur (`veri/depo.py`), çünkü 973 ilçe API'nin günlük sınırını aşıyor. |
| 1940'tan beri kış ortalamaları | Open-Meteo, ERA5 (Copernicus/ECMWF) | İl merkezi, 1 Ekim – 31 Mart. Yaklaşık 25 km'lik hücre, yükselti düzeltmeli. Güncel sıcaklıktan (ECMWF IFS) farklı bir model; ikisi birbiriyle kıyaslanmaz. |
| İlçe merkezleri | GeoNames (Open-Meteo Geocoding), 13 ilçe OpenStreetMap | `veri/yerler.json` |
| Sınırlar | geoBoundaries / OpenStreetMap (ODbL) | İl sınırları ilçelerden birleştirildi. |

## Kurallar

- Kaynakta olmayan değer boş kalır, tahminle doldurulmaz.
- Şüpheli değer silinmez; sitede nedeni yazılır ve hesaplara katılmaz. Şüpheli sayılanlar (`supheli_bul`):
  sıfır yazan ay, bir önceki ayın aynısı, aynı ilin başka yıllardaki aynı ayından 2 kattan çok sapan değer
  (abone başına tüketimin o ayki il ortancasına oranıyla ölçülür) ve elle doğrulanmış Nisan 2025 Tokat, Amasya.
- Raporda il toplamı unutulmuşsa (Kasım 2023, Muş) kaynaktaki şirket satırları toplanır ve tabloda belirtilir.
- Elektrikte her ayın 81 il toplamı EPDK'nın Türkiye toplamıyla karşılaştırılır, 1 MWh'tan çok fark uyarı verir.
- Elektrik–sıcaklık eğrisi yalnızca R² en az 0,6 ise çizilir (`elektrikYorumu`).
- İl sırası son 12 ayın abone başına toplamıdır; bir ayı bile şüpheli ya da boş olan il sıraya girmez.
- "Aynı soğuk": ısıtma ihtiyacı farkı en çok 200 derece-gün. Üçten az benzeri olan ile "çok" ya da "az" denmez.
- Isıtma derece-gün: günlük ortalama 15 °C veya altındaysa `18 − ortalama`, değilse 0.

## EPİAŞ karşılaştırması

`veri/epias_karsilastir.py`, EPDK'nın mesken değerlerini EPİAŞ Şeffaflık Platformu ile il il karşılaştırır. EPİAŞ üyeliği ister;
giriş bilgisini yalnızca `EPIAS_KULLANICI` ve `EPIAS_SIFRE` ortam değişkenlerinden okur. Siteye veri yazmaz.
Üyelik gerektiği için bu karşılaştırma yapılmadı; betik gerçek bir hesapla denenmedi.

`veri/harita_yap.sh` ve `veri/koordinat_bul.py` yalnızca il ya da ilçe sınırları değişirse çalıştırılır.

## Lisanslar

Veriler yukarıdaki kaynaklarındır ve kendi koşullarıyla kullanılır: Open-Meteo ve GeoNames CC BY 4.0, sınırlar ODbL. Yazı tipleri SIL OFL (`site/font/`), D3 ve TopoJSON ISC (`site/kutuphane/LISANS.txt`).
