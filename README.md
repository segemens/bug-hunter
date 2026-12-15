# 🐞 Bug Hunter

**Hatayı bul, böceği yakala.** Kısa Python kodlarında saklanan hatalı satırı süre bitmeden bulmaya çalıştığın, tarayıcıda oynanan bir hata ayıklama oyunu.

**▶ Oyna:** https://segemens.github.io/bug-hunter/

![Bug Hunter](og-image.png)


## Nasıl oynanır?

1. **Kolay**, **Orta** ya da **Zor** seviyeyi seç.
2. Ekrana kısa bir Python kodu gelir, içinde tam olarak **bir** hatalı satır vardır.
3. Süre bitmeden hatalı satıra tıkla (ya da `1`–`9` tuşlarını kullan).
4. Her sorudan sonra hatanın ne olduğu ve nasıl düzeltileceği açıklanır.

Her turda **8 soru** ve **3 can** var. Yanlış satıra tıklamak ya da sürenin bitmesi bir can götürür.

| Seviye | Süre | Konu |
|---|---|---|
| Kolay | 30 sn | Sözdizimi hataları: eksik `:`, girinti, parantez, yazım |
| Orta | 40 sn | Mantık hataları: yanlış döngü sınırı, ters koşul, unutulan girinti |
| Zor | 50 sn | Sinsi hatalar: değiştirilebilir varsayılan argüman, kayan nokta, sığ kopya |

## Özellikler

- Seviyeye göre ayrı soru havuzları, her turda karışık sıra
- Erken bulana süre bonusu, art arda doğru cevaplara kombo çarpanı (×2'ye kadar)
- Doğru ve yanlış cevaba göre animasyonlar ve sesler (Web Audio ile üretilir, ses dosyası yok)
- Süre azaldıkça gerginleşen kod editörü: önce turuncu uyarı, son 6 saniyede kırmızı alarm
- **Sıralama tablosu:** Google ile giriş, takma ad, seviye başına "Bu hafta" ve "Tüm zamanlar" tabloları (Firebase)
- Seviye başına kişisel rekor, ses tercihi tarayıcıda saklanır
- "BugOS" tasarımı: oyun, hayali bir bilgisayarın masaüstünde açık bir pencere gibi görünür; görev çubuğunda kalan süre ve canlı saat
- Telefon uyumlu, koyu tema
- "Hareketi azalt" ayarı açık olan cihazlarda animasyonlar kapanır

## Proje yapısı

```
bug-hunter/
├── index.html      # Sayfa iskeleti: başlangıç, oyun ve bitiş ekranları
├── style.css       # Görünüm, animasyonlar ve stres teması
├── oyun.js         # Oyun mantığı: süre, puan, can, ses, animasyon
├── sorular.json    # Soru havuzu (kolay / orta / zor)
├── siralama.js     # Sıralama tablosu: Firebase Authentication + Firestore
├── firestore.rules # Firestore güvenlik kuralları
├── favicon.svg     # Sekme ikonu
└── og-image.png    # Link paylaşıldığında görünen görsel
```

Derleme adımı yok, saf HTML, CSS ve JavaScript. Tek dış bağımlılık, sıralama için CDN'den yüklenen Firebase SDK'sı. Firebase'e ulaşılamazsa oyun yine çalışır, yalnızca sıralama devre dışı kalır.

## Yerelde çalıştırma

Oyun soruları `sorular.json` dosyasından `fetch` ile okuduğu için `index.html`'e çift tıklayarak açınca çalışmaz. Bir yerel sunucu gerekir:

```bash
# Python ile
python -m http.server 8000
# sonra tarayıcıda: http://localhost:8000
```

VS Code kullanıyorsan **Live Server** eklentisi de iş görür.

## Soru ekleme

Tüm sorular `sorular.json` içinde, seviyelere göre üç liste hâlinde durur. Yeni soru eklemek için ilgili listeye şu formatta bir nesne ekle:

```json
{
  "kod": [
    "def faktoriyel(n):",
    "    sonuc = 0",
    "    for i in range(1, n + 1):",
    "        sonuc *= i",
    "    return sonuc"
  ],
  "hata": 1,
  "aciklama": "Çarpım 0'dan başlarsa sonuç hep 0 olur. Başlangıç değeri 1 olmalı."
}
```

- `kod`: her satır ayrı bir metin. Girintiyi boşlukla yaz.
- `hata`: hatalı satırın numarası, **0'dan başlar** (ilk satır `0`).
- `aciklama`: cevaptan sonra gösterilen kısa açıklama.

Her kodda yalnızca **bir** hatalı satır olmasına dikkat et.

## Sıralama tablosu

Skorlar Firebase'de tutulur. Oyuncu başlangıç ekranındaki hesap kartından Google ile giriş yapar ve bir kez takma ad seçer; bundan sonra her turun skoru sıralamaya otomatik gönderilir. Giriş yapmadan da oynanabilir, tur sonunda yine giriş yapma seçeneği sunulur (`oyun.js`'deki `GIRIS_ZORUNLU = true` ile giriş zorunlu hâle getirilebilir). Veritabanında e-posta saklanmaz, tabloda yalnızca takma ad görünür.

**Veri yapısı**

| Yol | İçerik |
|---|---|
| `oyuncular/{uid}` | Hesabın takma adı (bir kez yazılır) |
| `nickler/{takmaAd}` | Takma adın sahibi (aynı adı iki kişi alamaz) |
| `siralama/{dönem}/{seviye}/{uid}` | En iyi skor. Dönem `tum` ya da `2026-H50` gibi ISO hafta |

**Kurulum (kendi Firebase projen için)**

1. Firebase konsolunda bir proje ve web uygulaması oluştur, `siralama.js`'deki `firebaseConfig`'i kendi bilgilerinle değiştir.
2. *Authentication → Sign-in method* bölümünden **Google**'ı aç. *Settings → Authorized domains* bölümüne sitenin alan adını ekle.
3. *Firestore Database* oluştur, `firestore.rules` içeriğini *Rules* sekmesine yapıştırıp **Publish** de.

**Güvenlik kuralları neyi sağlar?** Herkes tabloyu okuyabilir. Bir hesap yalnızca kendi kaydına, yalnızca daha yüksek bir skorla yazabilir. Skor, seviyenin teorik en yüksek puanını ve doğru sayısıyla mümkün olan puanı aşamaz. Takma ad benzersizdir ve sonradan değiştirilemez. Puan oyuncunun tarayıcısında hesaplandığı için kurallar hileyi zorlaştırır ama tamamen engelleyemez. Şüpheli kayıtlar Firebase konsolundan silinebilir.

`oyun.js`'de süreleri, soru sayısını ya da puanlamayı değiştirirsen `firestore.rules`'daki puan tavanlarını da güncelle.

## Ayarlar

`oyun.js` dosyasının başındaki değerlerle oyunu değiştirebilirsin:

- `SEVIYELER`: her seviyenin süresi, taban puanı ve açıklaması
- `TURDAKI_SORU_SAYISI`: bir turdaki soru sayısı (varsayılan `8`)
- `BASLANGIC_CANI`: can sayısı (varsayılan `3`)
- `GIRIS_ZORUNLU`: oynamadan önce giriş şartı (varsayılan `false`)
- `SANIYE_BASINA_BONUS`, `KOMBO_ARTISI`, `EN_YUKSEK_KOMBO`: puanlama (varsayılan `5`, `0.25`, `2`)
- `UYARI_SURE_ORANI`: uyarı temasının başladığı kalan süre oranı (varsayılan `0.4`)
- `KRITIK_SANIYE`: kırmızı alarmın başladığı saniye (varsayılan `6`)

## Yapımcı

**Egemen Turudioğlu** · [@segemens](https://github.com/segemens)
