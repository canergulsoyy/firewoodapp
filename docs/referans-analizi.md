# Referans analizi: screen.toys/firewood

İnceleme tarihi: 4 Aralık 2026. Yöntem: yayındaki HTML, CSS ve küçültülmüş JS paketinin okunması, asset boyutlarının HTTP başlıklarından ölçülmesi. Kod ve asset kopyalanmadı.

## Teknolojiler

| Katman | Kullanılan |
|---|---|
| Çizim | Three.js r183, `WebGLRenderer`, Neutral tone mapping |
| Derleme | Vite tarzı tek paket (1,08 MB, gzip 280 KB), framework yok |
| 3B fizik | cannon-es. Parçalar kutu, kütük altlığı silindir olarak çarpışıyor |
| İstifleme | planck.js (Box2D). Her istifte en çok 400 adımlık 2B simülasyon bir karede çözülüyor |
| Yarma | Genel amaçlı mesh dilimleme, ardından yüz sınıflandırma ve UV yeniden hesaplama |
| Modeller | GLB, KTX2/Basis doku (balta, altlık) |
| Işık | 1 yönlü ışık + ortam ışığı, 4096 px gölge haritası |
| Ağaç gölgesi | Güneşin önüne konan iki düzlemde oynayan `gobo.mp4` videosu |
| Çim | 10.000 instance, vertex shader'da rüzgâr, sahte ışık geçirgenliği |
| Son işlem | EffectComposer: RenderPass, BokehPass (41 örnek), OutputPass |
| Ses | Three.js konumsal ses, 32 MP3 |
| Barındırma | DigitalOcean App Platform, önünde Cloudflare |

## Oyun döngüsü

`SPAWNING → IDLE → SPLITTING → SETTLING → STACKING → SPAWNING`

Sürükleme kamerayı döndürür, dokunuş kütüğü kamera doğrultusunda yarar. Hacmi küçülen parçalar odun sayılıp fırlar, kütük bitince yay çizerek istife uçar.

## Yük

Yaklaşık 8,4 MB asset, 44 yükleme adımı. En büyük kalem 3,5 MB'lık altlık modeli.

## Güçlü yanlar

- Tek hareket, anında karşılık: kamera sarsıntısı, ses ve balta aynı anda.
- Tekrarlamayan ses seçimi.
- Hareketli yaprak gölgesi sahneyi canlı tutuyor.

## Zayıf yanlar ve bizim cevabımız

| Sorun | Çözüm |
|---|---|
| Uzun ilk yükleme | Sıfır doku, model ve ses dosyası; hepsi kodla üretilir |
| Genel mesh dilimleme kırılgan, ön ısıtma istiyor | Parça = 2B dışbükey çokgen × yükseklik. Yarma = çokgen kesme |
| Kesik yüzde UV hesabı ve dikişler | Katı doku: damar, pikselin kütükteki 3B konumundan hesaplanır |
| İstif için ikinci fizik motoru | Deterministik yerleştirme algoritması |
| Sahne derinlik için yeniden çiziliyor, 41 örnekli bulanıklık | Son işlem yok, sis ve ışıkla derinlik |
| Her kütük aynı, ilerleme kaydı yok | Her ağacın kendi geçmişi, kalıcı istif |
