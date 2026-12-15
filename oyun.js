// =====================================================================
// Bug Hunter · oyun.js
//
// Oyunun bütün davranışı burada: süre, puan, can, ses, animasyon,
// ekranlar arası geçiş ve sıralama kartlarının görünümü.
// Firebase (giriş ve veritabanı) ile konuşan kod ayrı dosyada: siralama.js
//
// DOSYANIN BÖLÜMLERİ (yukarıdan aşağıya)
//    1. Ayarlar
//    2. Sayfadaki elemanlar
//    3. Yardımcı fonksiyonlar
//    4. Ses
//    5. Animasyonlar
//    6. Seviye kartları ve kod renklendirme
//    7. Oyun akışı
//    8. Sıralama: ortak parçalar
//    9. Sıralama: bitiş ekranındaki kart
//   10. Sıralama: başlangıç ekranındaki hesap kartı
//   11. Sıralama: sıralama ekranı
//   12. Görev çubuğu: saat, tarih ve kalan süre
//   13. Olay dinleyicileri (tıklama, klavye)
//   14. Başlangıç
//
// BİR TURUN AKIŞI
//   turuBaslat → soruyuGoster → saatTiki (saniyede 10 kez) → cevapVer
//              → sonrakiAdim → (sonraki soru için soruyuGoster) ya da turuBitir
// =====================================================================

// Bütün kod bu süslü parantezlerin içinde. Böylece let ve const ile
// tanımladığımız değişkenler bu dosyaya özel kalır, başka scriptlerle karışmaz.
{

// ---------------------------------------------------------------------
// 1. AYARLAR
// Oyunu değiştirmek için genelde yalnızca bu bölüme dokunman yeterli.
// DİKKAT: Süre, taban puan, soru sayısı ya da puan formülü değişirse
// firestore.rules içindeki puan tavanlarını da güncellemelisin.
// ---------------------------------------------------------------------

const SEVIYELER = {
  kolay: {
    ad: "Kolay",
    renk: "var(--kolay-rengi)", // style.css'te tanımlı renk
    sureSaniye: 30,            // her soru için verilen süre
    tabanPuan: 100,            // doğru cevabın süre bonusu ve kombo eklenmeden önceki puanı
    zorlukNoktasi: 1,          // seviye kartında kaç nokta dolu görünsün (1–3)
    aciklama: "Sözdizimi hataları: eksik iki nokta, girinti, parantez, yazım."
  },
  orta: {
    ad: "Orta",
    renk: "var(--orta-rengi)",
    sureSaniye: 40,
    tabanPuan: 150,
    zorlukNoktasi: 2,
    aciklama: "Mantık hataları: yanlış döngü sınırı, ters koşul, unutulan girinti."
  },
  zor: {
    ad: "Zor",
    renk: "var(--zor-rengi)",
    sureSaniye: 50,
    tabanPuan: 200,
    zorlukNoktasi: 3,
    aciklama: "Sinsi hatalar: paylaşılan varsayılanlar, kayan nokta, sığ kopya."
  }
};

const TURDAKI_SORU_SAYISI = 8;
const BASLANGIC_CANI = 3;

// true yaparsan oynamak için önce giriş yapıp takma ad seçmek gerekir
const GIRIS_ZORUNLU = false;

// Puanlama: doğru cevap = (tabanPuan + kalanSaniye × SANIYE_BASINA_BONUS) × komboCarpani
const SANIYE_BASINA_BONUS = 5;
const KOMBO_ARTISI = 0.25;        // art arda her doğru cevapta çarpan bu kadar artar
const EN_YUKSEK_KOMBO = 2;        // çarpan en fazla bu olabilir

// Süre azaldıkça değişen "stres teması"
const UYARI_SURE_ORANI = 0.4;     // sürenin %40'ı kalınca turuncu uyarı
const KRITIK_SANIYE = 6;          // son 6 saniyede kırmızı alarm

// Oyun saati (kalan süre) kaç milisaniyede bir güncellensin
const SAAT_ARALIGI_MS = 100;

// Görev çubuğundaki gerçek saat kaç milisaniyede bir güncellensin
const GOREV_CUBUGU_SAATI_ARALIGI_MS = 1000;

// Firebase bu kadar sürede yüklenmezse sıralamayı devre dışı say
const SIRALAMA_BEKLEME_MS = 10000;

// Tarayıcı hafızasındaki (localStorage) kayıtların adları.
// Bunları değiştirirsen oyuncuların eski rekorları kaybolur.
const REKOR_KAYIT_ONEKI = "bugavcisi-rekor-";
const SES_KAYIT_ADI = "bugavcisi-ses";

// Tur sonunda gösterilen emoji özetindeki kareler
const KARE_DOGRU = "🟩";
const KARE_YANLIS = "🟥";
const KARE_SURE_DOLDU = "⬜";

// cevapVer() fonksiyonuna "kimse satır seçmedi, süre doldu" demek için verilen değer
const SURE_DOLDU = -1;

// Stres teması seviyeleri
const STRES_YOK = 0;
const STRES_UYARI = 1;
const STRES_KRITIK = 2;


// ---------------------------------------------------------------------
// 2. SAYFADAKİ ELEMANLAR
// index.html'deki id'ler kısa ve İngilizce kaldı (style.css de bazılarını
// kullanıyor). Kodda bu kısa id'ler yerine aşağıdaki okunaklı adları kullanıyoruz.
// ---------------------------------------------------------------------

function elemanGetir(id) {
  return document.getElementById(id);
}

const sayfa = {
  // Dört ekran: aynı anda yalnızca biri görünür
  baslangicEkrani: elemanGetir("start"),
  oyunEkrani: elemanGetir("play"),
  bitisEkrani: elemanGetir("end"),
  siralamaEkrani: elemanGetir("board"),

  // Editörün üstündeki oyun bilgisi şeridi (seviye, can, puan)
  ustBilgi: elemanGetir("hud"),
  seviyeYazisi: elemanGetir("hLevel"),
  canGostergesi: elemanGetir("hLives"),
  puanGostergesi: elemanGetir("hScore"),

  // Görev çubuğu (ekranın en altı)
  sesDugmesi: elemanGetir("mute"),
  gorevCubuguKalanSure: elemanGetir("gcKalan"),
  gorevCubuguSaati: elemanGetir("gcSaat"),
  gorevCubuguTarihi: elemanGetir("gcTarih"),

  // Başlangıç ekranı
  hesapKarti: elemanGetir("acct"),
  seviyeListesi: elemanGetir("levels"),
  siralamayiAcDugmesi: elemanGetir("openBoard"),

  // Oyun ekranı
  soruBasligi: elemanGetir("qTitle"),
  komboYazisi: elemanGetir("combo"),
  kodEditoru: elemanGetir("editor"),
  kalanSaniyeYazisi: elemanGetir("secs"),
  sureCubugu: elemanGetir("tbar"),
  kodSatirlari: elemanGetir("code"),
  geriBildirimKutusu: elemanGetir("fb"),
  geriBildirimBasligi: elemanGetir("fbTitle"),
  geriBildirimMetni: elemanGetir("fbText"),
  sonrakiDugmesi: elemanGetir("next"),

  // Bitiş ekranı
  bitisBasligi: elemanGetir("eTitle"),
  bitisPuani: elemanGetir("eScore"),
  bitisAltYazisi: elemanGetir("eSub"),
  sonucKareleri: elemanGetir("eShare"),
  siralamaKarti: elemanGetir("lb"),
  tekrarOynaDugmesi: elemanGetir("again"),
  seviyeDegistirDugmesi: elemanGetir("menu"),

  // Sıralama ekranı
  siralamayiKapatDugmesi: elemanGetir("closeBoard"),
  seviyeSekmeleri: elemanGetir("bLevels"),
  donemSekmeleri: elemanGetir("bPeriods"),
  tabloAlani: elemanGetir("bBody"),
  benimSkorumYazisi: elemanGetir("bMe"),

  // Pencerenin kayabilen iç kısmı
  pencereIcerigi: elemanGetir("pencereIcerigi"),

  // siralama.js'yi yükleyen <script> etiketi
  siralamaScripti: elemanGetir("srScript")
};

const TUM_EKRANLAR = [
  sayfa.baslangicEkrani,
  sayfa.oyunEkrani,
  sayfa.bitisEkrani,
  sayfa.siralamaEkrani
];


// ---------------------------------------------------------------------
// 3. YARDIMCI FONKSİYONLAR
// ---------------------------------------------------------------------

// Kullanıcıdan gelen bir metni HTML içine koymadan önce zararsız hâle getirir.
// Örneğin biri takma adını "<script>...</script>" yaparsa, bu kod çalışmaz,
// ekranda düz yazı olarak görünür. (Bu saldırının adı XSS.)
const HTML_OZEL_KARAKTERLER = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};
function guvenliMetin(metin) {
  return metin.replace(/[&<>"']/g, (karakter) => HTML_OZEL_KARAKTERLER[karakter]);
}

// Cihazda "hareketi azalt" erişilebilirlik ayarı açık mı?
// Açıksa uçan böcek ve kıvılcım gibi büyük animasyonları atlarız.
function hareketAzaltilmisMi() {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// localStorage: tarayıcının küçük not defteri. Sayfa kapansa da içindekiler kalır.
// Gizli sekmede bazı tarayıcılar buraya erişimi yasaklayıp hata fırlatır;
// oyun çökmesin diye try/catch kullanıyoruz.
function tarayicidanOku(anahtar, varsayilanDeger) {
  try {
    const deger = localStorage.getItem(anahtar);
    if (deger === null) {
      return varsayilanDeger;
    }
    return deger;
  } catch (hata) {
    return varsayilanDeger;
  }
}

function tarayiciyaYaz(anahtar, deger) {
  try {
    localStorage.setItem(anahtar, deger);
  } catch (hata) {
    // Yazılamadıysa yapacak bir şey yok, oyun devam etsin
  }
}

function rekoruOku(seviyeAdi) {
  const kayitliDeger = tarayicidanOku(REKOR_KAYIT_ONEKI + seviyeAdi, 0);
  // localStorage her şeyi metin olarak saklar, sayıya çeviriyoruz.
  // Kayıt bozuksa (sayı değilse) 0 kabul ediyoruz.
  return Number(kayitliDeger) || 0;
}

function rekoruKaydet(seviyeAdi, puan) {
  tarayiciyaYaz(REKOR_KAYIT_ONEKI + seviyeAdi, puan);
}

// Bir listenin karıştırılmış kopyasını döndürür (asıl liste değişmez).
// Yöntemin adı "Fisher–Yates": sondan başlayıp her elemanı,
// kendisinden önceki rastgele bir elemanla yer değiştirir.
function listeyiKaristir(liste) {
  const kopya = liste.slice();
  for (let i = kopya.length - 1; i > 0; i--) {
    const rastgeleSira = Math.floor(Math.random() * (i + 1));
    const gecici = kopya[i];
    kopya[i] = kopya[rastgeleSira];
    kopya[rastgeleSira] = gecici;
  }
  return kopya;
}

// Bir CSS animasyonunu (ör. titreme) baştan oynatır.
// Sınıfı kaldırıp hemen geri eklemek tek başına işe yaramaz, tarayıcı
// aradaki değişikliği fark etmez. offsetWidth'i okumak tarayıcıyı sayfayı
// yeniden hesaplamaya zorlar ve animasyon baştan başlar.
function animasyonuYenidenOynat(eleman, sinifAdi) {
  eleman.classList.remove(sinifAdi);
  void eleman.offsetWidth;
  eleman.classList.add(sinifAdi);
}


// ---------------------------------------------------------------------
// 4. SES
// Ses dosyası yok. Bütün sesler Web Audio ile kodda üretilir:
// belirli bir frekansta titreşen bir "osilatör" kısa süre çalınır.
// ---------------------------------------------------------------------

const Ses = {
  baglam: null,     // AudioContext: tarayıcının ses motoru (ilk tıklamada oluşturulur)
  acik: tarayicidanOku(SES_KAYIT_ADI, "1") === "1",

  // Tarayıcılar, kullanıcı bir şeye tıklamadan ses çalınmasına izin vermez.
  // Bu yüzden ses motorunu ilk tıklamada başlatıyoruz.
  hazirla() {
    try {
      if (!this.baglam) {
        const SesMotoru = window.AudioContext || window.webkitAudioContext;
        this.baglam = new SesMotoru();
      }
      if (this.baglam.state === "suspended") {
        this.baglam.resume();
      }
    } catch (hata) {
      this.baglam = null;
    }
  },

  // Tek bir nota çalar.
  //   frekans:  sesin inceliği (Hz). 440 = La notası
  //   gecikme:  kaç saniye sonra başlasın
  //   sure:     kaç saniye sürsün
  //   dalgaTipi: 'sine' (yumuşak), 'triangle', 'square' (8-bit), 'sawtooth' (sert)
  //   yukseklik: ses seviyesi (0–1)
  //   bitisFrekansi: verilirse ses bu frekansa doğru kayar ("vıııın" efekti)
  notaCal(frekans, gecikme, sure, { dalgaTipi = "sine", yukseklik = 0.18, bitisFrekansi = null } = {}) {
    if (!this.acik || !this.baglam) {
      return;
    }
    const baslangic = this.baglam.currentTime + gecikme;

    const osilator = this.baglam.createOscillator();
    osilator.type = dalgaTipi;
    osilator.frequency.setValueAtTime(frekans, baslangic);
    if (bitisFrekansi) {
      osilator.frequency.exponentialRampToValueAtTime(bitisFrekansi, baslangic + sure);
    }

    // Ses seviyesi: hızla açılır, süre boyunca yavaşça kısılır (çıt sesi olmasın diye)
    const sesAyari = this.baglam.createGain();
    sesAyari.gain.setValueAtTime(0.0001, baslangic);
    sesAyari.gain.exponentialRampToValueAtTime(yukseklik, baslangic + 0.015);
    sesAyari.gain.exponentialRampToValueAtTime(0.0001, baslangic + sure);

    osilator.connect(sesAyari).connect(this.baglam.destination);
    osilator.start(baslangic);
    osilator.stop(baslangic + sure + 0.02);
  },

  // Notaları belli aralıklarla art arda çalar
  melodiCal(frekanslar, notaAraligi, notaSuresi, secenekler) {
    for (let i = 0; i < frekanslar.length; i++) {
      this.notaCal(frekanslar[i], i * notaAraligi, notaSuresi, secenekler);
    }
  },

  dogruCevap(seri) {
    // Kombo büyüdükçe melodi her seferinde yarım ton incelir (en fazla 6 yarım ton).
    // Müzikte bir yarım ton yukarı çıkmak, frekansı 2^(1/12) ile çarpmaktır.
    const yarimTon = Math.min(seri - 1, 6);
    const incelmeOrani = Math.pow(2, yarimTon / 12);
    const doMiSolDo = [523, 659, 784, 1047];
    const frekanslar = doMiSolDo.map((frekans) => frekans * incelmeOrani);
    this.melodiCal(frekanslar, 0.07, 0.18, { dalgaTipi: "triangle", yukseklik: 0.2 });
  },

  yanlisCevap() {
    this.notaCal(220, 0, 0.32, { dalgaTipi: "sawtooth", yukseklik: 0.14, bitisFrekansi: 80 });
    this.notaCal(233, 0.02, 0.3, { dalgaTipi: "square", yukseklik: 0.06, bitisFrekansi: 90 });
  },

  sureDoldu() {
    this.melodiCal([440, 370, 311, 262], 0.12, 0.16, { dalgaTipi: "square", yukseklik: 0.09 });
  },

  saatTiki(kritikMi) {
    if (kritikMi) {
      this.notaCal(1250, 0, 0.05, { dalgaTipi: "square", yukseklik: 0.09 });
      // Kalp atışı gibi bir bas ses
      this.notaCal(70, 0, 0.18, { dalgaTipi: "sine", yukseklik: 0.25, bitisFrekansi: 45 });
    } else {
      this.notaCal(820, 0, 0.05, { dalgaTipi: "square", yukseklik: 0.035 });
    }
  },

  dugmeTiklamasi() {
    this.notaCal(660, 0, 0.06, { dalgaTipi: "triangle", yukseklik: 0.08 });
  },

  yeniRekor() {
    this.melodiCal([523, 659, 784, 1047, 784, 1047], 0.11, 0.22, { dalgaTipi: "triangle", yukseklik: 0.18 });
  },

  oyunKaybedildi() {
    this.melodiCal([392, 330, 262, 196], 0.18, 0.28, { dalgaTipi: "triangle", yukseklik: 0.15 });
  }
};

// Ses düğmesinin görünümünü (açık/kapalı) güncel duruma getirir
function sesDugmesiniGuncelle() {
  sayfa.sesDugmesi.classList.toggle("off", !Ses.acik);
  sayfa.sesDugmesi.setAttribute("aria-label", Ses.acik ? "Sesi kapat" : "Sesi aç");
  sayfa.sesDugmesi.setAttribute("aria-pressed", String(!Ses.acik));
}


// ---------------------------------------------------------------------
// 5. ANİMASYONLAR
// Hepsi aynı deseni izler:
//   1) Yeni bir eleman oluştur (böcek, kıvılcım ya da "+413" yazısı)
//   2) element.animate([...]) ile hareket ettir (Web Animations API)
//   3) Animasyon bitince (onfinish) elemanı sayfadan sil
// ---------------------------------------------------------------------

const BOCEK_BOYUTU_YARISI = 28;   // uçan böcek 56px; ortalamak için yarısı kadar kaydırıyoruz
const KIVILCIM_SAYISI = 14;

// Ekranın verilen noktasında uçacak bir böcek oluşturur
function ucanBocekOlustur(x, y) {
  const bocek = document.createElement("div");
  bocek.className = "fly";
  // index.html'deki <g id="bug"> çizimini yeniden kullanıyoruz
  bocek.innerHTML = '<svg viewBox="0 0 100 100"><use href="#bug"/></svg>';
  bocek.style.left = (x - BOCEK_BOYUTU_YARISI) + "px";
  bocek.style.top = (y - BOCEK_BOYUTU_YARISI) + "px";
  document.body.appendChild(bocek);
  return bocek;
}

// Bir kod satırının ekrandaki konumunu bulur (animasyonların çıkış noktası).
// Satırın %75'i kadar sağda, ama sağ kenara 50px'ten fazla yaklaşmadan.
function satirinKonumu(satirDugmesi) {
  const kutu = satirDugmesi.getBoundingClientRect();
  const x = kutu.left + Math.min(kutu.width * 0.75, kutu.width - 50);
  const y = kutu.top + kutu.height / 2;
  return { x: x, y: y };
}

// Verilen noktadan her yöne renkli kıvılcımlar saçar
function kivilcimSac(x, y, renkler) {
  for (let i = 0; i < KIVILCIM_SAYISI; i++) {
    const kivilcim = document.createElement("span");
    kivilcim.className = "spark";
    kivilcim.style.left = x + "px";
    kivilcim.style.top = y + "px";
    kivilcim.style.background = renkler[i % renkler.length];
    document.body.appendChild(kivilcim);

    // Rastgele bir yön (açı) ve uzaklık seç
    const aci = Math.random() * Math.PI * 2;
    const uzaklik = 50 + Math.random() * 60;
    const hedefX = Math.cos(aci) * uzaklik;
    const hedefY = Math.sin(aci) * uzaklik;

    const animasyon = kivilcim.animate(
      [
        { transform: "translate(-50%,-50%) scale(1)", opacity: 1 },
        { transform: `translate(calc(-50% + ${hedefX}px), calc(-50% + ${hedefY}px)) scale(0)`, opacity: 0 }
      ],
      { duration: 650 + Math.random() * 300, easing: "cubic-bezier(.2,.7,.3,1)" }
    );
    animasyon.onfinish = () => kivilcim.remove();
  }
}

// Ekranda yukarı doğru süzülüp kaybolan bir yazı gösterir ("+413", "−1 can")
function ucanYaziGoster(x, y, metin, sinifAdi) {
  const yazi = document.createElement("div");
  yazi.className = "pop " + sinifAdi;
  yazi.textContent = metin;
  yazi.style.left = x + "px";
  yazi.style.top = y + "px";
  document.body.appendChild(yazi);

  const animasyon = yazi.animate(
    [
      { transform: "translate(-50%,-50%) scale(.6)", opacity: 0 },
      { transform: "translate(-50%,-90%) scale(1.15)", opacity: 1, offset: 0.25 },
      { transform: "translate(-50%,-220%) scale(1)", opacity: 0 }
    ],
    { duration: 1100, easing: "ease-out" }
  );
  animasyon.onfinish = () => yazi.remove();
}

// Doğru cevap: editör yeşil yanar, puan yazısı çıkar ve böcek
// dönerek üst çubuktaki puan göstergesine uçar.
function bocekYakalandiAnimasyonu(hataliSatirDugmesi, kazanilanPuan) {
  const { x, y } = satirinKonumu(hataliSatirDugmesi);
  animasyonuYenidenOynat(sayfa.kodEditoru, "flash-ok");
  ucanYaziGoster(x, y - 10, "+" + kazanilanPuan, "ok");
  animasyonuYenidenOynat(sayfa.puanGostergesi, "bump");

  if (hareketAzaltilmisMi()) {
    return;
  }

  kivilcimSac(x, y, ["#f2a71b", "#2f9e5b", "#e8402c", "#ffffff"]);

  // Böceğin uçacağı hedef: puan göstergesinin ortası
  const bocek = ucanBocekOlustur(x, y);
  const puanKutusu = sayfa.puanGostergesi.getBoundingClientRect();
  const yataydaGidilecek = puanKutusu.left + puanKutusu.width / 2 - x;
  const dikeydeGidilecek = puanKutusu.top + puanKutusu.height / 2 - y;

  const animasyon = bocek.animate(
    [
      { transform: "scale(0) rotate(0deg)" },
      { transform: "scale(1.5) rotate(-20deg)", offset: 0.25 },
      { transform: "scale(1.1) rotate(15deg)", offset: 0.45 },
      { transform: `translate(${yataydaGidilecek}px, ${dikeydeGidilecek}px) scale(.25) rotate(540deg)`, opacity: 0.3 }
    ],
    { duration: 1150, easing: "cubic-bezier(.5,0,.6,1)" }
  );
  animasyon.onfinish = () => bocek.remove();
}

// Yanlış cevap ya da süre doldu: editör titrer, can göstergesi sarsılır
// ve böcek ekranın sağından kaçar.
// secilenSatirDugmesi, süre dolduysa null'dır.
function bocekKactiAnimasyonu(hataliSatirDugmesi, secilenSatirDugmesi) {
  animasyonuYenidenOynat(sayfa.kodEditoru, "shake");
  animasyonuYenidenOynat(sayfa.canGostergesi, "hit");

  if (secilenSatirDugmesi) {
    const konum = satirinKonumu(secilenSatirDugmesi);
    ucanYaziGoster(konum.x, konum.y, "−1 can", "bad");
  }

  if (hareketAzaltilmisMi()) {
    return;
  }

  const { x, y } = satirinKonumu(hataliSatirDugmesi);
  const bocek = ucanBocekOlustur(x, y);
  // Ekranın sağ kenarını 80px geçene kadar zikzak çizerek kaçsın
  const kacisMesafesi = window.innerWidth - x + 80;

  const animasyon = bocek.animate(
    [
      { transform: "scale(0) rotate(90deg)" },
      { transform: "scale(1.2) rotate(90deg)", offset: 0.15 },
      { transform: `translate(${kacisMesafesi * 0.3}px, -14px) rotate(75deg)`, offset: 0.4 },
      { transform: `translate(${kacisMesafesi * 0.6}px, 12px) rotate(105deg)`, offset: 0.7 },
      { transform: `translate(${kacisMesafesi}px, -8px) rotate(90deg)` }
    ],
    { duration: 1300, easing: "ease-in" }
  );
  animasyon.onfinish = () => bocek.remove();
}


// ---------------------------------------------------------------------
// 6. SEVİYE KARTLARI VE KOD RENKLENDİRME
// ---------------------------------------------------------------------

// sorular.json'dan yüklenen sorular: { kolay: [...], orta: [...], zor: [...] }
// Her soru: { kod: ["satır", ...], hata: hatalıSatırNo (0'dan başlar), aciklama: "..." }
let soruHavuzu = {};

// Başlangıç ekranındaki üç seviye kartını çizer
function seviyeKartlariniCiz() {
  let html = "";
  for (const seviyeAdi in SEVIYELER) {
    html += seviyeKartiHtml(seviyeAdi);
  }
  sayfa.seviyeListesi.innerHTML = html;
}

function seviyeKartiHtml(seviyeAdi) {
  const seviye = SEVIYELER[seviyeAdi];
  const rekor = rekoruOku(seviyeAdi);

  // Zorluk noktaları: dolu olanlar normal, boş olanlar "off" sınıfıyla
  let noktalar = "";
  for (let i = 1; i <= 3; i++) {
    const sinif = i <= seviye.zorlukNoktasi ? "" : "off";
    noktalar += `<i class="${sinif}"></i>`;
  }

  let altBilgi = `${soruHavuzu[seviyeAdi].length} soru · ${seviye.sureSaniye} sn`;
  if (rekor) {
    altBilgi += " · Rekor: " + rekor;
  }

  // data-s: tıklanınca hangi seviyenin başlayacağını buradan okuyoruz
  return `<button class="lvl" data-s="${seviyeAdi}" style="--c:${seviye.renk}">
      <span class="dot">${noktalar}</span>
      <h3>${seviye.ad}</h3><p>${seviye.aciklama}</p>
      <span class="meta">${altBilgi}</span></button>`;
}

// Renklendirilecek Python kelimeleri
const PYTHON_ANAHTAR_KELIMELERI = new Set([
  "def", "return", "if", "elif", "else", "for", "while", "in", "not", "and", "or", "is",
  "None", "True", "False", "import", "from", "as", "lambda", "global", "try", "except",
  "class", "pass", "break", "continue", "with"
]);
const PYTHON_YERLESIK_FONKSIYONLARI = new Set([
  "print", "len", "range", "sum", "max", "min", "round", "input", "str", "int", "float",
  "list", "dict", "set", "sorted", "enumerate", "zip", "abs"
]);

// Bir Python satırını parçalara ayıran kalıp (regex). Satır soldan sağa okunur;
// her parça aşağıdaki gruplardan ilk uyana göre sınıflandırılır:
//   yorum:  # ile başlayıp satır sonuna kadar giden kısım
//   metin:  "..." arasındaki yazı (kapanış tırnağı eksik olsa da)
//   sayi:   12 ya da 3.14
//   kelime: değişken adı, anahtar kelime ya da fonksiyon adı (Türkçe harfler dahil)
//   diger:  boşluk, parantez, operatör gibi geri kalan her şey
const PYTHON_PARCA_KALIBI =
  /(?<yorum>#.*$)|(?<metin>"(?:[^"\\]|\\.)*"?)|(?<sayi>\b\d+(?:\.\d+)?\b)|(?<kelime>[A-Za-z_çğıöşüÇĞİÖŞÜ][\wçğıöşüÇĞİÖŞÜ]*)|(?<diger>[^#"\w]+|.)/g;

// Bir Python satırını, renkli <span>'lerle süslenmiş HTML'e çevirir.
// Renkler style.css'teki cm/st/nu/kw/bi sınıflarından gelir.
function satiriRenklendir(satir) {
  let html = "";

  for (const parca of satir.matchAll(PYTHON_PARCA_KALIBI)) {
    const { yorum, metin, sayi, kelime, diger } = parca.groups;

    if (yorum) {
      html += `<span class="cm">${guvenliMetin(yorum)}</span>`;
    } else if (metin) {
      html += `<span class="st">${guvenliMetin(metin)}</span>`;
    } else if (sayi) {
      html += `<span class="nu">${guvenliMetin(sayi)}</span>`;
    } else if (kelime) {
      if (PYTHON_ANAHTAR_KELIMELERI.has(kelime)) {
        html += `<span class="kw">${kelime}</span>`;
      } else if (PYTHON_YERLESIK_FONKSIYONLARI.has(kelime)) {
        html += `<span class="bi">${kelime}</span>`;
      } else {
        html += guvenliMetin(kelime);
      }
    } else {
      html += guvenliMetin(diger);
    }
  }

  // Boş satır tamamen yok olmasın diye bir boşluk bırakıyoruz
  if (html === "") {
    return " ";
  }
  return html;
}


// ---------------------------------------------------------------------
// 7. OYUN AKIŞI
// ---------------------------------------------------------------------

// Oynanan turun bütün bilgileri bu nesnede tutulur (turuBaslat oluşturur).
// Oyun ekranında değilken de son turun bilgileri burada kalır.
let oyun = null;

// setInterval'in döndürdüğü numara; saati durdurmak için gerekiyor
let saatZamanlayicisi = null;

// Yeni bir tur başlatır. seviyeAdi: "kolay" | "orta" | "zor"
function turuBaslat(seviyeAdi) {
  Ses.hazirla();
  Ses.dugmeTiklamasi();

  const karisikSorular = listeyiKaristir(soruHavuzu[seviyeAdi]);

  oyun = {
    seviyeAdi: seviyeAdi,
    seviye: SEVIYELER[seviyeAdi],
    sorular: karisikSorular.slice(0, TURDAKI_SORU_SAYISI),
    soruSirasi: 0,              // kaçıncı sorudayız (0'dan başlar)
    puan: 0,
    can: BASLANGIC_CANI,
    seri: 0,                    // art arda kaç doğru cevap verildi (kombo için)
    sonucKareleri: [],          // her soru için 🟩 / 🟥 / ⬜
    soruCevaplandi: false,      // çift tıklamaya karşı kilit
    soruBaslangicZamani: 0,     // soru ekrana geldiği an (ms)
    sonTikSaniyesi: null,       // tik sesi her saniyede bir kez çalsın diye
    dogruSayisi: 0,             // tur sonunda hesaplanır
    siralamaKarti: null         // bitiş ekranındaki sıralama kartının durumu (bölüm 9)
  };

  sayfa.seviyeYazisi.textContent = oyun.seviye.ad;
  sayfa.seviyeYazisi.style.color = oyun.seviye.renk;
  sayfa.sureCubugu.style.background = oyun.seviye.renk;

  ekraniGoster(sayfa.oyunEkrani);
  soruyuGoster();
}

// Verilen ekranı gösterir, diğer ekranları gizler
function ekraniGoster(gosterilecekEkran) {
  for (const ekran of TUM_EKRANLAR) {
    ekran.hidden = (ekran !== gosterilecekEkran);
  }
  const oyunEkranindaMi = (gosterilecekEkran === sayfa.oyunEkrani);
  sayfa.ustBilgi.hidden = !oyunEkranindaMi;
  document.body.classList.toggle("oyunda", oyunEkranindaMi);
  stresTemasiniAyarla(STRES_YOK);
  // Sayfa kaymıyor, pencerenin içi kayıyor: yeni ekran en baştan görünsün
  sayfa.pencereIcerigi.scrollTop = 0;
}

// Süre azaldıkça sayfanın rengini değiştirir. Renkleri style.css belirler,
// biz yalnızca <body>'ye "warn" (uyarı) ve "crit" (kritik) sınıflarını ekleyip çıkarıyoruz.
function stresTemasiniAyarla(stresSeviyesi) {
  document.body.classList.toggle("warn", stresSeviyesi >= STRES_UYARI);
  document.body.classList.toggle("crit", stresSeviyesi >= STRES_KRITIK);
}

// Art arda doğru cevaplara göre puan çarpanı.
// İlk doğru ×1, ikincisi ×1.25, üçüncüsü ×1.5 ... en fazla ×2
function komboCarpani() {
  const ekstraSeri = Math.max(oyun.seri - 1, 0);
  const carpan = 1 + ekstraSeri * KOMBO_ARTISI;
  return Math.min(carpan, EN_YUKSEK_KOMBO);
}

// Üst çubuktaki can, puan ve kombo yazısını günceller
function ustBilgiyiGuncelle() {
  const doluCanlar = "●".repeat(oyun.can);
  const bosCanlar = "○".repeat(BASLANGIC_CANI - oyun.can);
  sayfa.canGostergesi.textContent = doluCanlar + bosCanlar;

  sayfa.puanGostergesi.textContent = oyun.puan + " puan";

  if (oyun.seri >= 2) {
    // 1.50 → "1.5", 2.00 → "2": sondaki gereksiz sıfırları siliyoruz
    const carpanYazisi = komboCarpani().toFixed(2).replace(/\.?0+$/, "");
    sayfa.komboYazisi.textContent = `Kombo ×${carpanYazisi}`;
  } else {
    sayfa.komboYazisi.textContent = "";
  }
}

function mevcutSoru() {
  return oyun.sorular[oyun.soruSirasi];
}

// Sıradaki soruyu ekrana koyar ve saati başlatır
function soruyuGoster() {
  const soru = mevcutSoru();
  const soruNumarasi = oyun.soruSirasi + 1;

  oyun.soruCevaplandi = false;
  oyun.sonTikSaniyesi = null;
  stresTemasiniAyarla(STRES_YOK);

  sayfa.soruBasligi.textContent = `Soru ${soruNumarasi} / ${oyun.sorular.length}`;

  // Kodun her satırı ayrı bir düğme olarak çiziliyor; tıklanabilmeleri bu sayede
  let satirlarHtml = "";
  for (let satirNo = 0; satirNo < soru.kod.length; satirNo++) {
    satirlarHtml += kodSatiriHtml(soru.kod[satirNo], satirNo);
  }
  sayfa.kodSatirlari.innerHTML = satirlarHtml;

  sayfa.geriBildirimKutusu.hidden = true;
  ustBilgiyiGuncelle();

  // Saati başlat. Kalan süreyi bir sayacı azaltarak değil, "başlangıçtan bu yana
  // ne kadar geçti" diye hesaplıyoruz (kalanSure fonksiyonu). Tarayıcı takılsa da süre kaymaz.
  oyun.soruBaslangicZamani = performance.now();
  clearInterval(saatZamanlayicisi);
  saatZamanlayicisi = setInterval(saatTiki, SAAT_ARALIGI_MS);
  saatTiki();
}

function kodSatiriHtml(satir, satirNo) {
  // Boş satırlar Tab tuşuyla seçilemesin (zaten tıklanınca da bir şey olmaz)
  const bosSatirMi = satir.trim() === "";
  const tabAyari = bosSatirMi ? 'tabindex="-1"' : "";
  // data-n: tıklanınca hangi satır olduğunu buradan okuyoruz
  return `<button class="ln" data-n="${satirNo}" ${tabAyari}><span class="n">${satirNo + 1}</span><code>${satiriRenklendir(satir)}</code></button>`;
}

// Bu soruda kalan süre (saniye). Sıfırın altına inmez.
function kalanSure() {
  const gecenSaniye = (performance.now() - oyun.soruBaslangicZamani) / 1000;
  return Math.max(0, oyun.seviye.sureSaniye - gecenSaniye);
}

// Kalan süreye göre stres seviyesini bulur
function stresSeviyesiniHesapla(kalan) {
  if (kalan <= KRITIK_SANIYE) {
    return STRES_KRITIK;
  }
  if (kalan / oyun.seviye.sureSaniye <= UYARI_SURE_ORANI) {
    return STRES_UYARI;
  }
  return STRES_YOK;
}

// Saniyede 10 kez çalışır: süre yazısını, süre çubuğunu ve stres temasını günceller
function saatTiki() {
  const kalan = kalanSure();
  const kalanTamSaniye = Math.ceil(kalan);

  sayfa.kalanSaniyeYazisi.textContent = kalanTamSaniye + " sn";
  sayfa.gorevCubuguKalanSure.textContent = dakikaSaniyeBiciminde(kalanTamSaniye);
  sayfa.sureCubugu.style.width = (kalan / oyun.seviye.sureSaniye * 100) + "%";

  const stresSeviyesi = stresSeviyesiniHesapla(kalan);
  stresTemasiniAyarla(stresSeviyesi);

  // Stres varsa her yeni saniyede bir kez tik sesi çal
  const yeniSaniyeyeGecildi = kalanTamSaniye !== oyun.sonTikSaniyesi;
  if (stresSeviyesi !== STRES_YOK && yeniSaniyeyeGecildi && kalan > 0) {
    oyun.sonTikSaniyesi = kalanTamSaniye;
    Ses.saatTiki(stresSeviyesi === STRES_KRITIK);
  }

  if (kalan <= 0) {
    cevapVer(SURE_DOLDU);
  }
}

// Oyuncu bir satır seçtiğinde (ya da süre dolduğunda) çağrılır.
// secilenSatir: seçilen satırın numarası (0'dan başlar) ya da SURE_DOLDU
function cevapVer(secilenSatir) {
  // Kilit: aynı soru iki kez cevaplanamaz (hızlı çift tıklama, süre biterken tıklama)
  if (oyun.soruCevaplandi) {
    return;
  }

  const soru = mevcutSoru();

  // Boş satıra tıklamak cevap sayılmaz
  if (secilenSatir !== SURE_DOLDU && soru.kod[secilenSatir].trim() === "") {
    return;
  }

  oyun.soruCevaplandi = true;
  clearInterval(saatZamanlayicisi);
  stresTemasiniAyarla(STRES_YOK);
  const kalan = kalanSure();

  // Bütün satırları kilitle ve hatalı satırı yeşile boya
  const satirDugmeleri = sayfa.kodSatirlari.querySelectorAll(".ln");
  for (const dugme of satirDugmeleri) {
    dugme.disabled = true;
  }
  const hataliSatirDugmesi = satirDugmeleri[soru.hata];
  hataliSatirDugmesi.classList.add("ok");

  let baslik;
  let kutuSinifi;
  if (secilenSatir === soru.hata) {
    baslik = dogruCevabiIsle(kalan, hataliSatirDugmesi);
    kutuSinifi = "good";
  } else {
    baslik = yanlisCevabiIsle(soru, satirDugmeleri, secilenSatir);
    kutuSinifi = "miss";
  }

  ustBilgiyiGuncelle();
  geriBildirimiGoster(baslik, kutuSinifi, soru.aciklama);
}

// Puanı ekler, ses ve animasyonu oynatır. Geri bildirim başlığını döndürür.
function dogruCevabiIsle(kalan, hataliSatirDugmesi) {
  oyun.seri++;

  const sureBonusu = Math.ceil(kalan) * SANIYE_BASINA_BONUS;
  const kazanilanPuan = Math.round((oyun.seviye.tabanPuan + sureBonusu) * komboCarpani());
  oyun.puan += kazanilanPuan;
  oyun.sonucKareleri.push(KARE_DOGRU);

  Ses.dogruCevap(oyun.seri);
  bocekYakalandiAnimasyonu(hataliSatirDugmesi, kazanilanPuan);

  return `Yakaladın! +${kazanilanPuan} puan`;
}

// Can düşürür, seriyi sıfırlar, ses ve animasyonu oynatır. Geri bildirim başlığını döndürür.
function yanlisCevabiIsle(soru, satirDugmeleri, secilenSatir) {
  oyun.seri = 0;
  oyun.can--;

  const hataliSatirNumarasi = soru.hata + 1;   // ekranda satırlar 1'den başlıyor
  let baslik;
  let secilenSatirDugmesi = null;

  if (secilenSatir === SURE_DOLDU) {
    oyun.sonucKareleri.push(KARE_SURE_DOLDU);
    baslik = `Süre doldu! Böcek ${hataliSatirNumarasi}. satırdaydı`;
    Ses.sureDoldu();
  } else {
    secilenSatirDugmesi = satirDugmeleri[secilenSatir];
    secilenSatirDugmesi.classList.add("bad");
    oyun.sonucKareleri.push(KARE_YANLIS);
    baslik = `Kaçtı! Böcek ${hataliSatirNumarasi}. satırdaydı`;
    Ses.yanlisCevap();
  }

  bocekKactiAnimasyonu(satirDugmeleri[soru.hata], secilenSatirDugmesi);
  return baslik;
}

// Canlar bitti mi ya da son soruda mıyız?
function turSonuMu() {
  const canKalmadi = oyun.can <= 0;
  const sonSorudayiz = oyun.soruSirasi >= oyun.sorular.length - 1;
  return canKalmadi || sonSorudayiz;
}

// Kodun altındaki açıklama kutusunu gösterir
function geriBildirimiGoster(baslik, kutuSinifi, aciklama) {
  sayfa.geriBildirimKutusu.className = "fb " + kutuSinifi;
  sayfa.geriBildirimBasligi.textContent = baslik;
  sayfa.geriBildirimMetni.textContent = aciklama;
  sayfa.sonrakiDugmesi.textContent = turSonuMu() ? "Sonucu gör" : "Sonraki";
  sayfa.geriBildirimKutusu.hidden = false;
  sayfa.sonrakiDugmesi.focus({ preventScroll: true });
  sayfa.geriBildirimKutusu.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

// "Sonraki" düğmesine basılınca: sıradaki soruya geç ya da turu bitir
function sonrakiAdim() {
  if (!oyun || !oyun.soruCevaplandi) {
    return;
  }
  Ses.dugmeTiklamasi();

  if (turSonuMu()) {
    turuBitir();
    return;
  }
  oyun.soruSirasi++;
  soruyuGoster();
}

// Tur sonu: rekoru kontrol et, bitiş ekranını göster, skoru sıralamaya göndermeyi dene
function turuBitir() {
  clearInterval(saatZamanlayicisi);

  oyun.dogruSayisi = oyun.sonucKareleri.filter((kare) => kare === KARE_DOGRU).length;

  const eskiRekor = rekoruOku(oyun.seviyeAdi);
  const yeniRekorMu = oyun.puan > eskiRekor;
  if (yeniRekorMu) {
    rekoruKaydet(oyun.seviyeAdi, oyun.puan);
  }

  const canlarBitti = oyun.can <= 0;

  if (canlarBitti) {
    sayfa.bitisBasligi.textContent = "Böcekler kazandı bu sefer";
  } else if (yeniRekorMu) {
    sayfa.bitisBasligi.textContent = "Yeni rekor!";
  } else {
    sayfa.bitisBasligi.textContent = "Tur bitti!";
  }

  sayfa.bitisPuani.textContent = oyun.puan + " puan";

  let altYazi = `${oyun.seviye.ad} seviye · ${oyun.sonucKareleri.length} sorudan ${oyun.dogruSayisi} doğru`;
  if (!yeniRekorMu) {
    altYazi += ` · Rekor: ${eskiRekor}`;
  }
  sayfa.bitisAltYazisi.textContent = altYazi;

  sayfa.sonucKareleri.textContent = oyun.sonucKareleri.join("");

  oyun.siralamaKarti = { durum: "bekliyor" };
  ekraniGoster(sayfa.bitisEkrani);
  seviyeKartlariniCiz();          // başlangıç ekranındaki rekor yazısı güncellensin
  siralamaKartiniIlerlet();

  if (canlarBitti) {
    Ses.oyunKaybedildi();
  } else if (yeniRekorMu) {
    Ses.yeniRekor();
    rekorKutlamasi();
  }
}

// Bitiş puanının etrafında kıvılcım patlatır
function rekorKutlamasi() {
  if (hareketAzaltilmisMi()) {
    return;
  }
  // Bitiş ekranı daha yeni göründü; konumunu ölçebilmek için
  // tarayıcının ekranı çizmesini bekliyoruz (requestAnimationFrame)
  requestAnimationFrame(() => {
    const puanKutusu = sayfa.bitisPuani.getBoundingClientRect();
    const ortaX = puanKutusu.left + puanKutusu.width / 2;
    const ortaY = puanKutusu.top + puanKutusu.height / 2;
    kivilcimSac(ortaX, ortaY, ["#f2a71b", "#e8402c", "#2f9e5b", "#ee6a2c"]);
  });
}


// ---------------------------------------------------------------------
// 8. SIRALAMA: ORTAK PARÇALAR
// Firebase ile konuşan kod siralama.js'de. O dosya hazır olunca
// fonksiyonlarını window.Siralama nesnesine koyar.
// Firebase hiç yüklenemeyebilir (internet yok, engelleyici eklenti...).
// Bu yüzden siralamaServisi() her zaman null dönebilir ve her yerde bunu kontrol ediyoruz.
// Böylece sıralama çalışmasa bile oyun oynanabilir.
// ---------------------------------------------------------------------

function siralamaServisi() {
  return window.Siralama || null;
}

// Firebase yüklenemediyse true olur ("bağlanılıyor" yerine "bağlanılamıyor" yazmak için)
let siralamaYuklenemedi = false;

function aktifOyuncu() {
  const servis = siralamaServisi();
  if (!servis) {
    return null;
  }
  return servis.aktifOyuncuyuGetir();
}

// Oyuncu giriş yapıp takma adını da seçmiş mi?
function girisTamamMi() {
  const oyuncu = aktifOyuncu();
  return Boolean(oyuncu && oyuncu.takmaAd);
}

// Firebase hatalarını oyuncunun anlayacağı bir mesaja çevirir.
// Oyuncu giriş penceresini kendisi kapattıysa mesaj göstermeye gerek yok, null döner.
function hataMesajiOlustur(hata) {
  let hataKodu = "";
  if (hata) {
    hataKodu = hata.code || hata.message || "";
  }

  if (hataKodu.includes("popup-closed") || hataKodu.includes("cancelled-popup")) {
    return null;
  }
  if (hataKodu.includes("popup-blocked")) {
    return "Tarayıcın giriş penceresini engelledi. Açılır pencerelere izin verip tekrar dene.";
  }
  if (hataKodu.includes("unauthorized-domain")) {
    return "Bu adres Firebase'de yetkili değil (Authentication → Settings → Authorized domains).";
  }
  if (hataKodu.includes("network") || hataKodu.includes("unavailable")) {
    return "İnternet bağlantısı kurulamadı. Biraz sonra tekrar dene.";
  }
  return "Bir şeyler ters gitti. Tekrar dener misin?";
}

// takmaAdAl() fonksiyonunun fırlattığı hataları mesaja çevirir
function takmaAdHataMesaji(hata) {
  if (hata.message === "gecersiz") {
    return "Takma ad 3–16 karakter olmalı; sadece harf, rakam, _ ve - kullanabilirsin.";
  }
  if (hata.message === "alinmis") {
    return "Bu takma ad alınmış, başka bir tane dene.";
  }
  return hataMesajiOlustur(hata) || "Kaydedilemedi.";
}

// Hata mesajı varsa kırmızı bir paragraf olarak döndürür, yoksa boş metin
function hataParagrafi(mesaj) {
  if (!mesaj) {
    return "";
  }
  return `<p class="err">${guvenliMetin(mesaj)}</p>`;
}

// Takma ad formu (bitiş ekranındaki kartta ve başlangıçtaki hesap kartında kullanılıyor)
const TAKMA_AD_IPUCU = '<p class="hint">3–16 karakter: harf, rakam, _ ve -. Takma ad sonradan değiştirilemez.</p>';

// Skor listesini HTML tablosuna çevirir. Oyuncunun kendi satırı "mine" sınıfıyla vurgulanır.
function skorTablosuHtml(liste, benimUid) {
  if (liste.length === 0) {
    return '<p class="empty">Henüz kimse yok. İlk sen ol!</p>';
  }

  let satirlar = "";
  for (let i = 0; i < liste.length; i++) {
    const kayit = liste[i];
    const benimSatirimMi = kayit.uid === benimUid;
    // Veritabanından gelen değerlere güvenmiyoruz: metni kaçışla, sayıyı sayıya çevir
    const takmaAd = guvenliMetin(String(kayit.takmaAd));
    const dogruSayisi = Number(kayit.dogruSayisi) || 0;
    const puan = Number(kayit.puan) || 0;

    satirlar += `<tr class="${benimSatirimMi ? "mine" : ""}">`
      + `<td>${i + 1}</td>`
      + `<td>${takmaAd}</td>`
      + `<td class="num">${dogruSayisi}/${TURDAKI_SORU_SAYISI}</td>`
      + `<td class="num">${puan}</td>`
      + `</tr>`;
  }

  return '<table class="tbl"><thead><tr><th>#</th><th>Oyuncu</th><th class="num">Doğru</th><th class="num">Puan</th></tr></thead>'
    + `<tbody>${satirlar}</tbody></table>`;
}


// ---------------------------------------------------------------------
// 9. SIRALAMA: BİTİŞ EKRANINDAKİ KART
//
// Bu kart bir "durum makinesi". Durumu oyun.siralamaKarti.durum'da tutuyoruz:
//   "bekliyor"     → tur yeni bitti, ne yapılacağına henüz bakılmadı
//   "yetersiz"     → hiç doğru cevap yok, sıralamaya girilemez
//   "giris"        → giriş yapılmamış, "Google ile giriş yap" düğmesi gösterilir
//   "takmaAd"      → giriş yapılmış ama takma ad seçilmemiş
//   "gonderiliyor" → skor Firebase'e gönderiliyor
//   "tamam"        → skor gönderildi, sıra ve ilk 5 gösterilir
//   "hata"         → gönderim başarısız, "Tekrar dene" düğmesi gösterilir
//
// siralamaKartiniIlerlet() her çağrıldığında duruma bakar, ilerleyebildiği
// yere kadar ilerler; siralamaKartiniCiz() o durumun görüntüsünü çizer.
// ---------------------------------------------------------------------

async function siralamaKartiniIlerlet() {
  // Bitiş ekranında değilsek yapacak bir şey yok
  if (!oyun || !oyun.siralamaKarti || sayfa.bitisEkrani.hidden) {
    return;
  }

  const servis = siralamaServisi();
  const oyuncu = aktifOyuncu();
  const kart = oyun.siralamaKarti;

  if (oyun.dogruSayisi < 1) {
    oyun.siralamaKarti = { durum: "yetersiz" };
    siralamaKartiniCiz();
    return;
  }

  // Firebase henüz yüklenmedi (ya da hiç yüklenemedi)
  if (!servis) {
    siralamaKartiniCiz();
    return;
  }

  if (!oyuncu) {
    // Durum zaten "giris" ise dokunmuyoruz ki varsa hata mesajı silinmesin
    if (kart.durum !== "giris") {
      oyun.siralamaKarti = { durum: "giris" };
    }
    siralamaKartiniCiz();
    return;
  }

  // Gönderim sürüyorsa ya da bittiyse ikinci kez gönderme
  if (kart.durum === "gonderiliyor" || kart.durum === "tamam") {
    siralamaKartiniCiz();
    return;
  }

  if (!oyuncu.takmaAd) {
    if (kart.durum !== "takmaAd") {
      oyun.siralamaKarti = { durum: "takmaAd" };
    }
    siralamaKartiniCiz();
    return;
  }

  // Her şey hazır: skoru gönder
  oyun.siralamaKarti = { durum: "gonderiliyor" };
  siralamaKartiniCiz();

  try {
    const sonuc = await servis.skorGonder(oyun.seviyeAdi, oyun.puan, oyun.dogruSayisi);
    const ilkBes = await servis.enIyileriGetir(oyun.seviyeAdi, servis.haftaAnahtari(), 5);
    oyun.siralamaKarti = { durum: "tamam", sonuc: sonuc, ilkBes: ilkBes };
  } catch (hata) {
    console.error(hata);
    oyun.siralamaKarti = { durum: "hata", mesaj: hataMesajiOlustur(hata) || "Gönderilemedi." };
  }
  siralamaKartiniCiz();
}

function siralamaKartiniCiz() {
  if (!oyun || !oyun.siralamaKarti) {
    return;
  }

  const kart = oyun.siralamaKarti;
  const servis = siralamaServisi();
  let html = "<h3>Sıralama</h3>";

  if (kart.durum === "yetersiz") {
    html += "<p>Sıralamaya girmek için en az bir doğru cevap gerekiyor.</p>";
  } else if (!servis) {
    html += baglantiYokHtml();
  } else if (kart.durum === "giris") {
    html += girisIstegiHtml(kart.mesaj);
  } else if (kart.durum === "takmaAd") {
    html += bitisTakmaAdFormuHtml(kart.mesaj);
  } else if (kart.durum === "gonderiliyor") {
    html += '<p class="muted">Skorun gönderiliyor…</p>';
  } else if (kart.durum === "hata") {
    html += `<p class="err">${guvenliMetin(kart.mesaj)}</p><button class="btn" id="lbRetry">Tekrar dene</button>`;
  } else if (kart.durum === "tamam") {
    html += gonderimSonucuHtml(kart.sonuc, kart.ilkBes);
  }

  // Sıralama ekranına geçiş bağlantısı (Firebase yüklenmediyse gösterme)
  if (kart.durum === "yetersiz" || servis) {
    html += '<button class="link" id="lbAll">Tüm sıralamayı gör</button>';
  }

  sayfa.siralamaKarti.innerHTML = html;

  // Takma ad formu çizildiyse imleci kutuya koy (çizim bittikten hemen sonra)
  if (kart.durum === "takmaAd") {
    setTimeout(() => {
      const kutu = elemanGetir("nickIn");
      if (kutu) {
        kutu.focus({ preventScroll: true });
      }
    }, 0);
  }
}

function baglantiYokHtml() {
  if (siralamaYuklenemedi) {
    return "<p>Sıralamaya şu an bağlanılamıyor. Skorun yine de bu tarayıcıdaki rekorlarına kaydedildi.</p>";
  }
  return '<p class="muted">Sıralamaya bağlanılıyor…</p>';
}

function girisIstegiHtml(hataMesaji) {
  return `<p>Skorunu haftalık ve tüm zamanların sıralamasına göndermek için Google hesabınla giriş yap. Tabloda yalnızca seçeceğin takma ad görünür.</p>
      <button class="btn" id="lbLogin">Google ile giriş yap</button>${hataParagrafi(hataMesaji)}`;
}

function bitisTakmaAdFormuHtml(hataMesaji) {
  return `<form id="lbNick" class="nick">
      <label for="nickIn">Sıralamada görünecek takma adın</label>
      <div class="row"><input id="nickIn" maxlength="16" autocomplete="nickname" placeholder="ör. bugavcisi_42" required>
      <button class="btn" type="submit">Kaydet ve gönder</button></div>
      ${TAKMA_AD_IPUCU}
      ${hataParagrafi(hataMesaji)}</form>`;
}

// Skor gönderildikten sonra: hangi sıradasın + bu haftanın ilk 5'i
function gonderimSonucuHtml(sonuc, ilkBes) {
  const oyuncu = aktifOyuncu();

  let ozet;
  if (sonuc.buHafta.rekorKirildi) {
    ozet = "Skorun kaydedildi!";
  } else {
    ozet = "Bu skor haftalık rekorunu geçmedi.";
  }
  ozet += " " + siraBilgisi("Bu hafta", sonuc.buHafta) + " · " + siraBilgisi("Tüm zamanlar", sonuc.tumZamanlar);

  let takmaAd = "";
  if (oyuncu && oyuncu.takmaAd) {
    takmaAd = oyuncu.takmaAd;
  }
  const benimUid = oyuncu ? oyuncu.uid : null;

  return `<p>${ozet}</p>
      <p class="sub2">${guvenliMetin(oyun.seviye.ad)} · Bu haftanın ilk 5'i</p>${skorTablosuHtml(ilkBes, benimUid)}
      <p class="who">${guvenliMetin(takmaAd)} olarak giriş yaptın · <button class="link" id="lbOut">Çıkış yap</button></p>`;
}

function siraBilgisi(donemAdi, donemSonucu) {
  if (donemSonucu.rekorKirildi) {
    return `${donemAdi}: <b>${donemSonucu.sira}. sıradasın</b>`;
  }
  return `${donemAdi}: en iyi skorun ${donemSonucu.enIyiPuan}, <b>${donemSonucu.sira}. sıra</b>`;
}

async function bitisKartindanGirisYap() {
  Ses.dugmeTiklamasi();
  try {
    await siralamaServisi().girisYap();
    siralamaKartiniIlerlet();
  } catch (hata) {
    console.error(hata);
    oyun.siralamaKarti = { durum: "giris", mesaj: hataMesajiOlustur(hata) };
    siralamaKartiniCiz();
  }
}

async function bitisKartindanTakmaAdKaydet(form) {
  const kutu = elemanGetir("nickIn");
  const takmaAd = kutu.value.trim();
  const kaydetDugmesi = form.querySelector("button");
  kaydetDugmesi.disabled = true;

  try {
    await siralamaServisi().takmaAdAl(takmaAd);
    siralamaKartiniIlerlet();
  } catch (hata) {
    oyun.siralamaKarti = { durum: "takmaAd", mesaj: takmaAdHataMesaji(hata) };
    siralamaKartiniCiz();
    // Kart yeniden çizilince kutu boşalır; yazılanı geri koy
    elemanGetir("nickIn").value = takmaAd;
  }
}


// ---------------------------------------------------------------------
// 10. SIRALAMA: BAŞLANGIÇ EKRANINDAKİ HESAP KARTI
// Üç hâli var: giriş yapılmamış → takma ad seçilmemiş → hoş geldin
// ---------------------------------------------------------------------

const hesapKartiDurumu = {
  mesaj: "",          // gösterilecek hata mesajı
  bekliyor: false     // giriş/kayıt sürerken düğmeler kilitli olsun
};

function hesapKartiniCiz() {
  const servis = siralamaServisi();
  const oyuncu = aktifOyuncu();

  let html;
  if (!servis) {
    if (siralamaYuklenemedi) {
      html = '<p class="muted">Sıralamaya şu an bağlanılamıyor. Misafir olarak oynayabilirsin.</p>';
    } else {
      html = '<p class="muted">Hesap bilgileri yükleniyor…</p>';
    }
  } else if (!oyuncu) {
    html = hesapGirisHtml();
  } else if (!oyuncu.takmaAd) {
    html = hesapTakmaAdFormuHtml();
  } else {
    html = `<div class="acrow"><p class="hi">Hoş geldin, <b>${guvenliMetin(oyuncu.takmaAd)}</b>! Skorların sıralamaya otomatik gönderilecek.</p>
      <button class="link" id="acOut">Çıkış yap</button></div>`;
  }

  html += hataParagrafi(hesapKartiDurumu.mesaj);

  // Oyuncu takma ad kutusuna yazarken kart yeniden çizilirse yazdıkları
  // ve imleç kaybolmasın: önce kutudaki yazıyı sakla, çizdikten sonra geri koy.
  let yazilanTakmaAd = null;
  const odaktakiEleman = document.activeElement;
  if (odaktakiEleman && odaktakiEleman.id === "acNickIn") {
    yazilanTakmaAd = odaktakiEleman.value;
  }

  sayfa.hesapKarti.innerHTML = html;
  sayfa.hesapKarti.classList.toggle("ok", girisTamamMi());

  const yeniKutu = elemanGetir("acNickIn");
  if (yazilanTakmaAd !== null && yeniKutu) {
    yeniKutu.value = yazilanTakmaAd;
    yeniKutu.focus({ preventScroll: true });
  }
}

function hesapGirisHtml() {
  let aciklama = "Google hesabınla giriş yap, bir takma ad seç; skorların haftalık ve tüm zamanların tablosuna otomatik girsin.";
  if (!GIRIS_ZORUNLU) {
    aciklama += " İstersen giriş yapmadan da oynayabilirsin.";
  }
  const kilit = hesapKartiDurumu.bekliyor ? " disabled" : "";
  return `<div class="acrow"><div><h3>Sıralamaya katıl</h3>
      <p>${aciklama}</p></div>
      <button class="btn" id="acLogin"${kilit}>Google ile giriş yap</button></div>`;
}

function hesapTakmaAdFormuHtml() {
  const kilit = hesapKartiDurumu.bekliyor ? " disabled" : "";
  return `<form id="acNick" class="nick"><h3>Son bir adım: takma adını seç</h3>
      <label for="acNickIn">Sıralamada herkes bu adı görecek</label>
      <div class="row"><input id="acNickIn" maxlength="16" autocomplete="nickname" placeholder="ör. bugavcisi_42" required>
      <button class="btn" type="submit"${kilit}>Kaydet</button></div>
      ${TAKMA_AD_IPUCU}</form>
      <button class="link" id="acOut">Başka hesapla giriş yap</button>`;
}

async function hesapKartindanGirisYap() {
  Ses.hazirla();
  Ses.dugmeTiklamasi();
  hesapKartiDurumu.mesaj = "";
  hesapKartiDurumu.bekliyor = true;
  hesapKartiniCiz();

  try {
    await siralamaServisi().girisYap();
  } catch (hata) {
    console.error(hata);
    hesapKartiDurumu.mesaj = hataMesajiOlustur(hata) || "";
  }

  hesapKartiDurumu.bekliyor = false;
  hesapKartiniCiz();
}

async function hesapKartindanTakmaAdKaydet() {
  const takmaAd = elemanGetir("acNickIn").value.trim();

  hesapKartiDurumu.mesaj = "";
  hesapKartiDurumu.bekliyor = true;
  hesapKartiniCiz();
  elemanGetir("acNickIn").value = takmaAd;

  try {
    await siralamaServisi().takmaAdAl(takmaAd);
  } catch (hata) {
    hesapKartiDurumu.mesaj = takmaAdHataMesaji(hata);
  }

  hesapKartiDurumu.bekliyor = false;
  hesapKartiniCiz();

  // Kayıt başarısızsa form hâlâ ekranda; yazılanı geri koy
  const kutu = elemanGetir("acNickIn");
  if (kutu) {
    kutu.value = takmaAd;
  }
}


// ---------------------------------------------------------------------
// 11. SIRALAMA: SIRALAMA EKRANI
// ---------------------------------------------------------------------

const siralamaEkraniDurumu = {
  seviyeAdi: "kolay",
  donem: "hafta",                             // "hafta" ya da "tum"
  sonIstekNo: 0,                              // eski cevapları ayıklamak için (aşağıya bak)
  geriDonulecekEkran: sayfa.baslangicEkrani   // "Geri dön" düğmesi nereye götürsün
};

// Sıralama ekranını açar. Seviye ya da dönem verilmezse en son seçilenler kalır.
function siralamaEkraniniAc(seviyeAdi, donem) {
  if (seviyeAdi) {
    siralamaEkraniDurumu.seviyeAdi = seviyeAdi;
  }
  if (donem) {
    siralamaEkraniDurumu.donem = donem;
  }

  // Bitiş ekranından geldiysek oraya, yoksa başlangıç ekranına dönülsün
  if (sayfa.bitisEkrani.hidden) {
    siralamaEkraniDurumu.geriDonulecekEkran = sayfa.baslangicEkrani;
  } else {
    siralamaEkraniDurumu.geriDonulecekEkran = sayfa.bitisEkrani;
  }

  ekraniGoster(sayfa.siralamaEkrani);
  siralamaTablosunuCiz();
}

function siralamaEkraniniKapat() {
  Ses.dugmeTiklamasi();
  const hedefEkran = siralamaEkraniDurumu.geriDonulecekEkran;
  ekraniGoster(hedefEkran);
  if (hedefEkran === sayfa.bitisEkrani) {
    siralamaKartiniCiz();
  }
}

// Seçili seviye ve dönemin tablosunu Firebase'den çekip çizer.
//
// Neden sonIstekNo var? Oyuncu "Kolay"a sonra hemen "Zor"a tıklarsa iki istek
// birden yola çıkar. Kolay'ın cevabı daha geç gelirse ekranda yanlış tablo kalır.
// Her istek bir numara alır; gelen cevap en son isteğe ait değilse çöpe atılır.
// (Bu tür hatalara "race condition", yani yarış durumu denir.)
async function siralamaTablosunuCiz() {
  const durum = siralamaEkraniDurumu;

  // Seçili sekmeleri işaretle
  for (const sekme of sayfa.seviyeSekmeleri.children) {
    sekme.setAttribute("aria-selected", sekme.dataset.s === durum.seviyeAdi);
  }
  for (const sekme of sayfa.donemSekmeleri.children) {
    sekme.setAttribute("aria-selected", sekme.dataset.d === durum.donem);
  }

  const servis = siralamaServisi();
  durum.sonIstekNo++;
  const buIstekNo = durum.sonIstekNo;
  const eskiIstekMi = () => buIstekNo !== durum.sonIstekNo;

  if (!servis) {
    const mesaj = siralamaYuklenemedi ? "Sıralamaya şu an bağlanılamıyor." : "Bağlanılıyor…";
    sayfa.tabloAlani.innerHTML = `<p class="empty">${mesaj}</p>`;
    sayfa.benimSkorumYazisi.textContent = "";
    return;
  }

  sayfa.tabloAlani.innerHTML = '<p class="empty">Yükleniyor…</p>';

  // Veritabanında hafta "2026-H50" gibi, tüm zamanlar "tum" olarak saklanıyor
  let donemAnahtari;
  if (durum.donem === "hafta") {
    donemAnahtari = servis.haftaAnahtari();
  } else {
    donemAnahtari = servis.TUM_ZAMANLAR;
  }

  try {
    const liste = await servis.enIyileriGetir(durum.seviyeAdi, donemAnahtari, 10);
    if (eskiIstekMi()) {
      return;
    }

    const oyuncu = servis.aktifOyuncuyuGetir();
    sayfa.tabloAlani.innerHTML = skorTablosuHtml(liste, oyuncu ? oyuncu.uid : null);
    sayfa.benimSkorumYazisi.innerHTML = "";

    if (oyuncu && oyuncu.takmaAd) {
      const benimSkorum = await servis.kendiSkorumuGetir(durum.seviyeAdi, donemAnahtari);
      if (eskiIstekMi()) {
        return;
      }

      let mesaj = `${guvenliMetin(oyuncu.takmaAd)} olarak giriş yaptın. `;
      if (benimSkorum) {
        const sira = await servis.siralamadakiYeriBul(durum.seviyeAdi, donemAnahtari, benimSkorum.puan);
        mesaj += `En iyi skorun ${Number(benimSkorum.puan)}, ${sira}. sıradasın. `;
      } else {
        mesaj += "Bu tabloda henüz skorun yok. ";
      }
      sayfa.benimSkorumYazisi.innerHTML = mesaj + '<button class="link" id="bOut">Çıkış yap</button>';
    } else if (!oyuncu) {
      sayfa.benimSkorumYazisi.textContent = "Kendi skorunu tabloya eklemek için bir tur oyna, bitişte giriş yap.";
    }
  } catch (hata) {
    console.error(hata);
    if (!eskiIstekMi()) {
      const mesaj = hataMesajiOlustur(hata) || "Yüklenemedi.";
      sayfa.tabloAlani.innerHTML = `<p class="empty">${guvenliMetin(mesaj)}</p>`;
    }
  }
}


// ---------------------------------------------------------------------
// 12. GÖREV ÇUBUĞU: SAAT, TARİH VE KALAN SÜRE
// Ekranın en altındaki çubuk gerçek bir bilgisayardaki gibi
// bilgisayarın saatini ve tarihini gösterir. Oyun sırasında yanında
// kalan süre de görünür (onu saatTiki() günceller; görünürlüğünü CSS
// body.oyunda sınıfıyla ayarlar).
// ---------------------------------------------------------------------

// 24 saniyeyi "00:24", 75 saniyeyi "01:15" biçiminde yazar
function dakikaSaniyeBiciminde(toplamSaniye) {
  const dakika = Math.floor(toplamSaniye / 60);
  const saniye = toplamSaniye % 60;
  // padStart: tek haneli sayının başına 0 ekler (5 → "05")
  return String(dakika).padStart(2, "0") + ":" + String(saniye).padStart(2, "0");
}

// Görev çubuğundaki saati ve tarihi şu anki zamana göre yazar
function gorevCubuguSaatiniGuncelle() {
  const simdi = new Date();
  // toLocale...String: tarih ve saati Türkiye'de kullanılan biçimde yazar (21:40, 15.12.2026)
  sayfa.gorevCubuguSaati.textContent = simdi.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  sayfa.gorevCubuguTarihi.textContent = simdi.toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric" });
}


// ---------------------------------------------------------------------
// 13. OLAY DİNLEYİCİLERİ
//
// Not: Her satır ya da kart düğmesine ayrı ayrı dinleyici eklemek yerine,
// onları içeren kutuya tek bir dinleyici ekliyoruz ve tıklanan şeyi
// e.target.closest(...) ile buluyoruz. Bu tekniğin adı "event delegation".
// İçerik her seferinde yeniden çizildiği için bu yöntem çok kullanışlı.
// ---------------------------------------------------------------------

// --- Başlangıç ekranı ---

sayfa.seviyeListesi.addEventListener("click", (olay) => {
  const seviyeKarti = olay.target.closest(".lvl");
  if (!seviyeKarti) {
    return;
  }

  if (GIRIS_ZORUNLU && siralamaServisi() && !girisTamamMi()) {
    hesapKartiDurumu.mesaj = "Oynamaya başlamadan önce giriş yapıp takma adını seçmelisin.";
    hesapKartiniCiz();
    sayfa.hesapKarti.scrollIntoView({ block: "center", behavior: "smooth" });
    animasyonuYenidenOynat(sayfa.hesapKarti, "nudge");
    return;
  }

  turuBaslat(seviyeKarti.dataset.s);
});

sayfa.hesapKarti.addEventListener("click", async (olay) => {
  const tiklananId = olay.target.id;
  if (tiklananId === "acLogin") {
    await hesapKartindanGirisYap();
  }
  if (tiklananId === "acOut") {
    hesapKartiDurumu.mesaj = "";
    await siralamaServisi().cikisYap();
  }
});

sayfa.hesapKarti.addEventListener("submit", (olay) => {
  olay.preventDefault();   // formun sayfayı yenilemesini engelle
  hesapKartindanTakmaAdKaydet();
});

sayfa.siralamayiAcDugmesi.addEventListener("click", () => {
  Ses.dugmeTiklamasi();
  siralamaEkraniniAc();
});

// --- Oyun ekranı ---

sayfa.kodSatirlari.addEventListener("click", (olay) => {
  const satirDugmesi = olay.target.closest(".ln");
  if (satirDugmesi && !satirDugmesi.disabled) {
    cevapVer(Number(satirDugmesi.dataset.n));
  }
});

sayfa.sonrakiDugmesi.addEventListener("click", sonrakiAdim);

// Klavyedeki 1–9 tuşlarıyla satır seçme
document.addEventListener("keydown", (olay) => {
  if (sayfa.oyunEkrani.hidden) {
    return;
  }
  // Ctrl+1 gibi tarayıcı kısayollarını engellemeyelim
  if (olay.metaKey || olay.ctrlKey || olay.altKey) {
    return;
  }
  const rakamTusuMu = /^[1-9]$/.test(olay.key);
  if (!rakamTusuMu || oyun.soruCevaplandi) {
    return;
  }

  const satirNo = Number(olay.key) - 1;   // ekranda 1'den, kodda 0'dan sayıyoruz
  if (satirNo < mevcutSoru().kod.length) {
    cevapVer(satirNo);
  }
});

// --- Bitiş ekranı ---

sayfa.tekrarOynaDugmesi.addEventListener("click", () => {
  turuBaslat(oyun.seviyeAdi);
});

sayfa.seviyeDegistirDugmesi.addEventListener("click", () => {
  Ses.dugmeTiklamasi();
  ekraniGoster(sayfa.baslangicEkrani);
});

sayfa.siralamaKarti.addEventListener("click", async (olay) => {
  const tiklananId = olay.target.id;
  if (tiklananId === "lbLogin") {
    await bitisKartindanGirisYap();
  }
  if (tiklananId === "lbRetry") {
    oyun.siralamaKarti = { durum: "bekliyor" };
    siralamaKartiniIlerlet();
  }
  if (tiklananId === "lbOut") {
    await siralamaServisi().cikisYap();
  }
  if (tiklananId === "lbAll") {
    Ses.dugmeTiklamasi();
    siralamaEkraniniAc(oyun.seviyeAdi, "hafta");
  }
});

sayfa.siralamaKarti.addEventListener("submit", (olay) => {
  olay.preventDefault();
  bitisKartindanTakmaAdKaydet(olay.target);
});

// --- Sıralama ekranı ---

sayfa.siralamayiKapatDugmesi.addEventListener("click", siralamaEkraniniKapat);

sayfa.seviyeSekmeleri.addEventListener("click", (olay) => {
  const sekme = olay.target.closest("[data-s]");
  if (sekme) {
    siralamaEkraniDurumu.seviyeAdi = sekme.dataset.s;
    siralamaTablosunuCiz();
  }
});

sayfa.donemSekmeleri.addEventListener("click", (olay) => {
  const sekme = olay.target.closest("[data-d]");
  if (sekme) {
    siralamaEkraniDurumu.donem = sekme.dataset.d;
    siralamaTablosunuCiz();
  }
});

sayfa.benimSkorumYazisi.addEventListener("click", async (olay) => {
  if (olay.target.id === "bOut") {
    await siralamaServisi().cikisYap();
  }
});

// --- Üst çubuk ---

sayfa.sesDugmesi.addEventListener("click", () => {
  Ses.acik = !Ses.acik;
  tarayiciyaYaz(SES_KAYIT_ADI, Ses.acik ? "1" : "0");
  sesDugmesiniGuncelle();
  if (Ses.acik) {
    Ses.hazirla();
    Ses.dugmeTiklamasi();
  }
});

// --- siralama.js ile bağlantı ---

// Firebase yüklenemezse sıralamayı devre dışı say ve kartları yeniden çiz
function siralamaYuklenemediIsaretle() {
  siralamaYuklenemedi = true;
  siralamaKartiniCiz();
  hesapKartiniCiz();
}

// <script src="siralama.js"> yüklenirken hata olursa (ör. internet yok)
sayfa.siralamaScripti.addEventListener("error", siralamaYuklenemediIsaretle);

// Hata gelmese bile belli bir sürede hazır olmazsa vazgeç
setTimeout(() => {
  if (!siralamaServisi()) {
    siralamaYuklenemediIsaretle();
  }
}, SIRALAMA_BEKLEME_MS);

// siralama.js hazır olunca bu olayı yayınlar. O andan sonra her
// giriş/çıkışta ilgili kartları ve (açıksa) sıralama ekranını yeniden çiziyoruz.
window.addEventListener("siralama-hazir", () => {
  siralamaServisi().degisiklikleriDinle(() => {
    hesapKartiniCiz();
    siralamaKartiniIlerlet();
    if (!sayfa.siralamaEkrani.hidden) {
      siralamaTablosunuCiz();
    }
  });
});


// ---------------------------------------------------------------------
// 14. BAŞLANGIÇ
// ---------------------------------------------------------------------

// Soruları sorular.json'dan yükler. Sayfa çift tıklanarak (file:// ile) açılırsa
// tarayıcı bu dosyayı okumaya izin vermez; o yüzden yerel bir sunucu gerekir.
async function sorulariYukle() {
  try {
    const cevap = await fetch("sorular.json");
    if (!cevap.ok) {
      throw new Error("Sorular yüklenemedi: " + cevap.status);
    }
    soruHavuzu = await cevap.json();
    seviyeKartlariniCiz();
  } catch (hata) {
    sayfa.seviyeListesi.innerHTML = '<p style="grid-column:1/-1;color:var(--acik-kirmizi);font-weight:800">Sorular yüklenemedi. sorular.json dosyasının index.html ile aynı klasörde olduğundan ve sayfanın bir sunucu üzerinden açıldığından emin ol.</p>';
  }
}

sesDugmesiniGuncelle();
hesapKartiniCiz();
sorulariYukle();

// Görev çubuğu saatini hemen göster, sonra her saniye güncelle
gorevCubuguSaatiniGuncelle();
setInterval(gorevCubuguSaatiniGuncelle, GOREV_CUBUGU_SAATI_ARALIGI_MS);

}
