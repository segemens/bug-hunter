// Bug Hunter · Sıralama tablosu (Firebase Authentication + Cloud Firestore)
//
// Veri yapısı:
//   oyuncular/{uid}                    → { nick, tarih }        Her Google hesabının tek takma adı
//   nickler/{nick}                     → { uid }                Takma adın kime ait olduğu (benzersizlik için)
//   siralama/{donem}/{seviye}/{uid}    → { nick, puan, dogru, tarih }
//        donem  = "tum" (tüm zamanlar) ya da "2026-H50" (yılın 50. haftası)
//        seviye = "kolay" | "orta" | "zor"
// Her hesabın her dönem ve seviye için tek kaydı vardır; sadece daha yüksek skorla güncellenir.

import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, writeBatch, collection, query, orderBy, limit, where,
         getDocs, getCountFromServer, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyB-O5WKx7rBaRMDf2skynI6PDgGYuB7bo8",
  authDomain: "bug-hunter-9b6f9.firebaseapp.com",
  projectId: "bug-hunter-9b6f9",
  storageBucket: "bug-hunter-9b6f9.firebasestorage.app",
  messagingSenderId: "117059435452",
  appId: "1:117059435452:web:f0b069a019795f67e449b9"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

export const NICK_KURALI = /^[A-Za-z0-9çğıöşüÇĞİÖŞÜ_-]{3,16}$/;

let simdiki = null;          // { uid, nick } ya da null
const dinleyiciler = new Set();
const bildir = () => dinleyiciler.forEach(f => { try { f(simdiki) } catch (e) { console.error(e) } });

onAuthStateChanged(auth, async user => {
  if (!user) { simdiki = null; bildir(); return; }
  let nick = null;
  try {
    const s = await getDoc(doc(db, "oyuncular", user.uid));
    if (s.exists()) nick = s.data().nick;
  } catch (e) { console.error("Oyuncu bilgisi okunamadı", e); }
  simdiki = { uid: user.uid, nick };
  bildir();
});

// ISO hafta numarası: Pazartesi başlar, örn. "2026-H50"
export function haftaAnahtari(t = new Date()) {
  const d = new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()));
  const gun = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - gun);
  const yil = d.getUTCFullYear();
  const hafta = Math.ceil(((d - Date.UTC(yil, 0, 1)) / 864e5 + 1) / 7);
  return `${yil}-H${String(hafta).padStart(2, "0")}`;
}

async function girisYap() {
  const saglayici = new GoogleAuthProvider();
  saglayici.setCustomParameters({ prompt: "select_account" });
  const { user } = await signInWithPopup(auth, saglayici);
  const s = await getDoc(doc(db, "oyuncular", user.uid));
  simdiki = { uid: user.uid, nick: s.exists() ? s.data().nick : null };
  bildir();
  return simdiki;
}

async function cikisYap() { await signOut(auth); }

// Takma adı ayırır. Hata kodları: "gecersiz", "alinmis", "giris-yok"
async function nickAl(nick) {
  nick = (nick || "").trim();
  if (!auth.currentUser) throw new Error("giris-yok");
  if (!NICK_KURALI.test(nick)) throw new Error("gecersiz");
  const uid = auth.currentUser.uid;
  const varMi = await getDoc(doc(db, "nickler", nick));
  if (varMi.exists()) throw new Error("alinmis");
  const b = writeBatch(db);
  b.set(doc(db, "nickler", nick), { uid });
  b.set(doc(db, "oyuncular", uid), { nick, tarih: serverTimestamp() });
  try { await b.commit(); }
  catch (e) { throw new Error(e.code === "permission-denied" ? "alinmis" : (e.code || "hata")); }
  simdiki = { uid, nick };
  bildir();
  return nick;
}

// Hem bu haftanın hem de tüm zamanların tablosuna yazar (yalnızca rekor kırıldıysa).
async function skorGonder(seviye, puan, dogru) {
  if (!simdiki || !simdiki.nick) throw new Error("giris-yok");
  const sonuc = {};
  for (const donem of [haftaAnahtari(), "tum"]) {
    const ref = doc(db, "siralama", donem, seviye, simdiki.uid);
    const eski = await getDoc(ref);
    const eskiPuan = eski.exists() ? eski.data().puan : 0;
    const yeni = puan > eskiPuan;
    if (yeni) await setDoc(ref, { nick: simdiki.nick, puan, dogru, tarih: serverTimestamp() });
    const enIyi = Math.max(puan, eskiPuan);
    sonuc[donem === "tum" ? "tum" : "hafta"] = { yeni, enIyi, sira: await siraBul(seviye, donem, enIyi) };
  }
  return sonuc;
}

async function tablo(seviye, donem, adet = 10) {
  const q = query(collection(db, "siralama", donem, seviye), orderBy("puan", "desc"), limit(adet));
  const s = await getDocs(q);
  return s.docs.map(d => ({ uid: d.id, ...d.data() }));
}

async function siraBul(seviye, donem, puan) {
  const q = query(collection(db, "siralama", donem, seviye), where("puan", ">", puan));
  const s = await getCountFromServer(q);
  return s.data().count + 1;
}

async function benimSkorum(seviye, donem) {
  if (!simdiki) return null;
  const s = await getDoc(doc(db, "siralama", donem, seviye, simdiki.uid));
  return s.exists() ? s.data() : null;
}

window.Siralama = {
  kullanici: () => simdiki,
  dinle: f => { dinleyiciler.add(f); f(simdiki); return () => dinleyiciler.delete(f); },
  girisYap, cikisYap, nickAl, skorGonder, tablo, siraBul, benimSkorum, haftaAnahtari,
  NICK_KURALI
};
window.dispatchEvent(new Event("siralama-hazir"));
