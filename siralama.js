// =====================================================================
// Bug Hunter · siralama.js
//
// Sıralama tablosunun Firebase ile konuşan kısmı:
//   - Firebase Authentication → Google hesabıyla giriş / çıkış
//   - Cloud Firestore         → takma adlar ve skorlar
//
// Bu dosya bir "modül" (index.html'de type="module" ile yüklenir).
// Modüllerin değişkenleri dışarıya kapalıdır. oyun.js bu dosyadaki
// fonksiyonlara yalnızca dosyanın en altında oluşturulan
// window.Siralama nesnesi üzerinden ulaşır.
//
// VERİTABANI YAPISI
// Alan adları (nick, puan, dogru, tarih, uid) firestore.rules ile birebir
// aynı olmak zorunda. Bunları değiştirirsen kayıtlar kurallara takılır ve
// eski skorlar okunamaz. Bu yüzden veritabanı İngilizce/kısa adlarla kaldı;
// oyun.js'ye gönderirken okunaklı adlara (takmaAd, dogruSayisi) çeviriyoruz.
//
//   oyuncular/{uid}                    → { nick, tarih }
//        Her Google hesabının tek takma adı.
//   nickler/{nick}                     → { uid }
//        Takma adın kime ait olduğu. Aynı adı iki kişi alamasın diye var.
//   siralama/{donem}/{seviye}/{uid}    → { nick, puan, dogru, tarih }
//        donem  = "tum" (tüm zamanlar) ya da "2026-H50" (yılın 50. haftası)
//        seviye = "kolay" | "orta" | "zor"
//        Her hesabın her dönem ve seviye için tek kaydı vardır ve
//        yalnızca daha yüksek bir skorla güncellenir.
// =====================================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, writeBatch, collection, query, orderBy, limit, where,
  getDocs, getCountFromServer, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";


// ---------------------------------------------------------------------
// 1. FIREBASE BAĞLANTISI
// ---------------------------------------------------------------------

// Firebase konsolundan alınan proje bilgileri. Bunlar gizli değildir,
// her web uygulamasında tarayıcıya gönderilir. Güvenliği firestore.rules sağlar.
const firebaseAyarlari = {
  apiKey: "AIzaSyB-O5WKx7rBaRMDf2skynI6PDgGYuB7bo8",
  authDomain: "bug-hunter-9b6f9.firebaseapp.com",
  projectId: "bug-hunter-9b6f9",
  storageBucket: "bug-hunter-9b6f9.firebasestorage.app",
  messagingSenderId: "117059435452",
  appId: "1:117059435452:web:f0b069a019795f67e449b9"
};

const firebaseUygulamasi = initializeApp(firebaseAyarlari);
const girisServisi = getAuth(firebaseUygulamasi);       // Google girişi
const veritabani = getFirestore(firebaseUygulamasi);    // Firestore veritabanı

// Takma ad kuralı: 3–16 karakter; harf (Türkçe harfler dahil), rakam, _ ve -
const TAKMA_AD_KURALI = /^[A-Za-z0-9çğıöşüÇĞİÖŞÜ_-]{3,16}$/;

// Sıralamada "tüm zamanlar" döneminin veritabanındaki adı
const TUM_ZAMANLAR = "tum";


// ---------------------------------------------------------------------
// 2. VERİTABANI ADRESLERİ
// Firestore'da her kaydın bir "yolu" vardır (klasör/dosya gibi).
// Bu küçük fonksiyonlar yolları tek bir yerde toplar.
// ---------------------------------------------------------------------

function oyuncuKaydiAdresi(uid) {
  return doc(veritabani, "oyuncular", uid);
}

function takmaAdKaydiAdresi(takmaAd) {
  return doc(veritabani, "nickler", takmaAd);
}

function skorKaydiAdresi(donem, seviyeAdi, uid) {
  return doc(veritabani, "siralama", donem, seviyeAdi, uid);
}

function skorListesiAdresi(donem, seviyeAdi) {
  return collection(veritabani, "siralama", donem, seviyeAdi);
}

// Veritabanından gelen skor kaydını oyun.js'nin kullandığı okunaklı biçime çevirir.
function skorKaydiniCevir(uid, veri) {
  return {
    uid: uid,
    takmaAd: veri.nick,
    puan: veri.puan,
    dogruSayisi: veri.dogru
  };
}


// ---------------------------------------------------------------------
// 3. GİRİŞ YAPMIŞ OYUNCU
// ---------------------------------------------------------------------

// Şu an giriş yapmış oyuncu: { uid, takmaAd } ya da kimse yoksa null.
// takmaAd, oyuncu henüz bir ad seçmediyse null olur.
let aktifOyuncu = null;

// Giriş durumu her değiştiğinde haber verilecek fonksiyonlar.
// oyun.js buraya "giriş durumu değişince ekranı yeniden çiz" fonksiyonunu ekler.
const degisiklikDinleyicileri = new Set();

function dinleyicilereHaberVer() {
  for (const dinleyici of degisiklikDinleyicileri) {
    try {
      dinleyici(aktifOyuncu);
    } catch (hata) {
      // Bir dinleyicinin hatası diğerlerini durdurmasın
      console.error(hata);
    }
  }
}

// Bir hesabın veritabanında kayıtlı takma adını okur. Yoksa null döner.
async function takmaAdiOku(uid) {
  const kayit = await getDoc(oyuncuKaydiAdresi(uid));
  if (kayit.exists()) {
    return kayit.data().nick;
  }
  return null;
}

// Firebase, sayfa açıldığında ve her giriş/çıkışta bu fonksiyonu kendisi çağırır.
// Böylece sayfayı yenilesen bile giriş yapılmış hâlin hatırlanır.
onAuthStateChanged(girisServisi, async (kullanici) => {
  if (!kullanici) {
    aktifOyuncu = null;
    dinleyicilereHaberVer();
    return;
  }

  let takmaAd = null;
  try {
    takmaAd = await takmaAdiOku(kullanici.uid);
  } catch (hata) {
    console.error("Oyuncu bilgisi okunamadı", hata);
  }

  aktifOyuncu = { uid: kullanici.uid, takmaAd: takmaAd };
  dinleyicilereHaberVer();
});


// ---------------------------------------------------------------------
// 4. HAFTA HESABI
// ---------------------------------------------------------------------

// Verilen tarihin ISO hafta anahtarını döndürür, örneğin "2026-H50".
// ISO standardında hafta Pazartesi başlar ve yılın ilk haftası,
// içinde o yılın ilk Perşembesi olan haftadır.
function haftaAnahtari(tarih = new Date()) {
  // Saat farkı sorun çıkarmasın diye günü UTC'de, saatsiz olarak alıyoruz
  const gun = new Date(Date.UTC(tarih.getFullYear(), tarih.getMonth(), tarih.getDate()));

  // getUTCDay(): Pazar = 0, Pazartesi = 1 ... Cumartesi = 6.
  // ISO'da Pazar 7 sayılır, o yüzden 0 gelirse 7 yapıyoruz.
  const haftaninGunu = gun.getUTCDay() || 7;

  // Aynı haftanın Perşembesine git. Haftanın hangi yıla ait olduğunu Perşembe belirler.
  gun.setUTCDate(gun.getUTCDate() + 4 - haftaninGunu);
  const yil = gun.getUTCFullYear();

  // 1 Ocak'tan bu Perşembeye kadar geçen gün sayısından hafta numarasını bul
  const BIR_GUN_MS = 24 * 60 * 60 * 1000;
  const yilBasindanGecenGun = (gun - Date.UTC(yil, 0, 1)) / BIR_GUN_MS;
  const haftaNo = Math.ceil((yilBasindanGecenGun + 1) / 7);

  // Hafta numarasını iki haneye tamamla: 5 → "05"
  return `${yil}-H${String(haftaNo).padStart(2, "0")}`;
}


// ---------------------------------------------------------------------
// 5. GİRİŞ, ÇIKIŞ VE TAKMA AD
// ---------------------------------------------------------------------

// Google giriş penceresini açar. Pencere kapatılırsa ya da engellenirse hata fırlatır.
async function girisYap() {
  const googleSaglayici = new GoogleAuthProvider();
  // Her seferinde hesap seçtir; böylece başka bir hesapla girmek mümkün olur
  googleSaglayici.setCustomParameters({ prompt: "select_account" });

  const { user: kullanici } = await signInWithPopup(girisServisi, googleSaglayici);
  const takmaAd = await takmaAdiOku(kullanici.uid);

  aktifOyuncu = { uid: kullanici.uid, takmaAd: takmaAd };
  dinleyicilereHaberVer();
  return aktifOyuncu;
}

async function cikisYap() {
  await signOut(girisServisi);
  // aktifOyuncu'yu sıfırlamaya gerek yok: onAuthStateChanged bunu kendisi yapar
}

// Oyuncu için takma adı ayırır.
// Hata durumunda şu mesajlardan biriyle hata fırlatır (oyun.js bunlara bakar):
//   "giris-yok" → giriş yapılmamış
//   "gecersiz"  → takma ad kurala uymuyor
//   "alinmis"   → bu takma adı başkası almış
async function takmaAdAl(takmaAd) {
  takmaAd = (takmaAd || "").trim();

  if (!girisServisi.currentUser) {
    throw new Error("giris-yok");
  }
  if (!TAKMA_AD_KURALI.test(takmaAd)) {
    throw new Error("gecersiz");
  }

  const uid = girisServisi.currentUser.uid;

  const mevcutKayit = await getDoc(takmaAdKaydiAdresi(takmaAd));
  if (mevcutKayit.exists()) {
    throw new Error("alinmis");
  }

  // İki kaydı tek seferde yazıyoruz: ya ikisi birden kaydedilir ya hiçbiri.
  // firestore.rules, bu iki kaydın birbirini doğrulamasını şart koşar.
  const topluYazma = writeBatch(veritabani);
  topluYazma.set(takmaAdKaydiAdresi(takmaAd), { uid: uid });
  topluYazma.set(oyuncuKaydiAdresi(uid), { nick: takmaAd, tarih: serverTimestamp() });

  try {
    await topluYazma.commit();
  } catch (hata) {
    // "permission-denied" büyük ihtimalle aynı anda başkasının bu adı almasıdır
    if (hata.code === "permission-denied") {
      throw new Error("alinmis");
    }
    throw new Error(hata.code || "hata");
  }

  aktifOyuncu = { uid: uid, takmaAd: takmaAd };
  dinleyicilereHaberVer();
  return takmaAd;
}


// ---------------------------------------------------------------------
// 6. SKORLAR
// ---------------------------------------------------------------------

// Skoru hem bu haftanın hem de tüm zamanların tablosuna yazar,
// ama yalnızca oyuncunun o tablodaki eski skorundan yüksekse.
// Dönüş değeri:
//   {
//     buHafta:     { rekorKirildi, enIyiPuan, sira },
//     tumZamanlar: { rekorKirildi, enIyiPuan, sira }
//   }
async function skorGonder(seviyeAdi, puan, dogruSayisi) {
  if (!aktifOyuncu || !aktifOyuncu.takmaAd) {
    throw new Error("giris-yok");
  }

  const donemler = [
    { donem: haftaAnahtari(), sonucAdi: "buHafta" },
    { donem: TUM_ZAMANLAR,    sonucAdi: "tumZamanlar" }
  ];

  const sonuc = {};

  for (const { donem, sonucAdi } of donemler) {
    const kayitAdresi = skorKaydiAdresi(donem, seviyeAdi, aktifOyuncu.uid);

    const eskiKayit = await getDoc(kayitAdresi);
    let eskiPuan = 0;
    if (eskiKayit.exists()) {
      eskiPuan = eskiKayit.data().puan;
    }

    const rekorKirildi = puan > eskiPuan;
    if (rekorKirildi) {
      await setDoc(kayitAdresi, {
        nick: aktifOyuncu.takmaAd,
        puan: puan,
        dogru: dogruSayisi,
        tarih: serverTimestamp()
      });
    }

    const enIyiPuan = Math.max(puan, eskiPuan);
    const sira = await siralamadakiYeriBul(seviyeAdi, donem, enIyiPuan);

    sonuc[sonucAdi] = { rekorKirildi: rekorKirildi, enIyiPuan: enIyiPuan, sira: sira };
  }

  return sonuc;
}

// Bir tablodaki en yüksek skorları büyükten küçüğe getirir.
// Dönüş: [{ uid, takmaAd, puan, dogruSayisi }, ...]
async function enIyileriGetir(seviyeAdi, donem, kacKisi = 10) {
  const sorgu = query(
    skorListesiAdresi(donem, seviyeAdi),
    orderBy("puan", "desc"),
    limit(kacKisi)
  );
  const sonuc = await getDocs(sorgu);
  return sonuc.docs.map((kayit) => skorKaydiniCevir(kayit.id, kayit.data()));
}

// Verilen puanın tabloda kaçıncı sıraya denk geldiğini bulur.
// Kendisinden yüksek puanlı kişileri sayar ve 1 ekler.
async function siralamadakiYeriBul(seviyeAdi, donem, puan) {
  const sorgu = query(skorListesiAdresi(donem, seviyeAdi), where("puan", ">", puan));
  const sayim = await getCountFromServer(sorgu);
  return sayim.data().count + 1;
}

// Giriş yapmış oyuncunun o tablodaki kaydını getirir. Kaydı yoksa null döner.
async function kendiSkorumuGetir(seviyeAdi, donem) {
  if (!aktifOyuncu) {
    return null;
  }
  const kayit = await getDoc(skorKaydiAdresi(donem, seviyeAdi, aktifOyuncu.uid));
  if (!kayit.exists()) {
    return null;
  }
  return skorKaydiniCevir(kayit.id, kayit.data());
}


// ---------------------------------------------------------------------
// 7. oyun.js İLE KÖPRÜ
// ---------------------------------------------------------------------

// oyun.js'nin kullanabileceği her şey bu nesnede.
window.Siralama = {
  // Şu an giriş yapmış oyuncuyu döndürür: { uid, takmaAd } ya da null
  aktifOyuncuyuGetir: () => aktifOyuncu,

  // Giriş durumu her değiştiğinde verilen fonksiyonu çağırır.
  // Fonksiyon bir kez de hemen, şu anki durumla çağrılır.
  // Dinlemeyi bırakmak için dönen fonksiyonu çağırmak yeterli.
  degisiklikleriDinle: (dinleyici) => {
    degisiklikDinleyicileri.add(dinleyici);
    dinleyici(aktifOyuncu);
    return () => degisiklikDinleyicileri.delete(dinleyici);
  },

  girisYap,
  cikisYap,
  takmaAdAl,
  skorGonder,
  enIyileriGetir,
  siralamadakiYeriBul,
  kendiSkorumuGetir,
  haftaAnahtari,
  TUM_ZAMANLAR,
  TAKMA_AD_KURALI
};

// oyun.js'ye "hazırım" haberini ver
window.dispatchEvent(new Event("siralama-hazir"));
