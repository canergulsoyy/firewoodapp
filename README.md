# Korağaç

Tarayıcıda odun yarma oyunu. Kütüğü yar, ağacın geçmişini halkalarından oku, istifi doldur, ateşi besle.

```
npm install
npm run dev      # geliştirme
npm test         # çekirdek mantık testleri
npm run build    # dist/ klasörüne üretim derlemesi
```

`dist/` statiktir, herhangi bir sunucuya konabilir.

## Sunucuya kurma

Sunucuda yalnızca Docker gerekir. Alan adının A kaydı sunucuyu göstermeli, 80 ve 443 portları açık olmalı. `IP` ve `alanadin.com` yerine kendininkileri yaz:

```
npm run build
ssh root@IP "mkdir -p halka"
scp -r dist compose.yaml Caddyfile root@IP:halka/
ssh root@IP "cd halka && echo SITE=alanadin.com > .env && docker compose up -d"
```

`halka`, ilk kurulumun klasörüdür; kurulu sunucuda değiştirme, yoksa ikinci bir kurulum açılır. HTTPS sertifikası kendiliğinden alınır ve yenilenir. Güncellerken `npm run build` ve `scp -r dist root@IP:halka/` yeter.

Sunucuda 80 portunu kullanan başka bir site varsa `.env` dosyasına `SITE` yerine şunları yaz ve var olan web sunucusundan `127.0.0.1:8080` adresine yönlendir:

```
HTTP_PORT=127.0.0.1:8080
HTTPS_PORT=127.0.0.1:8443
```

## Ziyaretçi sayıları

Panel `alanadin.com/istatistik` adresindedir, girişle açılır ([GoatCounter](https://www.goatcounter.com), kendi sunucunda çalışır). Bir kez kurulur; parolayı kurulum sorar:

```
npm run build
scp compose.yaml Caddyfile istatistik.sh root@IP:halka/
ssh -t root@IP "cd halka && sh istatistik.sh eposta@adresin.com"
scp -r dist root@IP:halka/
```

`dist` en son gitsin; sayaç kurulmadan gelen oyuncu sayılmış işaretlenir ve kaybolur.

| Satır | Anlamı |
|---|---|
| `/` | Sayfa açılışı |
| `yeni-oyuncu` | İlk kez gelen oyuncu; bütün zamanların toplamı, toplam oyuncu sayısıdır |
| `gunluk-oyuncu` | O gün gelen oyuncu; günlük görünümde oku |
| `aylik-oyuncu` | O ay gelen oyuncu; takvim ayı seçerek oku |

"Totals" bu satırların toplamıdır, ziyaretçi sayısı değildir. Oyuncu, tarayıcı demektir: telefon ve bilgisayar iki oyuncu sayılır. Çerez ve kimlik yoktur; tarayıcı yalnızca en son ne zaman sayıldığını saklar.

## Oynanış

| Hareket | Fare ya da dokunma | Klavye |
|---|---|---|
| Çevir | Sürükle | Sol ve sağ ok |
| Yar | Parçaya dokun | Boşluk |
| Ateşe odun at | İstife, ateşe ya da düğmeye dokun | Düğmeye odaklan, Enter |

Kesik, dokunduğun parçadan baktığın yönde geçer. Aynı yöndeki kesikler parçaları ayakta bırakır. Kütüğü çevirip çapraz vurunca o parça düşer; hepsi düşünce odunlar istife girer. Çatlağa paralel vuruş temizdir. Budağa denk gelen ilk vuruşta balta saplanır.

Düşen her odunun kesiti üçgen, kare ve beşgenle karşılaştırılır. Puan = en iyi oturan düzgün çokgenle kesişim / birleşim. Rekorlar Best Shapes ekranında durur.

## Modlar

- **Günün kütüğü:** Herkes o gün aynı kütüğü yarar. Çatlağa paralel olmayan kesik iki vuruş ister; usta 3 vuruşta bitirir. Sonuç metin olarak paylaşılır.
- **Doğum yılın:** O yıl yaşayan bir ağaç gelir, yılın halkası odunda kırmızı görünür. Notlu hediye bağlantısı da buradan çıkar; not bağlantının içindedir, sunucuya gitmez.
- **Odak ateşi:** Dört odunla 25 dakika yanar. Sekme arkadayken de çıtırdar.

Paylaşılan bağlantılar sayfanın kendi adresini kullanır. Farklı bir adres için derlemede `VITE_SHARE_URL` ver.

## İklim verisi

`src/core/climate.json`, Bolu ormanlarının 1940'tan bu yana nisan-ağustos yağışını ve geç don sıcaklığını tutar (ERA5, [Open-Meteo](https://open-meteo.com), CC BY 4.0). Yılda bir, ekimden sonra `node scripts/climate.mjs` ile yenilenir.

## Nereyi değiştirmeli

| İstek | Dosya |
|---|---|
| Ağaç türleri ve olayları | `src/core/tree.ts` |
| Yağışın halkaya etkisi | `src/core/climate.ts` |
| Günün kütüğünün zorluğu | `src/core/strike.ts` |
| Odak süresi ve odun bedeli | `src/focus.ts` |
| Olay metinleri | `src/ui.ts` |
| Günün ışıkları | `src/render/environment.ts` içinde `PHASES` |
| Şekil puanı | `src/core/shapes.ts` |
| Ahşap renkleri ve kabuk | `src/render/woodMaterial.ts` |
| Sesler | `src/audio.ts` |
| Ziyaretçi sayımı | `src/stats.ts` |

`src/core` Three.js ve DOM kullanmaz, bu yüzden tarayıcısız test edilir.

Belgeler: [referans analizi](docs/referans-analizi.md), [geliştirme planı](docs/plan.md).
