/* Rezervly · strona produktu. Jeden skrypt dla strony głównej i /founding-partners. */
(()=>{
'use strict';

/* =====================================================
   KONFIGURACJA: jedyne miejsce z adresami
   ===================================================== */
const KONFIG={
 // Silnik Rezervly: tryb premiery (GET /api/premiera), zgłoszenia (POST /api/leads), metryki (POST /api/metryki).
 api:window.REZERVLY_API||'https://domain-rezerwacje.vercel.app',
 // Wejścia do demo (firma przykładowa gokart4you). Do testów lokalnych podmień przez window.REZERVLY_DEMO.
 demo:window.REZERVLY_DEMO||'https://gokart4you.vercel.app',
 demoGosc:'/demo/gosc',
 demoWlasciciel:'/demo/wlasciciel',
 // Dokumenty prawne: adresy zatwierdzonych stron. Puste = brak linków, a na produkcji formularz jest wyłączony.
 prawne:{polityka:null,regulamin:null},
 // Adresy produkcyjne strony. Tylko poza nimi działa podgląd trybów (?podglad=...).
 produkcja:['rezervly-strona.vercel.app','rezervly.pl','www.rezervly.pl','rezervly.app','www.rezervly.app'],
 timeoutMs:6000
};

const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const isProd=KONFIG.produkcja.includes(location.hostname);
const Q=new URLSearchParams(location.search);
const page=document.body.dataset.page;

/* ---------- zdarzenia bez danych osobowych ---------- */
const sent={};
function metric(event){ // tylko warstwa danych strony; wejścia do demo i zapisy liczy serwer
 (window.dataLayer=window.dataLayer||[]).push({event,ts:Date.now()});
}

/* ---------- źródło kampanii (tylko utm, na czas wizyty) ---------- */
const UTM=(()=>{const o={};['source','medium','campaign','term','content'].forEach(k=>{const v=Q.get('utm_'+k);if(v)o[k]=v.slice(0,100)});
 try{if(Object.keys(o).length)sessionStorage.setItem('rezervly.utm',JSON.stringify(o));return JSON.parse(sessionStorage.getItem('rezervly.utm'))||{}}catch(_){return o}})();

const appLink=$('[data-app]');
if(appLink)appLink.href=KONFIG.demo+'/aplikacja';
/* ---------- wejścia do demo ---------- */
$$('[data-demo]').forEach(a=>{
 const guest=a.dataset.demo==='guest';
 a.href=KONFIG.demo+(guest?KONFIG.demoGosc:KONFIG.demoWlasciciel);
 a.addEventListener('click',()=>metric(guest?'demo_guest':'demo_owner'));
});

/* ---------- menu na telefonie ---------- */
{const b=$('#burger'),m=$('#menu');
 if(b){const set=o=>{m.classList.toggle('open',o);b.setAttribute('aria-expanded',o);document.body.style.overflow=o?'hidden':'';
   document.documentElement.style.setProperty('--navb',($('#nav').getBoundingClientRect().bottom)+'px')};
  b.onclick=()=>set(!m.classList.contains('open'));
  m.addEventListener('click',e=>{if(e.target.closest('a'))set(false)});
  addEventListener('keydown',e=>{if(e.key==='Escape'&&m.classList.contains('open')){set(false);b.focus()}})}
 if(page==='fp')$$('#menu a[data-np]').forEach(a=>a.setAttribute('aria-current','page'));}

/* ---------- stare linki: #oferta, #kontakt, #wdrozenie, #realizacja ---------- */
function oldHash(mode){
 const h=location.hash.slice(1);if(!h)return;
 const map={kontakt:'zglos',wdrozenie:'jak',realizacja:'2real',oferta:mode!=='PUBLIC_LAUNCH'?'founding-partners':STATE.salesOpen===true?'oferta':'zglos'};
 const t=map[h];if(t&&document.getElementById(t)){history.replaceState(null,'','#'+t);document.getElementById(t).scrollIntoView({behavior:'instant'})}
}

/* ---------- FAQ ---------- */
const FAQ=[
 ['Czy muszę zmieniać stronę?','Nie. Do obecnej strony dodajemy podstronę z rezerwacją, na przykład twojafirma.pl/rezerwacje, w kolorach Twojej marki. Jeśli stronę prowadzi ktoś inny, przekazujemy tej osobie gotowy kod.'],
 ['Czy pobieracie prowizję od rezerwacji?','Rezervly nie pobiera prowizji od rezerwacji. Płatności online przechodzą przez Twoje konto u operatora płatności, który pobiera własną opłatę według Twojej umowy z nim.'],
 ['Korzystam z Booksy albo innego systemu. Co z rezerwacjami?','Na czas przełączenia ustalamy jedno miejsce przyjmowania rezerwacji, żeby ten sam termin nie został sprzedany dwa razy. Przyszłe rezerwacje przenosimy razem według planu wdrożenia. Automatycznego importu jeszcze nie ma.'],
 ['Jak długo termin czeka na płatność?','Tyle, ile ustawisz w panelu. Jeśli gość nie zapłaci w tym czasie, termin wraca do sprzedaży.'],
 ['Czy goście dostają potwierdzenia?','Tak, mailem i SMS-em, gdy w trakcie wdrożenia podłączymy Twoje konta do wysyłki.'],
 ['Czym jest program Founding Partners?','To płatny pilotaż dla pięciu firm: osobiste wdrożenie, szkolenie i wspólne dopracowanie systemu. Zgłoszenie jest bezpłatne i niezobowiązujące. Koszt i zakres poznasz przed akceptacją.'],
 ['Czy demo pokazuje prawdziwą firmę?','Nie. gokart4you to wymyślona firma z przykładowymi danymi. Płatności i wiadomości w demo są tylko symulowane.']
];
{const q=$('#qa');if(q)q.innerHTML=FAQ.map(f=>`<details><summary>${esc(f[0])}</summary><p>${esc(f[1])}</p></details>`).join('')}

/* ---------- sytuacje z recepcji: małe kalendarze ---------- */
const CASES=[
 {h:'Grupa na jeden termin',p:'Gość zaznacza dwa gokarty i widzi tylko godziny, w których oba są wolne. Rezerwacja trafia do kalendarza jako jedna grupa z jedną płatnością.',
  cols:['Sport 3','Sport 5','Pro 11'],rows:['13:30','14:00','14:30'],b:[[0,1,1,'g','Marta N. · grupa'],[1,1,1,'g','Marta N. · grupa'],[2,0,1,'n','Piotr M.']],f:['2 gokarty · 14:00–14:20','<b>1 płatność</b>']},
 {h:'Stanowisko w serwisie',p:'Oznaczasz gokart jako nieczynny na kilka godzin. Gość nie zobaczy go w wyborze, a recepcja widzi serwis w kalendarzu.',
  cols:['Pro 11','Pro 14','Tandem 27'],rows:['12:00','12:30','13:00'],b:[[2,0,3,'s','Serwis · nieczynne'],[0,1,1,'n','Ola K.'],[1,2,1,'n','Tomek R.']],f:['Tandem 27 · 12:00–13:30','<b>niewidoczny dla gości</b>']},
 {h:'Zmiana wizyty',p:'Gość zmienia termin z linku w potwierdzeniu. Grupa przenosi się w całości, a w historii rezerwacji zostaje wpis o zmianie.',
  cols:['Sport 3','Sport 5','Sport 8'],rows:['16:00','16:30','17:00'],b:[[0,2,1,'g','Firma Delta'],[1,2,1,'g','Firma Delta'],[2,0,1,'n','Ewa L.']],f:['16:00 → 17:00','<b>historia: zmiana przez gościa</b>']},
 {h:'Bon i rozliczenie',p:'Gość płaci bonem przy rezerwacji, a resztę dopłaca na miejscu. Recepcja widzi, ile zostało do pobrania. Na koniec miesiąca zamykasz rozliczenie w panelu.',lim:'Gotowej karty bonu do druku jeszcze nie ma. Kupujący dostaje kod.',
  cols:['Junior 1','Junior 2','Sport 3'],rows:['10:00','10:30','11:00'],b:[[0,1,1,'d','Kasia P.'],[1,0,1,'n','Bon B-120'],[2,2,1,'n','Jan B.']],f:['Bon B-120: −79 zł','<b>Do zapłaty na miejscu: 20 zł</b>']}
];
{const box=$('#cases');if(box)box.innerHTML=CASES.map(c=>{
 const g=`grid-template-columns:52px repeat(${c.cols.length},1fr)`;
 const cells=c.rows.map(r=>`<div class="t">${r}</div>`+c.cols.map(()=>'<div class="c"></div>').join('')).join('');
 const blocks=c.b.map(([col,row,n,cl,t])=>`<div class="b ${cl}" style="left:calc(52px + (100% - 52px) * ${col}/${c.cols.length} + 3px);width:calc((100% - 52px)/${c.cols.length} - 6px);top:${34+row*34+3}px;height:${n*34-6}px">${esc(t)}</div>`).join('');
 return `<article class="case"><div class="ctext"><h3>${esc(c.h)}</h3><p>${esc(c.p)}</p>${c.lim?`<p class="lim">${esc(c.lim)}</p>`:''}</div>
 <div class="mini" aria-hidden="true"><div class="mh">Kalendarz<span>dane przykładowe</span></div><div class="mg" style="${g}"><div class="hd"></div>${c.cols.map(x=>`<div class="hd">${x}</div>`).join('')}${cells}${blocks}</div><div class="mf"><span>${c.f[0]}</span><span>${c.f[1]}</span></div></div></article>`}).join('')}

/* ---------- dokumenty w stopce ---------- */
{const L=[['polityka','Polityka prywatności'],['regulamin','Regulamin']].filter(([k])=>KONFIG.prawne[k]);const f=$('#fLegal');
 if(f){f.hidden=!L.length;$('ul',f).innerHTML=L.map(([k,n])=>`<li><a href="${esc(KONFIG.prawne[k])}">${n}</a></li>`).join('')}}

/* =====================================================
   TRYB PREMIERY (z serwera, wspólny ze stroną, API i panelem operatora)
   ===================================================== */
const MODES=['FOUNDING_PARTNERS','WAITLIST','PUBLIC_LAUNCH'];
async function loadMode(){
 if(!isProd&&Q.get('podglad')){ // podgląd lokalny, nie działa na produkcji
  const m=Q.get('podglad');if(m==='BLAD')return {error:true};
  const [t,h]=(Q.get('miejsca')||'1,0').split(',').map(Number);
  return {mode:MODES.includes(m)?m:'FOUNDING_PARTNERS',seats:{total:5,taken:t||0,held:h||0,free:Math.max(0,5-(t||0)-(h||0))},
   terms:Q.get('warunki')==='1'?{approved:true,items:['10% rabatu na wdrożenie','Gwarancja uzgodnionej ceny abonamentu przez 12 miesięcy','90 dni priorytetowej obsługi','Bezpośredni kontakt z twórcą systemu','Wpływ na kolejność nowych funkcji','Dobrowolny wcześniejszy dostęp do nowych funkcji']}:null,
   formOpen:m==='FOUNDING_PARTNERS'&&(5-(t||0)-(h||0))>0,waitlistOpen:true,contactOpen:true,salesOpen:m==='PUBLIC_LAUNCH'&&Q.get('ceny')==='1',preview:true};
 }
 try{const c=new AbortController(),t=setTimeout(()=>c.abort(),KONFIG.timeoutMs);
  const r=await fetch(KONFIG.api+'/api/premiera',{signal:c.signal,headers:{accept:'application/json'}});clearTimeout(t);
  if(!r.ok)throw 0;const j=await r.json();if(!MODES.includes(j.mode))throw 0;return j}
 catch(_){return {error:true}}
}

// wysokość paska programu: pierwszy ekran wypełnia dokładnie to, co zostaje pod paskiem
const barH=()=>{const b=$('#fpbar');document.documentElement.style.setProperty('--bar',(b&&!b.hidden?b.offsetHeight:0)+'px')};
addEventListener('resize',barH);

/* Pięć miejsc jako pięć niebieskich pól. Gdy wszystkie są przyjęte, pola układają się raz w kalendarz.
   Ruch trwa ok. 1,5 s, nie blokuje strony, kliknięcie go pomija, a przy ograniczonym ruchu widać od razu wynik. */
const SEAT_KEY='rezervly.miejsca.komplet';
function seatsArt(tot,t,h){
 const f=Math.max(0,tot-t-h),full=t>=tot;
 const cells=Array.from({length:tot},(_,i)=>`<rect class="cell ${i<t?'t':i<t+h?'h':'f'}" style="--i:${i}" x="0" y="0" width="52" height="52" rx="8"/>`).join('');
 return `<svg class="seatart${full?' full':''}" viewBox="0 0 300 ${full?132:56}" role="img" aria-label="${full?'Wszystkie pięć miejsc jest zajętych':`Przyjęte: ${t}, w trakcie finalizacji: ${h}, wolne: ${f}`}">${full?'<g class="cal" aria-hidden="true"><rect class="fr" x="91" y="14" width="118" height="110" rx="14" pathLength="1"/><path class="fr" d="M91 46H209" pathLength="1"/><path class="fr" d="M121 6V22M179 6V22" pathLength="1"/></g>':''}${cells}</svg>`}
function playSeats(box){
 const a=$('.seatart.full',box);if(!a)return;
 let seen=false;try{seen=sessionStorage.getItem(SEAT_KEY)==='1'}catch(_){}
 const end=()=>{a.classList.remove('wait');a.classList.add('done');try{sessionStorage.setItem(SEAT_KEY,'1')}catch(_){}};
 if(seen||matchMedia('(prefers-reduced-motion:reduce)').matches||!('IntersectionObserver' in window)){a.classList.add('still');return end()}
 a.classList.add('wait');
 const skip=()=>{a.classList.add('still');end()};
 a.addEventListener('click',skip,{once:true});
 const io=new IntersectionObserver(e=>{if(!e.some(x=>x.isIntersecting))return;io.disconnect();setTimeout(end,250)},{threshold:.6});io.observe(a)}

// Na produkcji bez zatwierdzonej polityki prywatności formularz jest wyłączony, więc strona nie zaprasza do pisania.
const formOff=isProd&&!KONFIG.prawne.polityka;
let STATE={error:true};
function applyMode(s,keepForm){
 STATE=s;const m=s.error?null:s.mode;document.body.dataset.mode=m||'BLAD';
 $$('[data-mode-show]').forEach(el=>{el.hidden=!m||!el.dataset.modeShow.split(' ').includes(m)});
 // cennik tylko po zatwierdzeniu cen (salesOpen z serwera); bez tego zostaje samo zapytanie
 if($('#oferta')&&s.salesOpen!==true)$('#oferta').hidden=true;
 // pasek programu
 const bar=$('#fpbar'),seats=s.seats||{};
 if(bar){let txt='',link='Sprawdź warunki',href='/founding-partners';
  if(m==='FOUNDING_PARTNERS'){
   if(seats.free>0)txt=`<b>Founding Partners</b><span class="lg"> · Przyjmujemy zgłoszenia od pięciu firm</span>`;
   else if(seats.held>0){txt=`<b>Founding Partners</b><span class="lg"> · Ostatnie miejsca są w trakcie finalizacji</span>`;link='Dołącz do listy oczekujących';href='/#zglos'}
   else {txt=`<b>Founding Partners</b><span class="lg"> · Wszystkie miejsca są zajęte</span>`;link='Dołącz do listy oczekujących';href='/#zglos'}
  }else if(m==='WAITLIST'){txt=`<b>Founding Partners</b> · Nabór zamknięty`;link='Dołącz do listy oczekujących';href='/#zglos'}
  bar.hidden=!txt;$('#fpbarTxt').innerHTML=txt;const a=$('#fpbarLink');a.textContent=link;a.href=href;barH()}
 // główne CTA
 // „Zamów wdrożenie” tylko gdy serwer otworzył sprzedaż (salesOpen); bez tego zapytanie, nie zamówienie
 const sales=m==='PUBLIC_LAUNCH'&&s.salesOpen===true;
 const label=m==='WAITLIST'?'Dołącz do listy oczekujących':m==='PUBLIC_LAUNCH'?(sales?'Zamów wdrożenie':'Zapytaj o wdrożenie'):m?'Zgłoś firmę':'Napisz do nas';
 $$('[data-cta=primary]').forEach(a=>a.textContent=label);
 // panel właściciela i aplikacja w demo potrzebują silnika z trybem premiery; bez niego nie obiecujemy wejścia
 $$('[data-live]').forEach(el=>{el.hidden=!m});$$('[data-nolive]').forEach(el=>{el.hidden=!!m});
 $$('[data-demo=guest]').forEach(x=>{x.href=KONFIG.demo+(m?KONFIG.demoGosc:'/')}); // starsza wersja demo nie zna /demo/gosc
 if(formOff){
  $$('[data-cta=primary]').forEach(a=>{if(a.closest('#nav')){a.textContent='Wypróbuj demo';a.href='/#demo'}else if(page==='home'){a.textContent='Jak to działa';a.href='#jak'}else a.hidden=true});
  $$('[data-kind]').forEach(a=>{(a.closest('li')||a).hidden=true});
 }
 // miejsca
 const box=$('#seats');
 if(box&&m){const tot=seats.total||5,t=seats.taken||0,h=seats.held||0,f=Math.max(0,tot-t-h);
  let msg,btn;
  if(m==='WAITLIST'){msg='Nabór jest zamknięty. Zostaw adres, a napiszemy, gdy otworzymy kolejne miejsca.';btn='Dołącz do listy oczekujących'}
  else if(f>0){msg=h?`${h===1?'Jedno miejsce jest':h+' miejsca są'} w trakcie finalizacji.`:'';btn='Zgłoś firmę'}
  else if(h>0){msg='Ostatnie miejsce jest w trakcie finalizacji. Jeśli finalizacja się nie uda, miejsce wróci do naboru.';btn='Dołącz do listy oczekujących'}
  else {msg='Wszystkie miejsca są zajęte.';btn='Dołącz do listy oczekujących'}
  box.innerHTML=`<div class="k">Miejsca w programie</div><div class="v">${m==='WAITLIST'?'Nabór zamknięty':`Wolne: ${f} z ${tot}`}</div>
   ${seatsArt(tot,t,h)}
   <div class="k">Przyjęte firmy: ${t} · W trakcie finalizacji: ${h}</div>${msg?`<p class="warn">${esc(msg)}</p>`:''}
   <a class="btn" href="#zglos">${btn}</a>
   <p class="k" style="margin-top:14px">Miejsce zajmuje dopiero zaakceptowana współpraca i potwierdzona wpłata za wdrożenie. Samo zgłoszenie miejsca nie blokuje.</p>`;playSeats(box)}
 // warunki programu: tylko zatwierdzone
 const tb=$('#fpTerms');
 if(tb)tb.innerHTML=s.terms&&s.terms.approved!==false&&s.terms.items?.length?`<ul>${s.terms.items.map(i=>`<li>${esc(typeof i==="string"?i:(i.text||i.title||""))}</li>`).join('')}</ul>`:
  `<p>Koszt wdrożenia, abonament i warunki programu dostajesz na piśmie w prywatnej ofercie. Płacisz dopiero po jej akceptacji.</p>`;
 // formularz
 if(!isProd && ['FOUNDING_PARTNERS','WAITLIST','PUBLIC_LAUNCH','BLAD'].includes(Q.get('podglad'))){
  for(const a of document.links){
   if(a.origin!==location.origin || !['/','/founding-partners','/founding-partners/'].includes(a.pathname))continue;
   if(a.getAttribute('href').startsWith('#'))continue;
   const dest=new URL(a.href);
   for(const key of ['podglad','warunki','miejsca','ceny'])if(Q.has(key))dest.searchParams.set(key,Q.get(key));
   a.href=dest.href;
  }
 }
 if(keepForm)return;
 Form.init(m,s);
 // oferta w pełnym starcie: istniejący konfigurator
 if(sales&&$('#oferta')){const sc=document.createElement('script');sc.src='assets/oferta.js';document.body.appendChild(sc)}
 oldHash(m);
 // podgląd trybów, tylko poza produkcją
 if(s.preview&&!$('.modebar')){const d=document.createElement('nav');d.className='modebar';d.setAttribute('aria-label','Podgląd trybu (tylko poza produkcją)');
  const cur=Q.get('podglad');d.innerHTML='Podgląd: '+['FOUNDING_PARTNERS','WAITLIST','PUBLIC_LAUNCH','BLAD'].map(x=>{const u=new URLSearchParams(Q);u.set('podglad',x);return `<a href="?${u}" aria-current="${x===cur}">${x==='BLAD'?'brak API':x.replace('_',' ').toLowerCase()}</a>`}).join('');document.body.appendChild(d)}
}

/* =====================================================
   FORMULARZ: zgłoszenie (3 kroki), lista oczekujących, kontakt
   ===================================================== */
const Form=(()=>{
 const KEY='rezervly.zgloszenie.v1',KKEY='rezervly.leadKey';
 let primary='FOUNDING',kind='FOUNDING',step=1,busy=false,D={};
 try{const s=JSON.parse(sessionStorage.getItem(KEY));if(s){D=s.d||{};step=s.step||1;kind=s.kind||kind}}catch(_){}
 const save=()=>{try{sessionStorage.setItem(KEY,JSON.stringify({d:D,step,kind}))}catch(_){}};
 const kkey=()=>KKEY+'.'+kind; // osobny klucz dla każdego rodzaju: ponowiony kontakt nie może udawać zapisanego zgłoszenia
 const lkey=()=>{const KK=kkey();let k=sessionStorage.getItem(KK);if(!k){k=(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2));sessionStorage.setItem(KK,k)}return k};
 const newKey=()=>sessionStorage.removeItem(kkey());
 let root,mode;
 const IND=['Karting','Simracing','VR','Escape room','Kręgielnia','Stanowiska na godziny','Inna branża'];
 const INT=['Telefonicznie','Booksy lub inny system','Formularz albo e-mail','Wiadomości w mediach społecznościowych','Inaczej'];
 const SC=['1–3 stanowiska','4–8 stanowisk','9 i więcej'];
 const WHEN=['Jak najszybciej','W lutym 2027','W marcu 2027','Później'];
 const v=k=>esc(D[k]??'');
 const opt=(a,k)=>`<option value="">Wybierz</option>`+a.map(x=>`<option${D[k]===x?' selected':''}>${esc(x)}</option>`).join('');
 const fld=(id,lab,inp,opt)=>`<div class="fld"><label for="f_${id}">${lab}${opt?' <span class="opt">(opcjonalnie)</span>':''}</label>${inp}<span class="err" id="f_${id}_e"></span></div>`;
 const inp=(id,type,ac,extra='')=>`<input id="f_${id}" name="${id}" type="${type}" autocomplete="${ac}" value="${v(id)}" aria-describedby="f_${id}_e" ${extra}>`;
 const privacy=()=>`<p class="fsmall">Dane z formularza wykorzystamy tylko do odpowiedzi na to zgłoszenie.${KONFIG.prawne.polityka?` <a href="${esc(KONFIG.prawne.polityka)}">Polityka prywatności</a>.`:''}</p>`;

 function html(){
  if(kind==='CONTACT')return `<form class="form" id="lead" novalidate><p class="fsmall" style="margin:0 0 16px">Pytanie ogólne, niezależnie od naboru.</p>
   ${fld('name','Imię',inp('name','text','given-name'))}${fld('email','E-mail',inp('email','email','email'))}
   ${fld('problem','Wiadomość',`<textarea id="f_problem" name="problem" maxlength="2000" aria-describedby="f_problem_e">${v('problem')}</textarea>`)}
   <div class="hp" aria-hidden="true"><label for="f_www">Zostaw puste</label><input id="f_www" name="www" tabindex="-1" autocomplete="off"></div>
   <div class="factions"><button class="btn" type="submit">Wyślij wiadomość</button>${primary!=='CONTACT'?`<button class="btn alt" type="button" data-k="${primary}">Wróć do zgłoszenia</button>`:''}</div>
   <div class="fstat" id="fstat" role="status" aria-live="polite"></div>${privacy()}</form>`;
  if(kind==='WAITLIST')return `<form class="form" id="lead" novalidate><p class="fsmall" style="margin:0 0 16px">Napiszemy jedną wiadomość, gdy otworzymy kolejne miejsca.</p>
   ${fld('name','Imię',inp('name','text','given-name'))}${fld('email','E-mail',inp('email','email','email'))}${fld('company','Firma',inp('company','text','organization'),1)}
   <label class="chk"><input type="checkbox" id="f_waitlistConsent" ${D.waitlistConsent?'checked':''} aria-describedby="f_waitlistConsent_e"><span>Zgadzam się na wiadomość e-mail o otwarciu kolejnych miejsc w programie.</span></label><span class="err" id="f_waitlistConsent_e"></span>
   <div class="hp" aria-hidden="true"><label for="f_www">Zostaw puste</label><input id="f_www" name="www" tabindex="-1" autocomplete="off"></div>
   <div class="factions"><button class="btn" type="submit">Dołącz do listy</button><button class="btn alt" type="button" data-k="CONTACT">Mam pytanie</button></div>
   <div class="fstat" id="fstat" role="status" aria-live="polite"></div>${privacy()}</form>`;
  const st=['Kontakt','Twój obiekt','Start'];
  const s1=`${fld('name','Imię',inp('name','text','given-name'))}${fld('company','Nazwa firmy',inp('company','text','organization'))}
   <div class="two">${fld('email','E-mail',inp('email','email','email'))}${fld('phone','Telefon',inp('phone','tel','tel'),1)}</div>
   ${fld('website','Adres strony',inp('website','text','url',`inputmode="url" placeholder="twojafirma.pl" ${D.noWebsite?'disabled':''}`))}
   <label class="chk"><input type="checkbox" id="f_noWebsite" ${D.noWebsite?'checked':''}><span>Nie mam jeszcze strony</span></label>`;
  const s2=`${fld('industry','Branża',`<select id="f_industry" aria-describedby="f_industry_e">${opt(IND,'industry')}</select>`)}
   ${fld('intake','Jak dziś przyjmujecie rezerwacje?',`<select id="f_intake" aria-describedby="f_intake_e">${opt(INT,'intake')}</select>`)}
   ${fld('scale','Liczba stanowisk',`<select id="f_scale">${opt(SC,'scale')}</select>`,1)}`;
  const s3=`${fld('problem','Co dziś najbardziej przeszkadza w rezerwacjach?',`<textarea id="f_problem" maxlength="2000" aria-describedby="f_problem_e" placeholder="Na przykład: telefony w czasie obsługi gości, podwójne rezerwacje, brak wpłat z góry">${v('problem')}</textarea>`)}
   ${fld('desiredDate','Kiedy chcesz zacząć?',`<select id="f_desiredDate" aria-describedby="f_desiredDate_e">${opt(WHEN,'desiredDate')}</select>`)}
   <label class="chk"><input type="checkbox" id="f_interviews" ${D.interviews?'checked':''}><span>Mogę po wdrożeniu kilka razy krótko porozmawiać o tym, jak działa system.</span></label>`;
  return `<form class="form" id="lead" novalidate>
   <ol class="fsteps">${st.map((t,i)=>`<li class="${i+1===step?'now':i+1<step?'done':''}" ${i+1===step?'aria-current="step"':''}>${i+1}. ${t}</li>`).join('')}</ol>
   ${step===1?s1:step===2?s2:s3}
   <div class="hp" aria-hidden="true"><label for="f_www">Zostaw puste</label><input id="f_www" name="www" tabindex="-1" autocomplete="off"></div>
   <div class="factions">${step>1?`<button class="btn alt" type="button" id="back">Wstecz</button>`:'<span></span>'}<button class="btn" type="submit">${step<3?'Dalej':'Wyślij zgłoszenie'}</button></div>
   <div class="fstat" id="fstat" role="status" aria-live="polite"></div>
   <p class="fsmall">Zgłoszenie jest bezpłatne i niezobowiązujące. Nie potrzebujesz konta ani danych płatniczych. <button type="button" class="link" data-k="CONTACT" style="background:none;border:0;padding:0;font:inherit;color:inherit;cursor:pointer;text-decoration:underline">Masz tylko pytanie?</button></p>${privacy()}</form>`;
 }
 function collect(){
  $$('#lead input,#lead select,#lead textarea').forEach(el=>{const k=el.id.replace(/^f_/,'');if(k==='www')return;D[k]=el.type==='checkbox'?el.checked:el.value.trim()});save();
 }
 function err(id,msg){const el=$('#f_'+id),e=$('#f_'+id+'_e');if(el)el.setAttribute('aria-invalid','true');if(e)e.textContent=msg;return el}
 function clear(){$$('#lead [aria-invalid]').forEach(e=>e.removeAttribute('aria-invalid'));$$('#lead .err').forEach(e=>e.textContent='')}
 const status=(t,c)=>{const s=$('#fstat');s.className='fstat '+(c||'');s.innerHTML=t};
 const mailOk=s=>/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s||'');
 function validate(){
  clear();const bad=[];
  const need=(k,msg)=>{if(!D[k])bad.push(err(k,msg))};
  if(kind==='CONTACT'){if((D.name||'').length<2)bad.push(err('name','Wpisz imię.'));if(!mailOk(D.email))bad.push(err('email','Wpisz poprawny adres e-mail.'));need('problem','Wpisz wiadomość.')}
  else if(kind==='WAITLIST'){if((D.name||'').length<2)bad.push(err('name','Wpisz imię.'));if(!mailOk(D.email))bad.push(err('email','Wpisz poprawny adres e-mail.'));if(!D.waitlistConsent)bad.push(err('waitlistConsent','Zaznacz zgodę, żebyśmy mogli napisać o nowych miejscach.'))}
  else if(step===1){if((D.name||'').length<2)bad.push(err('name','Wpisz imię.'));need('company','Wpisz nazwę firmy.');if(!mailOk(D.email))bad.push(err('email','Wpisz poprawny adres e-mail.'));
   if(D.phone&&!/^[+\d][\d\s-]{6,}$/.test(D.phone))bad.push(err('phone','Wpisz numer telefonu, na przykład 600 000 000.'));
   if(!D.noWebsite&&!D.website)bad.push(err('website','Wpisz adres strony albo zaznacz, że jej nie masz.'));
   else if(!D.noWebsite&&!/^(https?:\/\/)?[^\s.]+\.[^\s]{2,}$/i.test(D.website))bad.push(err('website','Wpisz adres strony, na przykład twojafirma.pl.'))}
  else if(step===2){need('industry','Wybierz branżę.');need('intake','Wybierz, jak przyjmujecie rezerwacje.')}
  else if(step===3){need('problem','Napisz w jednym zdaniu, co chcesz poprawić.');need('desiredDate','Wybierz termin.')}
  if(bad.length){status('Popraw zaznaczone pola.','bad');bad[0]?.focus();return false}return true;
 }
 function body(){
  const b={kind,name:D.name,email:D.email,idempotencyKey:lkey(),utm:UTM,source:page==='fp'?'founding-partners':'strona-glowna',www:$('#f_www')?.value||''};
  if(kind==='CONTACT'){b.note=D.problem;b.noWebsite=true}
  else if(kind==='WAITLIST'){b.company=D.company||null;b.waitlistConsent=!!D.waitlistConsent;b.noWebsite=true}
  else Object.assign(b,{company:D.company,phone:D.phone||null,website:D.noWebsite?null:D.website,noWebsite:!!D.noWebsite,industry:D.industry,intake:D.intake,scale:D.scale||null,problem:D.problem,desiredDate:D.desiredDate,interviews:!!D.interviews});
  // po pilotażu to samo zgłoszenie jest zwykłym zapytaniem: nabór FOUNDING jest wtedy zamknięty i serwer odpowiada 409
  if(kind==='FOUNDING'&&mode==='PUBLIC_LAUNCH'){b.kind='CONTACT';
   if(STATE.salesOpen===true)try{const w=JSON.parse(localStorage.getItem('rezervly.wybor.v1'))||{};if(w.wer){b.plan=w.wer;b.billing=w.okres==='y'?'y':'m';b.setup=w.wdr||null}}catch(_){}}
  return b;
 }
 async function send(){
  if(busy)return;
  if(STATE.preview){status('Podgląd trybu: pola są poprawne, ale nic nie zostało wysłane ani zapisane.','info');return}
  busy=true;const btn=$('#lead [type=submit]');btn.disabled=true;status('Zapisuję…','info');
  let r,j={};
  try{const c=new AbortController(),t=setTimeout(()=>c.abort(),12000);
   r=await fetch(KONFIG.api+'/api/leads',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body()),signal:c.signal});clearTimeout(t);
   j=await r.json().catch(()=>({}))}catch(_){r=null}
  busy=false;btn.disabled=false;
  if(r&&(r.status===201||r.status===200)&&j.id){
   metric('form_submit');
   const nr=String(j.id).slice(-6).toUpperCase();
   const next=kind==='FOUNDING'?'Przeczytamy je i napiszemy na podany adres e-mail z propozycją krótkiej rozmowy. W rozmowie przedstawimy koszt i zakres, zanim cokolwiek zaakceptujesz.':kind==='WAITLIST'?'Gdy otworzymy kolejne miejsca, dostaniesz jedną wiadomość na podany adres.':'Odpowiemy na podany adres e-mail.';
   const done=kind;newKey();D={};step=1;try{sessionStorage.removeItem(KEY)}catch(_){}
   root.innerHTML=`<div class="form"><div class="fstat ok" role="status" tabindex="-1" id="fdone"><b>${done==='FOUNDING'?'Zgłoszenie zapisane.':done==='WAITLIST'?'Jesteś na liście oczekujących.':'Wiadomość zapisana.'}</b> Numer: ${esc(nr)}.<br>${next}</div><p class="fsmall"><a class="link" href="#demo">Wróć do demo</a></p></div>`;
   $('#fdone').focus();return}
  if(r&&r.status===422){const el=j.field?err(j.field==='note'?'problem':j.field,j.error||'Sprawdź to pole.'):null;
   if(el&&!el.closest('form'))1;
   if(!el&&kind==='FOUNDING'){ // pole z innego kroku
    const s={name:1,company:1,email:1,phone:1,website:1,industry:2,intake:2,scale:2,problem:3,desiredDate:3}[j.field];if(s&&s!==step){step=s;render();err(j.field,j.error||'Sprawdź to pole.')}}
   status(esc(j.error||'Sprawdź dane w formularzu.'),'bad');(el||$('#lead [aria-invalid]'))?.focus();return}
  if(r&&r.status===503){status('Formularz jest chwilowo wyłączony. Twoje dane zostały w formularzu. Spróbuj ponownie później.','bad');return}
  if(r&&r.status===429){status('Za dużo prób w krótkim czasie. Spróbuj ponownie za kilka minut. Twoje dane zostały w formularzu.','bad');return}
  if(r&&r.status===409){ // tryb zmienił się w trakcie wypełniania
   status(`Nabór właśnie się zmienił i nie przyjmujemy teraz zgłoszeń do programu. Twoje dane zostały w formularzu. <button type="button" class="btn alt" data-k="WAITLIST" style="margin-top:10px">Dołącz do listy oczekujących</button>`,'bad');
   loadMode().then(s=>{if(!s.error){applyMode(s,true);mode=s.mode;primary=s.waitlistOpen===false?'CONTACT':'WAITLIST';if(primary==='CONTACT')status('Nabór i lista oczekujących są zamknięte. <button class="btn alt" type="button" data-k="CONTACT">Napisz do nas</button>','bad')}});return}
  status('Nie udało się zapisać. Twoje dane zostały w formularzu, spróbuj ponownie za chwilę.','bad');
 }
 function render(){
  root.innerHTML=html();
  const f=$('#lead');
  f.addEventListener('input',collect);f.addEventListener('change',collect);
  const nw=$('#f_noWebsite');if(nw)nw.onchange=()=>{collect();const w=$('#f_website');w.disabled=nw.checked;if(nw.checked){w.removeAttribute('aria-invalid');$('#f_website_e').textContent=''}};
  const back=$('#back');if(back)back.onclick=()=>{collect();step--;save();render();$('#lead input,#lead select,#lead textarea')?.focus()};
  f.addEventListener('click',e=>{const k=e.target.closest('[data-k]');if(k){collect();setKind(k.dataset.k,true)}});
  f.onsubmit=e=>{e.preventDefault();collect();if(!validate())return;
   if(kind==='FOUNDING'&&step<3){step++;save();render();$('#lead input,#lead select,#lead textarea')?.focus();return}
   send()};
 }
 function setKind(k,focus){if(busy)return;kind=k==='CONTACT'?k:k==='WAITLIST'&&STATE.waitlistOpen!==false?'WAITLIST':primary;k=kind;if(k==='FOUNDING')step=Math.min(step,3);save();render();
   $('#zg-h').textContent=k==='WAITLIST'?'Dołącz do listy oczekujących':k==='CONTACT'?'Napisz do nas':mode==='PUBLIC_LAUNCH'?(STATE.salesOpen===true?'Zamów wdrożenie':'Zapytaj o wdrożenie'):'Zgłoś firmę';
  $('#zgLead').textContent=k==='WAITLIST'?'Wystarczy imię i e-mail. Nie wysyłamy nic poza informacją o nowych miejscach.':k==='CONTACT'?'Masz pytanie o system albo program? Napisz, odpowiemy mailem.':'Trzy krótkie kroki, około dwóch minut. Nie potrzebujesz konta ani danych płatniczych.';
  if(focus)$('#lead input')?.focus()}
 function init(m,s){
  root=$('#formRoot');if(!root)return;mode=m;
  if(formOff){$('#zg-h').textContent='Zgłoszenia otworzymy wkrótce';$('#zgLead').textContent='';root.innerHTML=`<div class="formoff">Formularz uruchomimy po opublikowaniu polityki prywatności. Do tego czasu możesz <a class="link" href="/#demo">wypróbować demo</a>.</div>`;return}
  let k='FOUNDING';
  if(!m)k='CONTACT';                                   // brak API: tylko kontakt
  else if(m==='WAITLIST'&&k==='FOUNDING')k=s.waitlistOpen===false?'CONTACT':'WAITLIST';
  else if(m==='FOUNDING_PARTNERS'&&(s.formOpen===false||(s.seats&&s.seats.free===0))&&k==='FOUNDING')k=s.waitlistOpen===false?'CONTACT':'WAITLIST';
  primary=k;
  setKind(location.hash==='#kontakt'?'CONTACT':k);
  $$('[data-kind],[data-cta=primary]').forEach(a=>{
   a.href='#zglos';
   a.onclick=()=>{if(kind!==(a.dataset.kind||primary))setKind(a.dataset.kind||primary)};
  });
 }
 return {init};
})();

/* belka menu jest ciemna nad granatowymi sekcjami i jasna nad jasnymi */
(()=>{
 const nav=$('#nav');if(!nav)return;
 const tone=()=>{q=0;const y=nav.getBoundingClientRect().top+30;
  const s=$$('main section[data-sec],footer[data-sec]').find(s=>{if(s.hidden)return false;const r=s.getBoundingClientRect();return r.top<=y&&r.bottom>y});
  nav.classList.toggle('dk',!!s&&s.classList.contains('on-dark'))};
 let q=0;
 addEventListener('scroll',()=>{if(!q)q=requestAnimationFrame(tone)},{passive:true});addEventListener('resize',tone);
 new MutationObserver(tone).observe(document.body,{attributes:true,subtree:true,attributeFilter:['hidden']});
 tone();
})();

loadMode().then(s=>applyMode(s));
})();
