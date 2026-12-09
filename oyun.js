{
let SORULAR = {};

const SEVIYE = {
 kolay:{ad:"Kolay",renk:"var(--k)",sure:30,taban:100,dot:1,acik:"Sözdizimi hataları: eksik iki nokta, girinti, parantez, yazım."},
 orta:{ad:"Orta",renk:"var(--o)",sure:40,taban:150,dot:2,acik:"Mantık hataları: yanlış döngü sınırı, ters koşul, unutulan girinti."},
 zor:{ad:"Zor",renk:"var(--z)",sure:50,taban:200,dot:3,acik:"Sinsi hatalar: paylaşılan varsayılanlar, kayan nokta, sığ kopya."}
};
const TUR = 8, CAN = 3;
const GIRIS_ZORUNLU = false; // true yaparsan oynamak için önce giriş yapıp takma ad seçmek gerekir
const UYARI_ORAN = 0.4;   // sürenin %40'ı kalınca "uyarı" teması
const KRITIK_SN = 6;      // son 6 saniyede "kritik" tema
const $ = id => document.getElementById(id);
const esc = s => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const azHareket = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const depoAl = (k, v) => { try { const x = localStorage.getItem(k); return x === null ? v : x } catch(e) { return v } };
const depoYaz = (k, v) => { try { localStorage.setItem(k, v) } catch(e) {} };
const rekorAl = s => +depoAl('bugavcisi-rekor-' + s, 0) || 0;
const rekorYaz = (s, v) => depoYaz('bugavcisi-rekor-' + s, v);

/* ---------- SES (Web Audio ile üretilir, dosya gerekmez) ---------- */
const SES = {
  ctx: null,
  acik: depoAl('bugavcisi-ses', '1') === '1',
  hazirla(){
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch(e) { this.ctx = null }
  },
  ton(frek, bas, sure, {tip='sine', ses=0.18, kay=null} = {}){
    if (!this.acik || !this.ctx) return;
    const c = this.ctx, t = c.currentTime + bas;
    const o = c.createOscillator(), g = c.createGain();
    o.type = tip;
    o.frequency.setValueAtTime(frek, t);
    if (kay) o.frequency.exponentialRampToValueAtTime(kay, t + sure);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(ses, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + sure);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + sure + 0.02);
  },
  dogru(seri){
    const k = Math.pow(2, Math.min(seri - 1, 6) / 12);   // kombo büyüdükçe melodi incelir
    [523, 659, 784, 1047].forEach((f, i) => this.ton(f * k, i * 0.07, 0.18, {tip:'triangle', ses:0.2}));
  },
  yanlis(){
    this.ton(220, 0, 0.32, {tip:'sawtooth', ses:0.14, kay:80});
    this.ton(233, 0.02, 0.3, {tip:'square', ses:0.06, kay:90});
  },
  sureDoldu(){
    [440, 370, 311, 262].forEach((f, i) => this.ton(f, i * 0.12, 0.16, {tip:'square', ses:0.09}));
  },
  tik(kritik){
    this.ton(kritik ? 1250 : 820, 0, 0.05, {tip:'square', ses: kritik ? 0.09 : 0.035});
    if (kritik) this.ton(70, 0, 0.18, {tip:'sine', ses:0.25, kay:45});   // kalp atışı gibi bas
  },
  tikla(){ this.ton(660, 0, 0.06, {tip:'triangle', ses:0.08}) },
  rekor(){ [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.ton(f, i * 0.11, 0.22, {tip:'triangle', ses:0.18})) },
  kayip(){ [392, 330, 262, 196].forEach((f, i) => this.ton(f, i * 0.18, 0.28, {tip:'triangle', ses:0.15})) }
};

function sesDugmesi(){
  $('mute').classList.toggle('off', !SES.acik);
  $('mute').setAttribute('aria-label', SES.acik ? 'Sesi kapat' : 'Sesi aç');
  $('mute').setAttribute('aria-pressed', String(!SES.acik));
}

/* ---------- ANİMASYON ---------- */
function bocekEkle(x, y){
  const d = document.createElement('div');
  d.className = 'fly';
  d.innerHTML = '<svg viewBox="0 0 100 100"><use href="#bug"/></svg>';
  d.style.left = (x - 28) + 'px';
  d.style.top = (y - 28) + 'px';
  document.body.appendChild(d);
  return d;
}
function satirNoktasi(satir){
  const r = satir.getBoundingClientRect();
  return {x: r.left + Math.min(r.width * 0.75, r.width - 50), y: r.top + r.height / 2};
}
function kivilcim(x, y, renkler){
  for (let i = 0; i < 14; i++){
    const s = document.createElement('span');
    s.className = 'spark';
    s.style.left = x + 'px'; s.style.top = y + 'px';
    s.style.background = renkler[i % renkler.length];
    document.body.appendChild(s);
    const a = Math.random() * Math.PI * 2, r = 50 + Math.random() * 60;
    s.animate([{transform:'translate(-50%,-50%) scale(1)', opacity:1},
               {transform:`translate(calc(-50% + ${Math.cos(a) * r}px), calc(-50% + ${Math.sin(a) * r}px)) scale(0)`, opacity:0}],
              {duration:650 + Math.random() * 300, easing:'cubic-bezier(.2,.7,.3,1)'}).onfinish = () => s.remove();
  }
}
function puanYazisi(x, y, metin, sinif){
  const p = document.createElement('div');
  p.className = 'pop ' + sinif;
  p.textContent = metin;
  p.style.left = x + 'px'; p.style.top = y + 'px';
  document.body.appendChild(p);
  p.animate([{transform:'translate(-50%,-50%) scale(.6)', opacity:0},
             {transform:'translate(-50%,-90%) scale(1.15)', opacity:1, offset:.25},
             {transform:'translate(-50%,-220%) scale(1)', opacity:0}],
            {duration:1100, easing:'ease-out'}).onfinish = () => p.remove();
}
function tekrarOynat(el, sinif){ el.classList.remove(sinif); void el.offsetWidth; el.classList.add(sinif) }

function yakalandiAnim(satir, kaz){
  const {x, y} = satirNoktasi(satir);
  tekrarOynat($('editor'), 'flash-ok');
  puanYazisi(x, y - 10, '+' + kaz, 'ok');
  tekrarOynat($('hScore'), 'bump');
  if (azHareket()) return;
  kivilcim(x, y, ['#f2a71b', '#2f9e5b', '#e8402c', '#ffffff']);
  const b = bocekEkle(x, y);
  const h = $('hScore').getBoundingClientRect();
  const dx = h.left + h.width / 2 - x, dy = h.top + h.height / 2 - y;
  b.animate([{transform:'scale(0) rotate(0deg)'},
             {transform:'scale(1.5) rotate(-20deg)', offset:.25},
             {transform:'scale(1.1) rotate(15deg)', offset:.45},
             {transform:`translate(${dx}px, ${dy}px) scale(.25) rotate(540deg)`, opacity:.3}],
            {duration:1150, easing:'cubic-bezier(.5,0,.6,1)'}).onfinish = () => b.remove();
}
function kactiAnim(dogruSatir, secilen){
  tekrarOynat($('editor'), 'shake');
  tekrarOynat($('hLives'), 'hit');
  if (secilen){ const p = satirNoktasi(secilen); puanYazisi(p.x, p.y, '−1 can', 'bad') }
  if (azHareket()) return;
  const {x, y} = satirNoktasi(dogruSatir);
  const b = bocekEkle(x, y);
  const uzak = window.innerWidth - x + 80;
  b.animate([{transform:'scale(0) rotate(90deg)'},
             {transform:'scale(1.2) rotate(90deg)', offset:.15},
             {transform:`translate(${uzak * .3}px, -14px) rotate(75deg)`, offset:.4},
             {transform:`translate(${uzak * .6}px, 12px) rotate(105deg)`, offset:.7},
             {transform:`translate(${uzak}px, -8px) rotate(90deg)`}],
            {duration:1300, easing:'ease-in'}).onfinish = () => b.remove();
}

/* ---------- SEVİYE EKRANI ---------- */
function seviyeleriCiz(){
  $('levels').innerHTML = Object.entries(SEVIYE).map(([k, v]) => {
    const r = rekorAl(k);
    return `<button class="lvl" data-s="${k}" style="--c:${v.renk}">
      <span class="dot">${[1,2,3].map(i => `<i class="${i <= v.dot ? '' : 'off'}"></i>`).join('')}</span>
      <h3>${v.ad}</h3><p>${v.acik}</p>
      <span class="meta">${SORULAR[k].length} soru · ${v.sure} sn${r ? ' · Rekor: ' + r : ''}</span></button>`;
  }).join('');
}

const KW = new Set('def return if elif else for while in not and or is None True False import from as lambda global try except class pass break continue with'.split(' '));
const BI = new Set('print len range sum max min round input str int float list dict set sorted enumerate zip abs'.split(' '));
function renklendir(satir){
  const re = /(#.*$)|("(?:[^"\\]|\\.)*"?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_çğıöşüÇĞİÖŞÜ][\wçğıöşüÇĞİÖŞÜ]*)|([^#"\w]+|.)/g;
  let out = '', m;
  while ((m = re.exec(satir))){
    if (m[1]) out += `<span class="cm">${esc(m[1])}</span>`;
    else if (m[2]) out += `<span class="st">${esc(m[2])}</span>`;
    else if (m[3]) out += `<span class="nu">${esc(m[3])}</span>`;
    else if (m[4]) out += KW.has(m[4]) ? `<span class="kw">${m[4]}</span>` : BI.has(m[4]) ? `<span class="bi">${m[4]}</span>` : esc(m[4]);
    else out += esc(m[5]);
  }
  return out || ' ';
}

const karistir = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a };

let O = null, saat = null;

function stres(seviye){
  document.body.classList.toggle('warn', seviye >= 1);
  document.body.classList.toggle('crit', seviye >= 2);
}

function goster(ekran){
  for (const id of ['start','play','end','board']) $(id).hidden = id !== ekran;
  $('hud').hidden = ekran !== 'play';
  document.body.classList.toggle('oyunda', ekran === 'play');
  stres(0);
  window.scrollTo({top:0});
}

function basla(s){
  SES.hazirla(); SES.tikla();
  O = {s, sv:SEVIYE[s], sorular:karistir(SORULAR[s]).slice(0, TUR), i:0, puan:0, can:CAN, seri:0, sonuc:[]};
  $('hLevel').textContent = O.sv.ad;
  $('hLevel').style.color = O.sv.renk;
  $('tbar').style.background = O.sv.renk;
  goster('play');
  soruYukle();
}

function hudGuncelle(){
  $('hLives').textContent = '●'.repeat(O.can) + '○'.repeat(CAN - O.can);
  $('hScore').textContent = O.puan + ' puan';
  const k = carpan();
  $('combo').textContent = O.seri >= 2 ? `Kombo ×${k.toFixed(2).replace(/\.?0+$/, '')}` : '';
}
const carpan = () => Math.min(1 + Math.max(O.seri - 1, 0) * 0.25, 2);

function soruYukle(){
  const q = O.sorular[O.i];
  O.cevaplandi = false;
  O.sonSaniye = null;
  stres(0);
  $('qTitle').textContent = `Soru ${O.i + 1} / ${O.sorular.length}`;
  $('fname').textContent = `soru_${O.i + 1}.py`;
  $('code').innerHTML = q.kod.map((l, n) =>
    `<button class="ln" data-n="${n}" ${l.trim() === '' ? 'tabindex="-1"' : ''}><span class="n">${n + 1}</span><code>${renklendir(l)}</code></button>`).join('');
  $('fb').hidden = true;
  hudGuncelle();
  O.bas = performance.now();
  clearInterval(saat);
  saat = setInterval(tik, 100);
  tik();
}

function kalan(){ return Math.max(0, O.sv.sure - (performance.now() - O.bas) / 1000) }
function tik(){
  const k = kalan(), sn = Math.ceil(k);
  $('secs').textContent = sn + ' sn';
  $('tbar').style.width = (k / O.sv.sure * 100) + '%';
  const seviye = k <= KRITIK_SN ? 2 : k / O.sv.sure <= UYARI_ORAN ? 1 : 0;
  stres(seviye);
  if (seviye && sn !== O.sonSaniye && k > 0){ O.sonSaniye = sn; SES.tik(seviye === 2) }
  if (k <= 0) cevapla(-1);
}

function cevapla(n){
  if (O.cevaplandi) return;
  const q = O.sorular[O.i];
  if (n >= 0 && q.kod[n].trim() === '') return;
  O.cevaplandi = true;
  clearInterval(saat);
  stres(0);
  const k = kalan();
  const satirlar = $('code').querySelectorAll('.ln');
  satirlar.forEach(b => b.disabled = true);
  satirlar[q.hata].classList.add('ok');
  let baslik, sinif;
  if (n === q.hata){
    O.seri++;
    const kaz = Math.round((O.sv.taban + Math.ceil(k) * 5) * carpan());
    O.puan += kaz;
    O.sonuc.push('🟩');
    baslik = `Yakaladın! +${kaz} puan`; sinif = 'good';
    SES.dogru(O.seri);
    yakalandiAnim(satirlar[q.hata], kaz);
  } else {
    O.seri = 0; O.can--;
    if (n >= 0){ satirlar[n].classList.add('bad'); O.sonuc.push('🟥'); baslik = `Kaçtı! Böcek ${q.hata + 1}. satırdaydı`; SES.yanlis() }
    else { O.sonuc.push('⬜'); baslik = `Süre doldu! Böcek ${q.hata + 1}. satırdaydı`; SES.sureDoldu() }
    sinif = 'miss';
    kactiAnim(satirlar[q.hata], n >= 0 ? satirlar[n] : null);
  }
  hudGuncelle();
  const son = O.can <= 0 || O.i >= O.sorular.length - 1;
  $('fb').className = 'fb ' + sinif;
  $('fbTitle').textContent = baslik;
  $('fbText').textContent = q.aciklama;
  $('next').textContent = son ? 'Sonucu gör' : 'Sonraki';
  $('fb').hidden = false;
  $('next').focus({preventScroll:true});
  $('fb').scrollIntoView({block:'nearest', behavior:'smooth'});
}

function ileri(){
  if (!O || !O.cevaplandi) return;
  SES.tikla();
  if (O.can <= 0 || O.i >= O.sorular.length - 1) return bitir();
  O.i++; soruYukle();
}

function bitir(){
  clearInterval(saat);
  const dogru = O.sonuc.filter(x => x === '🟩').length;
  const eski = rekorAl(O.s);
  const rekor = O.puan > eski;
  if (rekor) rekorYaz(O.s, O.puan);
  $('eTitle').textContent = O.can <= 0 ? 'Böcekler kazandı bu sefer' : rekor ? 'Yeni rekor!' : 'Tur bitti!';
  $('eScore').textContent = O.puan + ' puan';
  $('eSub').textContent = `${O.sv.ad} seviye · ${O.sonuc.length} sorudan ${dogru} doğru` + (rekor ? '' : ` · Rekor: ${Math.max(eski, O.puan)}`);
  $('eShare').textContent = O.sonuc.join('');
  O.dogru = dogru;
  O.lb = {durum: 'bekliyor'};
  goster('end');
  seviyeleriCiz();
  lbIlerle();
  if (O.can <= 0) SES.kayip();
  else if (rekor) {
    SES.rekor();
    if (!azHareket()) requestAnimationFrame(() => {
      const r = $('eScore').getBoundingClientRect();
      kivilcim(r.left + r.width / 2, r.top + r.height / 2, ['#f2a71b', '#e8402c', '#2f9e5b', '#ee6a2c']);
    });
  }
}

$('levels').addEventListener('click', e => {
  const b = e.target.closest('.lvl'); if (!b) return;
  if (GIRIS_ZORUNLU && SR() && !girisHazir()){
    H.mesaj = 'Oynamaya başlamadan önce giriş yapıp takma adını seçmelisin.'; hesapCiz();
    $('acct').scrollIntoView({block:'center', behavior:'smooth'}); tekrarOynat($('acct'), 'nudge');
    return;
  }
  basla(b.dataset.s);
});
$('code').addEventListener('click', e => { const b = e.target.closest('.ln'); if (b && !b.disabled) cevapla(+b.dataset.n) });
$('next').addEventListener('click', ileri);
$('again').addEventListener('click', () => basla(O.s));
$('menu').addEventListener('click', () => { SES.tikla(); goster('start') });
$('mute').addEventListener('click', () => {
  SES.acik = !SES.acik;
  depoYaz('bugavcisi-ses', SES.acik ? '1' : '0');
  sesDugmesi();
  if (SES.acik){ SES.hazirla(); SES.tikla() }
});
document.addEventListener('keydown', e => {
  if ($('play').hidden || e.metaKey || e.ctrlKey || e.altKey) return;
  if (/^[1-9]$/.test(e.key) && !O.cevaplandi){ const n = +e.key - 1; if (n < O.sorular[O.i].kod.length) cevapla(n) }
});

/* ---------- SIRALAMA (Firebase bağlantısı siralama.js'de) ---------- */
const SR = () => window.Siralama || null;
let srHata = false;
$('srScript').addEventListener('error', () => { srHata = true; lbCiz(); hesapCiz(); });
setTimeout(() => { if (!SR()) { srHata = true; lbCiz(); hesapCiz(); } }, 10000);
window.addEventListener('siralama-hazir', () => {
  SR().dinle(() => { hesapCiz(); lbIlerle(); if (!$('board').hidden) tabloCiz(); });
});

const hataMetni = e => {
  const k = (e && (e.code || e.message)) || '';
  if (k.includes('popup-closed') || k.includes('cancelled-popup')) return null;
  if (k.includes('popup-blocked')) return 'Tarayıcın giriş penceresini engelledi. Açılır pencerelere izin verip tekrar dene.';
  if (k.includes('unauthorized-domain')) return 'Bu adres Firebase\'de yetkili değil (Authentication → Settings → Authorized domains).';
  if (k.includes('network') || k.includes('unavailable')) return 'İnternet bağlantısı kurulamadı. Biraz sonra tekrar dene.';
  return 'Bir şeyler ters gitti. Tekrar dener misin?';
};

// Bitiş ekranındaki kartın durumunu ilerletir: giriş → takma ad → gönderim → sonuç
async function lbIlerle(){
  if (!O || !O.lb || $('end').hidden) return;
  const sr = SR(), k = sr && sr.kullanici();
  if (O.dogru < 1){ O.lb = {durum:'yetersiz'}; return lbCiz() }
  if (!sr){ return lbCiz() }
  if (!k){ if (O.lb.durum !== 'giris') O.lb = {durum:'giris'}; return lbCiz() }
  if (['gonderiliyor','tamam'].includes(O.lb.durum)) return lbCiz();
  if (!k.nick){ if (O.lb.durum !== 'nick') O.lb = {durum:'nick'}; return lbCiz() }
  O.lb = {durum:'gonderiliyor'}; lbCiz();
  try {
    const sonuc = await sr.skorGonder(O.s, O.puan, O.dogru);
    const ilk = await sr.tablo(O.s, sr.haftaAnahtari(), 5);
    O.lb = {durum:'tamam', sonuc, ilk};
  } catch(e) {
    console.error(e);
    O.lb = {durum:'hata', mesaj: hataMetni(e) || 'Gönderilemedi.'};
  }
  lbCiz();
}

function satirlarHTML(liste, benimUid){
  if (!liste.length) return '<p class="empty">Henüz kimse yok. İlk sen ol!</p>';
  return `<table class="tbl"><thead><tr><th>#</th><th>Oyuncu</th><th class="num">Doğru</th><th class="num">Puan</th></tr></thead><tbody>${
    liste.map((r, i) => `<tr class="${r.uid === benimUid ? 'mine' : ''}"><td>${i + 1}</td><td>${esc(String(r.nick))}</td><td class="num">${Number(r.dogru) || 0}/${TUR}</td><td class="num">${Number(r.puan) || 0}</td></tr>`).join('')
  }</tbody></table>`;
}

function lbCiz(){
  if (!O || !O.lb) return;
  const el = $('lb'), d = O.lb.durum, sr = SR();
  let h = '<h3>Sıralama</h3>';
  if (d === 'yetersiz') h += '<p>Sıralamaya girmek için en az bir doğru cevap gerekiyor.</p>';
  else if (!sr) h += srHata ? '<p>Sıralamaya şu an bağlanılamıyor. Skorun yine de bu tarayıcıdaki rekorlarına kaydedildi.</p>' : '<p class="muted">Sıralamaya bağlanılıyor…</p>';
  else if (d === 'giris') h += `<p>Skorunu haftalık ve tüm zamanların sıralamasına göndermek için Google hesabınla giriş yap. Tabloda yalnızca seçeceğin takma ad görünür.</p>
      <button class="btn" id="lbLogin">Google ile giriş yap</button>${O.lb.mesaj ? `<p class="err">${esc(O.lb.mesaj)}</p>` : ''}`;
  else if (d === 'nick') h += `<form id="lbNick" class="nick">
      <label for="nickIn">Sıralamada görünecek takma adın</label>
      <div class="row"><input id="nickIn" maxlength="16" autocomplete="nickname" placeholder="ör. bugavcisi_42" required>
      <button class="btn" type="submit">Kaydet ve gönder</button></div>
      <p class="hint">3–16 karakter: harf, rakam, _ ve -. Takma ad sonradan değiştirilemez.</p>
      ${O.lb.mesaj ? `<p class="err">${esc(O.lb.mesaj)}</p>` : ''}</form>`;
  else if (d === 'gonderiliyor') h += '<p class="muted">Skorun gönderiliyor…</p>';
  else if (d === 'hata') h += `<p class="err">${esc(O.lb.mesaj)}</p><button class="btn" id="lbRetry">Tekrar dene</button>`;
  else if (d === 'tamam'){
    const {hafta, tum} = O.lb.sonuc, k = sr.kullanici();
    const satir = (ad, x) => x.yeni ? `${ad}: <b>${x.sira}. sıradasın</b>` : `${ad}: en iyi skorun ${x.enIyi}, <b>${x.sira}. sıra</b>`;
    h += `<p>${hafta.yeni ? 'Skorun kaydedildi!' : 'Bu skor haftalık rekorunu geçmedi.'} ${satir('Bu hafta', hafta)} · ${satir('Tüm zamanlar', tum)}</p>
      <p class="sub2">${esc(O.sv.ad)} · Bu haftanın ilk 5'i</p>${satirlarHTML(O.lb.ilk, k && k.uid)}
      <p class="who">${esc(k ? k.nick || '' : '')} olarak giriş yaptın · <button class="link" id="lbOut">Çıkış yap</button></p>`;
  }
  if (d !== 'yetersiz' && sr || d === 'yetersiz') h += '<button class="link" id="lbAll">Tüm sıralamayı gör</button>';
  el.innerHTML = h;
  if (d === 'nick') setTimeout(() => $('nickIn') && $('nickIn').focus({preventScroll:true}), 0);
}

$('lb').addEventListener('click', async e => {
  const id = e.target.id, sr = SR();
  if (id === 'lbLogin'){
    SES.tikla();
    try { await sr.girisYap(); lbIlerle() }
    catch(err){ console.error(err); const m = hataMetni(err); O.lb = {durum:'giris', mesaj:m}; lbCiz() }
  }
  if (id === 'lbRetry'){ O.lb = {durum:'bekliyor'}; lbIlerle() }
  if (id === 'lbOut'){ await sr.cikisYap() }
  if (id === 'lbAll'){ SES.tikla(); tabloAc(O.s, 'hafta') }
});
// Başlangıç ekranındaki hesap kartı: giriş → takma ad → hoş geldin
const H = {mesaj:'', bekliyor:false};
const nickHata = err => err.message === 'gecersiz' ? 'Takma ad 3–16 karakter olmalı; sadece harf, rakam, _ ve - kullanabilirsin.'
  : err.message === 'alinmis' ? 'Bu takma ad alınmış, başka bir tane dene.' : (hataMetni(err) || 'Kaydedilemedi.');
const girisHazir = () => { const k = SR() && SR().kullanici(); return !!(k && k.nick) };
function hesapCiz(){
  const el = $('acct'), sr = SR(), k = sr && sr.kullanici();
  let h;
  if (!sr) h = srHata
    ? '<p class="muted">Sıralamaya şu an bağlanılamıyor. Misafir olarak oynayabilirsin.</p>'
    : '<p class="muted">Hesap bilgileri yükleniyor…</p>';
  else if (!k) h = `<div class="acrow"><div><h3>Sıralamaya katıl</h3>
      <p>Google hesabınla giriş yap, bir takma ad seç; skorların haftalık ve tüm zamanların tablosuna otomatik girsin.${GIRIS_ZORUNLU ? '' : ' İstersen giriş yapmadan da oynayabilirsin.'}</p></div>
      <button class="btn" id="acLogin"${H.bekliyor ? ' disabled' : ''}>Google ile giriş yap</button></div>`;
  else if (!k.nick) h = `<form id="acNick" class="nick"><h3>Son bir adım: takma adını seç</h3>
      <label for="acNickIn">Sıralamada herkes bu adı görecek</label>
      <div class="row"><input id="acNickIn" maxlength="16" autocomplete="nickname" placeholder="ör. bugavcisi_42" required>
      <button class="btn" type="submit"${H.bekliyor ? ' disabled' : ''}>Kaydet</button></div>
      <p class="hint">3–16 karakter: harf, rakam, _ ve -. Takma ad sonradan değiştirilemez.</p></form>
      <button class="link" id="acOut">Başka hesapla giriş yap</button>`;
  else h = `<div class="acrow"><p class="hi">Hoş geldin, <b>${esc(k.nick)}</b>! Skorların sıralamaya otomatik gönderilecek.</p>
      <button class="link" id="acOut">Çıkış yap</button></div>`;
  if (H.mesaj) h += `<p class="err">${esc(H.mesaj)}</p>`;
  const odak = document.activeElement && document.activeElement.id === 'acNickIn' ? $('acNickIn').value : null;
  el.innerHTML = h;
  el.classList.toggle('ok', !!(k && k.nick));
  if (odak !== null && $('acNickIn')){ $('acNickIn').value = odak; $('acNickIn').focus({preventScroll:true}) }
}
$('acct').addEventListener('click', async e => {
  const id = e.target.id, sr = SR();
  if (id === 'acLogin'){
    SES.hazirla(); SES.tikla(); H.mesaj = ''; H.bekliyor = true; hesapCiz();
    try { await sr.girisYap() } catch(err){ console.error(err); H.mesaj = hataMetni(err) || '' }
    H.bekliyor = false; hesapCiz();
  }
  if (id === 'acOut'){ H.mesaj = ''; await sr.cikisYap() }
});
$('acct').addEventListener('submit', async e => {
  e.preventDefault();
  const v = $('acNickIn').value.trim();
  H.mesaj = ''; H.bekliyor = true; hesapCiz(); $('acNickIn').value = v;
  try { await SR().nickAl(v) } catch(err){ H.mesaj = nickHata(err) }
  H.bekliyor = false; hesapCiz();
  if ($('acNickIn')) $('acNickIn').value = v;
});

$('lb').addEventListener('submit', async e => {
  e.preventDefault();
  const v = $('nickIn').value.trim(), btn = e.target.querySelector('button');
  btn.disabled = true;
  try { await SR().nickAl(v); lbIlerle() }
  catch(err){
    const k = err.message;
    O.lb = {durum:'nick', mesaj: k === 'gecersiz' ? 'Takma ad 3–16 karakter olmalı; sadece harf, rakam, _ ve - kullanabilirsin.'
                             : k === 'alinmis' ? 'Bu takma ad alınmış, başka bir tane dene.' : (hataMetni(err) || 'Kaydedilemedi.')};
    lbCiz(); $('nickIn').value = v;
  }
});

// Sıralama ekranı
const T = {seviye:'kolay', donem:'hafta', istek:0, geri:'start'};
function tabloAc(seviye, donem){
  T.seviye = seviye || T.seviye; T.donem = donem || T.donem;
  T.geri = $('end').hidden ? 'start' : 'end';
  goster('board');
  tabloCiz();
}
async function tabloCiz(){
  for (const b of $('bLevels').children) b.setAttribute('aria-selected', b.dataset.s === T.seviye);
  for (const b of $('bPeriods').children) b.setAttribute('aria-selected', b.dataset.d === T.donem);
  const sr = SR(), no = ++T.istek;
  if (!sr){ $('bBody').innerHTML = `<p class="empty">${srHata ? 'Sıralamaya şu an bağlanılamıyor.' : 'Bağlanılıyor…'}</p>`; $('bMe').textContent = ''; return }
  $('bBody').innerHTML = '<p class="empty">Yükleniyor…</p>';
  const donem = T.donem === 'hafta' ? sr.haftaAnahtari() : 'tum';
  try {
    const liste = await sr.tablo(T.seviye, donem, 10);
    if (no !== T.istek) return;
    const k = sr.kullanici();
    $('bBody').innerHTML = satirlarHTML(liste, k && k.uid);
    $('bMe').innerHTML = '';
    if (k && k.nick){
      const ben = await sr.benimSkorum(T.seviye, donem);
      if (no !== T.istek) return;
      let m = `${esc(k.nick)} olarak giriş yaptın. `;
      if (ben) m += `En iyi skorun ${Number(ben.puan)}, ${await sr.siraBul(T.seviye, donem, ben.puan)}. sıradasın. `;
      else m += 'Bu tabloda henüz skorun yok. ';
      $('bMe').innerHTML = m + '<button class="link" id="bOut">Çıkış yap</button>';
    } else if (!k) $('bMe').textContent = 'Kendi skorunu tabloya eklemek için bir tur oyna, bitişte giriş yap.';
  } catch(e){
    console.error(e);
    if (no === T.istek) $('bBody').innerHTML = `<p class="empty">${esc(hataMetni(e) || 'Yüklenemedi.')}</p>`;
  }
}
$('openBoard').addEventListener('click', () => { SES.tikla(); tabloAc() });
$('closeBoard').addEventListener('click', () => { SES.tikla(); goster(T.geri); if (T.geri === 'end') lbCiz() });
$('bLevels').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b){ T.seviye = b.dataset.s; tabloCiz() } });
$('bPeriods').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b){ T.donem = b.dataset.d; tabloCiz() } });
$('bMe').addEventListener('click', async e => { if (e.target.id === 'bOut') await SR().cikisYap() });

sesDugmesi();
hesapCiz();
fetch('sorular.json')
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json() })
  .then(d => { SORULAR = d; seviyeleriCiz() })
  .catch(() => {
    $('levels').innerHTML = '<p style="grid-column:1/-1;color:var(--red);font-weight:800">Sorular yüklenemedi. sorular.json dosyasının index.html ile aynı klasörde olduğundan ve sayfanın bir sunucu üzerinden açıldığından emin ol.</p>';
  });
}
