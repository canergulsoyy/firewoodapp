# Korağaç: geliştirme planı

## Fikir

Her kütük yaşamış bir ağaçtır. Yarınca yıllık halkaları açılır ve ağacın geçmişi okunur. Yarılan odun istife girer, istiften alınan odun ateşi besler, ateş sahneyi aydınlatır.

Özgünlük katmanı:

1. **Ortak iklim.** Bütün ağaçlar aynı ormanda büyüdü. Kurak bir yıl her kütükte aynı yılda ince halka bırakır. Gerçek dendrokronoloji böyle çalışır.
2. **Damarı okumak.** Kütüğün üstündeki çatlağa denk gelen vuruş temiz yarar. Budağa denk gelen vuruşta balta saplanır.
3. **Ateş.** İstife dokununca bir odun ateşe uçar. Gece ilerledikçe asıl ışık kaynağı ateştir.
4. **Karot şeridi.** Arayüzün tek büyük öğesi, o kütüğün gerçek halka verisinden çizilir.

## Mimari

```
src/core/     saf mantık, DOM ve Three.js yok, birim testli
  rng         tohumlu rastgelelik
  polygon     kesme, alan, ayrık tutma
  tree        iklim, halka geçmişi, budak, çatlak, vuruş sonucu
  stack       istif yerleştirme
  physics     küçük rijit cisim çözücü
src/render/   Three.js: geometri, ahşap shader'ı, çevre, ateş, balta, istif
src/game.ts   durum makinesi
src/audio.ts  Web Audio sentezi
src/ui.ts     metin, karot şeridi, düğmeler
src/save.ts   yerel kayıt
src/stats.ts  ziyaretçi sayımı
```

Kural: `core` hiçbir zaman `render` içe aktarmaz.

## Performans bütçesi

| Ölçüt | Hedef |
|---|---|
| İndirme (gzip, yazı tipi dahil) | < 300 KB |
| Çizim çağrısı | < 60 |
| Üçgen | < 250 bin |
| Yarma hesabı | < 4 ms |
| Kare hızı | 60 fps, yetişmezse çözünürlük otomatik düşer |

İstif tek geometride birleşir. Sekme gizlenince döngü durur.

## Aşamalar

1. Çekirdek mantık ve testler
2. Ahşap: geometri ve katı doku
3. Sahne: orman, altlık, ateş, ışık
4. Oyun döngüsü: yarma, fırlama, istif, ateşi besleme
5. Ses, arayüz, kayıt
6. Tarayıcıda görsel doğrulama, ölçüm, düzeltme

## İkinci aşama: geri gelme nedenleri

| Özellik | Karar |
|---|---|
| Günün kütüğü | Tohum yerel takvim gününden gelir. Dört adaydan ustanın en az vuruşla yardığı seçilir. Usta skoru denenen kesikler içindeki en kısa yoldur, kesin alt sınır değildir. |
| Doğum yılı | Yıl ağacın tohumunda saklanır, kayıt biçimi değişmez. Halka ahşap shader'ında boyanır. |
| Hediye | Not, adresin # bölümünde yalnızca harf ve rakamla taşınır. Sunucu yok. |
| İklim | Kurgusal olaylar kalktı, yerine gerçek yağış ve don verisi geldi. 1940 öncesi için veri yok. |
| Odak ateşi | Süre duvar saatinden okunur. Çıtırtı döngü olarak çalar, kare döngüsüne bağlı değildir. |
| Alev | `flameSim.ts` gazı GPU'da 256×192 ızgarada çözer, `fire.ts` kurum ışımasına çevirir. Odakta iki dakika dokunulmazsa kare hızı yarıya iner. |

## Üçüncü aşama: yontma ve şekiller

| Konu | Karar |
|---|---|
| Fazlar | `SHAPING_VERTICAL` → `SLICING_HORIZONTAL`. Üç kenardan sonra düğmeyle, gövde kesitin %28'ine inince ya da sekiz kenarda kendiliğinden geçer. |
| Gövde | Kesik öze 0,4 yarıçaptan fazla yaklaşamaz, gövde hep altlıkta kalır. |
| Geometri | `ExtrudeGeometry` yerine mevcut `woodGeometry`: halka shader'ı her köşenin kütükteki yerini ister. |
| Günün kütüğü | Usta skoru 5: çatlaklara paralel üç temiz kesik ve iki dilim. Testle doğrulanır. Önceki aşamadaki aday ve yol araması kalktı. |
| Vitrin | Oyunun çizim yüzeyiyle çizilir, yeni shader derlenmez. |
| Odak sesi | Kodla üretilen WAV medya öğesinde çalar, Media Session'a bağlanır. |

## Dördüncü aşama: iki eksende yarma

Üçüncü aşamadaki yontma ve yatay dilimleme kalktı.

| Konu | Karar |
|---|---|
| Düşme kuralı | İlk kesiğe yakın yöndeki kesikler parçayı ayakta bırakır. Yaklaşık 27 dereceden fazla sapan kesik ikinci eksendir, parçayı düşürür. |
| Sıra | En çok yedi parça yan yana durur, fazlası altlıktan taşar. |
| Şekiller | Düşen odunun kesiti puanlanır, kabuk payı cezası kalktı. Ortalamaya kütüğün en iyi odunu girer. |
| Günün kütüğü | Usta skoru 3: bir çatlak boyunca ikiye, sonra iki yarı başka çatlağa paralel. |

## Sonuç (4 Aralık 2026)

Altı aşama tamamlandı. Ölçüm: Intel UHD 620, 1280×800, Edge.

| Ölçüt | Hedef | Ölçülen |
|---|---|---|
| İndirme (gzip) | < 300 KB | yaklaşık 260 KB |
| Çizim çağrısı (gölge güncellemesi hariç) | < 60 | 26 |
| Üçgen (boş istif) | < 250 bin | 86 bin |
| Yarma hesabı | < 4 ms | ilk vuruşta 14 ms, sonra < 6 ms |
| Kare süresi | 16,7 ms | medyan 17 ms, %95'i 33 ms altında |

Yarma hesabı hedefin üstünde. Kare süresi bu GPU'da sınırda; yetişmediğinde çözünürlük otomatik düşer.
