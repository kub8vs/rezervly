// Testy strony Rezervly (masterprompt 27.12): node strona/testy/e2e-premiera.mjs [katalog-zrzutów]
// Uruchamia własny serwer plików strony (port 8090) i atrapę API silnika (port 8791). Chromium z Playwright.
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);const {chromium}=require('playwright');
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const OUT=process.argv[2]||'/tmp/rezervly-zrzuty';fs.mkdirSync(OUT,{recursive:true});
const res=[];const ok=(n,c,d='')=>{res.push([c?'OK':'BŁĄD',n,typeof d==='string'?d:JSON.stringify(d)]);console.log((c?'OK  ':'BŁĄD')+' | '+n+(c?'':' | '+(typeof d==='string'?d:JSON.stringify(d))))};

/* serwer plików: jak Vercel z cleanUrls */
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.jpg':'image/jpeg','.webp':'image/webp','.mp4':'video/mp4','.woff2':'font/woff2','.png':'image/png'};
const files=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';let f=path.join(ROOT,p);
 if(fs.existsSync(f)&&fs.statSync(f).isDirectory())f+='/index.html';if(!fs.existsSync(f)&&fs.existsSync(f+'.html'))f+='.html';if(!fs.existsSync(f)){r.writeHead(404);return r.end()}
 r.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});
await new Promise(r=>files.listen(8090,r));

/* atrapa API silnika */
let API={mode:'FOUNDING_PARTNERS',seats:{total:5,taken:1,held:1,free:3},terms:null,formOpen:true,waitlistOpen:true,contactOpen:true};
let LEAD='ok';let calls=[];const seen=new Map();
const api=http.createServer((q,r)=>{const h={'access-control-allow-origin':'*','access-control-allow-headers':'content-type','content-type':'application/json'};
 if(q.method==='OPTIONS'){r.writeHead(204,h);return r.end()}
 if(q.url.startsWith('/api/premiera')){if(API==='down'){r.writeHead(503,h);return r.end('{}')}r.writeHead(200,h);return r.end(JSON.stringify(API))}
 if(q.url.startsWith('/api/metryki')){r.writeHead(204,h);return r.end()}
 if(q.url.startsWith('/api/leads')){let b='';q.on('data',d=>b+=d);q.on('end',()=>{const j=JSON.parse(b||'{}');calls.push(j);
  const send=(s,o)=>setTimeout(()=>{r.writeHead(s,h);r.end(JSON.stringify(o))},150);
  if(LEAD==='500')return send(500,{error:'x'});if(LEAD==='429')return send(429,{error:'limit'});if(LEAD==='503')return send(503,{error:'off'});
  if(LEAD==='409')return send(409,{error:'Nabór zamknięty',mode:'WAITLIST'});
  if(LEAD==='422')return send(422,{field:'company',error:'Podaj nazwę firmy.'});
  if(j.kind==='WAITLIST'&&!j.waitlistConsent)return send(422,{field:'waitlistConsent',error:'Brak zgody'});
  if(seen.has(j.idempotencyKey))return send(200,{id:seen.get(j.idempotencyKey),kind:j.kind});
  const id='lead_'+Math.random().toString(36).slice(2,10);seen.set(j.idempotencyKey,id);send(201,{id,kind:j.kind})})}
 else{r.writeHead(404,h);r.end()}});
await new Promise(r=>api.listen(8791,r));

const B='http://127.0.0.1:8090';
const browser=await chromium.launch();
const errs=[];
let RUCH=true; // testy formularza nie sprawdzają animacji, więc idą z ograniczonym ruchem
async function open(url,w=1366,h=768,opts={}){const ctx=await browser.newContext({viewport:{width:w,height:h},reducedMotion:opts.reduced||!RUCH?'reduce':'no-preference',isMobile:w<600,hasTouch:w<600});
 await ctx.addInitScript(()=>{window.REZERVLY_API='http://127.0.0.1:8791'});
 await ctx.route(u=>u.hostname!=='127.0.0.1',r=>r.abort()); // test nie zależy od sieci
 const p=await ctx.newPage();p.on('pageerror',e=>errs.push(String(e)));p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errs.push(m.text())});
 await p.goto(B+url,{waitUntil:'networkidle'});await p.waitForTimeout(250);return p}
const shot=(p,n,full)=>p.screenshot({path:path.join(OUT,n+'.png'),fullPage:!!full});

/* 1. szerokości: pierwszy ekran, brak poziomego przewijania, linki menu */
for(const [w,h] of [[320,640],[360,780],[375,667],[390,844],[430,932],[768,1024],[1024,768],[1280,720],[1366,768],[1440,900],[1920,1080]]){
 const p=await open('/',w,h);
 const r=await p.evaluate(()=>{const h1=document.querySelector('h1').getBoundingClientRect(),c=document.querySelector('#hero .cta .btn').getBoundingClientRect();
  return {sw:document.documentElement.scrollWidth,vw:innerWidth,h1:h1.bottom<=innerHeight,cta:c.bottom<=innerHeight,img:document.querySelectorAll('#cov .cd').length===7&&document.querySelector('#cov .cd.c').getBoundingClientRect().width>200}});
 ok(`${w}px: tytuł i główny przycisk widoczne od razu`,r.h1&&r.cta,r);
 ok(`${w}px: brak poziomego przewijania`,r.sw<=r.vw,r);
 const fill=await p.evaluate(()=>{const h=document.querySelector('#hero').getBoundingClientRect(),c=document.querySelector('#cov .cd.c').getBoundingClientRect();return {bottom:Math.round(h.bottom),vh:innerHeight,karta:Math.round(innerHeight-c.top)}});
 ok(`${w}px: pierwszy ekran wypełnia okno, karta systemu wystaje od dołu`,fill.bottom>=fill.vh&&(h<=700||fill.karta>=60),fill);
 ok(`${w}px: karuzela ma siedem ekranów systemu`,r.img,r);
 const small=await p.evaluate(()=>[...document.querySelectorAll('a.btn,button.btn,.menu a,.burger')].filter(e=>e.offsetParent).map(e=>e.getBoundingClientRect()).filter(b=>b.height<42||b.width<42).length);
 ok(`${w}px: przyciski mają co najmniej 42 px wysokości`,small===0,small);
 await shot(p,`hero-${w}`);await p.context().close();
}

/* 2. menu: każdy odnośnik prowadzi do istniejącej sekcji lub strony */
{const p=await open('/');const links=await p.$$eval('#menu a',a=>a.map(x=>x.getAttribute('href')));
 for(const l of links){const [pth,hash]=l.split('#');const q=await p.context().newPage();await q.goto(B+l,{waitUntil:'networkidle'});
  const okk=hash?await q.evaluate(h=>!!document.getElementById(h)&&!document.getElementById(h).hidden,hash):(await q.title()).length>0;
  ok(`Menu: ${l} działa po wejściu z adresu`,okk);await q.close()}
 await p.context().close()}
{const p=await open('/',390,844);await p.click('#burger');const vis=await p.isVisible('#menu');await p.keyboard.press('Escape');const hid=!(await p.isVisible('#menu'));
 await p.click('#burger');await p.click('#menu a[href="/#faq"]');await p.waitForTimeout(1800);const y=await p.evaluate(()=>document.getElementById('faq').getBoundingClientRect().top);
 ok('Telefon: menu otwiera się, Escape zamyka, link przewija do sekcji',vis&&hid&&y<200,{vis,hid,y});await p.context().close()}

/* 3. wejścia do demo */
{const p=await open('/');const h=await p.$$eval('[data-demo]',a=>a.map(x=>x.href));
 ok('Demo: „Zarezerwuj jako gość” prowadzi do /demo/gosc w gokart4you',h.some(x=>x==='https://gokart4you.vercel.app/demo/gosc'),h);
 ok('Demo: „Otwórz panel właściciela” prowadzi do /demo/wlasciciel, nie do logowania',h.some(x=>x==='https://gokart4you.vercel.app/demo/wlasciciel')&&!h.some(x=>/logowanie/.test(x)),h);
 const real=await p.$eval('[id="2real"] a[href*="2realsimracing"]',a=>a.textContent);
 ok('2Real: link opisany jako realizacja, osobno od demo',/realizacj/i.test(real),real);
 ok('2Real: miejsce na wywiad ukryte',await p.$eval('#wywiad',e=>e.hidden));
 await p.context().close()}

/* 4. tryby */
{API={mode:'FOUNDING_PARTNERS',seats:{total:5,taken:1,held:1,free:3},terms:null,formOpen:true,waitlistOpen:true,contactOpen:true};
 const p=await open('/');const r=await p.evaluate(()=>({bar:document.getElementById('fpbar').hidden?null:document.getElementById('fpbar').innerText,seats:document.getElementById('seats').innerText,
  offer:document.getElementById('oferta').hidden,prices:/zł netto/.test(document.body.innerText),cta:[...document.querySelectorAll('[data-cta=primary]')].map(a=>a.textContent),terms:document.getElementById('fpTerms').innerText}));
 ok('FOUNDING_PARTNERS: pasek „Przyjmujemy zgłoszenia od pięciu firm”',/pięciu firm/.test(r.bar||''),r.bar);
 ok('FOUNDING_PARTNERS: licznik z API (wolne 3 z 5, 1 przyjęta, 1 w finalizacji)',/Wolne: 3 z 5/.test(r.seats)&&/Przyjęte firmy: 1/.test(r.seats)&&/finalizacji: 1/.test(r.seats),r.seats);
 ok('FOUNDING_PARTNERS: wybór wersji widoczny, kwoty ukryte',!r.offer&&!r.prices,r);
 ok('FOUNDING_PARTNERS: niezatwierdzone warunki nie są publikowane',!/10%|12 miesięcy|90 dni/.test(r.terms),r.terms);
 await shot(p,'tryb-founding-1366',true);await p.context().close()}
{API={mode:'FOUNDING_PARTNERS',seats:{total:5,taken:4,held:1,free:0},lastSeatPending:true,terms:null,formOpen:false,waitlistOpen:true,contactOpen:true};
 const p=await open('/');const r=await p.evaluate(()=>({bar:document.getElementById('fpbar').innerText,seats:document.getElementById('seats').innerText,form:document.getElementById('formRoot').innerText}));
 ok('Ostatnie miejsce w finalizacji: prawdziwy komunikat i lista oczekujących',/finalizacji/.test(r.bar)&&/Ostatnie miejsce jest w trakcie finalizacji/.test(r.seats)&&/listy oczekujących|Dołącz do listy/.test(r.form),r);
 await p.context().close()}
{API={mode:'WAITLIST',seats:{total:5,taken:5,held:0,free:0},terms:null,formOpen:false,waitlistOpen:true,contactOpen:true};
 const p=await open('/');const r=await p.evaluate(()=>({cta:[...document.querySelectorAll('[data-cta=primary]')].map(a=>a.textContent),form:document.getElementById('lead').innerText,demo:!document.getElementById('demo').hidden,real:!document.getElementById('2real').hidden}));
 ok('WAITLIST: przyciski naboru zamienione na zapis na listę',r.cta.every(t=>t==='Dołącz do listy oczekujących'),r.cta);
 ok('WAITLIST: formularz listy oczekujących ze zgodą, demo i realizacja zostają',/Zgadzam się/.test(r.form)&&r.demo&&r.real,r);
 await p.fill('#f_name','Ala');await p.fill('#f_email','ala@przyklad.pl');calls=[];await p.click('#lead [type=submit]');await p.waitForTimeout(300);
 ok('WAITLIST: bez zgody nie wysyła',calls.length===0&&await p.$eval('#f_waitlistConsent',e=>e.getAttribute('aria-invalid')==='true'));
 await p.check('#f_waitlistConsent');await p.click('#lead [type=submit]');await p.waitForTimeout(600);
 ok('WAITLIST: zapis ze zgodą, kind=WAITLIST',calls.length===1&&calls[0].kind==='WAITLIST'&&calls[0].waitlistConsent===true&&/liście oczekujących/.test(await p.innerText('#formRoot')),calls);
 await shot(p,'tryb-waitlist-1366',true);await p.context().close()}
{API={mode:'PUBLIC_LAUNCH',seats:{total:5,taken:5,held:0,free:0},terms:null,formOpen:true,waitlistOpen:false,contactOpen:true,salesOpen:true};
 const p=await open('/');await p.waitForTimeout(400);const r=await p.evaluate(()=>({offer:!document.getElementById('oferta').hidden,tiers:document.querySelectorAll('#tiers .tier').length,fp:document.getElementById('founding-partners').hidden,txt:document.getElementById('tiers').innerText}));
 ok('PUBLIC_LAUNCH: istniejący konfigurator wraca (4 wersje, kwoty bez zmian)',r.offer&&r.tiers===4&&/590/.test(r.txt)&&/790/.test(r.txt)&&/990/.test(r.txt)&&r.fp,r);
 const koszt=async(w,okres)=>{await p.click(`#bill [data-b=${okres}]`);await p.click(`#tiers [data-w="${w}"]`);return (await p.innerText('#costs')).replace(/[\u00a0\u202f\s]+/g,' ')};
 const z=[await koszt('Start','m'),await koszt('Start','y'),await koszt('Pro','m'),await koszt('Pro','y')];
 ok('Wzory oferty: rok z góry = 10 opłat, Pro zawiera AI (bez podwójnego doliczenia), wdrożenie raz',/ 590 zł netto \/ mies/.test(z[0])&&/5 ?900 zł netto za rok/.test(z[1])&&/ 990 zł netto \/ mies/.test(z[2])&&/9 ?900 zł netto za rok/.test(z[3])&&z.every(t=>/1 ?490 zł netto/.test(t)&&!/1 ?080|1 ?280|290 zł/.test(t.replace(/1 ?490/,''))),z);
 await shot(p,'tryb-public-1366',true);await p.context().close()}
{API={mode:'PUBLIC_LAUNCH',seats:{total:5,taken:5,held:0,free:0},terms:null,formOpen:true,waitlistOpen:false,contactOpen:true,salesOpen:false};
 const p=await open('/');await p.waitForTimeout(400);const r=await p.evaluate(()=>[...document.querySelectorAll('[data-cta=primary]')].map(a=>a.textContent).concat(document.getElementById('zg-h').textContent));
 ok('PUBLIC_LAUNCH bez otwartej sprzedaży: nigdzie „Zamów wdrożenie”',r.length>2&&!r.some(t=>/Zamów/.test(t)),r);await p.context().close()}
{API={mode:'PUBLIC_LAUNCH',seats:{total:5,taken:5,held:0,free:0},terms:null,formOpen:false,waitlistOpen:true,contactOpen:true,salesOpen:false};
 const p=await open('/');await p.waitForTimeout(300);ok('PUBLIC_LAUNCH bez zatwierdzonych cen: żadnych kwot na stronie',await p.evaluate(()=>!document.getElementById('oferta').hidden&&document.querySelectorAll('#tiers .tier').length===4&&document.getElementById('bill').hidden&&!/zł netto/.test(document.body.innerText)));
 await p.fill('#f_name','Jan');await p.fill('#f_company','Tor Testowy');await p.fill('#f_email','jan@przyklad.pl');await p.check('#f_noWebsite');await p.click('#lead [type=submit]');await p.selectOption('#f_industry','VR');await p.selectOption('#f_intake','Telefonicznie');await p.click('#lead [type=submit]');
 await p.fill('#f_problem','Brak wpłat z góry');await p.selectOption('#f_desiredDate','Później');calls=[];await p.click('#lead [type=submit]');await p.waitForTimeout(500);
 ok('PUBLIC_LAUNCH: zapytanie idzie jako CONTACT z danymi firmy (FOUNDING byłby odrzucony 409)',calls.length===1&&calls[0].kind==='CONTACT'&&calls[0].company==='Tor Testowy'&&calls[0].industry==='VR',calls);await p.context().close();
 const q=await open('/?podglad=WAITLIST');await q.fill('#f_name','Ala');await q.fill('#f_email','ala@przyklad.pl');await q.check('#f_waitlistConsent');calls=[];await q.click('#lead [type=submit]');await q.waitForTimeout(400);
 ok('Podgląd trybu: formularz nic nie wysyła i mówi o tym wprost',calls.length===0&&/nic nie zostało wysłane/.test(await q.innerText('#fstat')));await q.context().close()}
{API='down';const p=await open('/');const r=await p.evaluate(()=>({bar:document.getElementById('fpbar').hidden,fp:document.getElementById('founding-partners').hidden,offer:document.getElementById('oferta').hidden,prices:/zł netto/.test(document.body.innerText),form:document.getElementById('lead')?.innerText||'',demo:!document.getElementById('demo').hidden}));
 ok('Brak API: demo, wybór wersji i kontakt zostają, nabór i kwoty ukryte',r.bar&&r.fp&&!r.offer&&!r.prices&&/Wiadomość/.test(r.form)&&r.demo,r);
 ok('Brak API: panel właściciela to opisany panel pokazowy, bez obietnicy aplikacji',await p.evaluate(()=>!document.querySelector('[data-demo=owner]').hidden&&/\/ekran\?widok=panel$/.test(document.querySelector('[data-demo=owner]').href)&&document.querySelector('[data-demo=guest]').href==='https://gokart4you.vercel.app/'&&document.querySelector('[data-app]').closest('p').hidden&&/Panel jest pokazowy/.test(document.getElementById('demo').innerText)&&!/własną kopię danych/.test(document.getElementById('demo').innerText)));
 await shot(p,'tryb-brak-api-1366',true);await p.context().close()}

/* 4b. pięć pól i kalendarz po zajęciu wszystkich miejsc */
{API={mode:'WAITLIST',seats:{total:5,taken:5,held:0,free:0},terms:null,formOpen:false,waitlistOpen:true,contactOpen:true};
 const p=await open('/founding-partners');await p.waitForTimeout(2200);
 const st=()=>p.evaluate(()=>{const a=document.querySelector('.seatart');return {cells:a.querySelectorAll('.cell').length,cls:a.className.baseVal,dash:getComputedStyle(a.querySelector('.fr')).strokeDashoffset}});
 const one=await st();ok('Pięć miejsc zajętych: pięć pól układa się w kalendarz',one.cells===5&&/done/.test(one.cls)&&!/still/.test(one.cls)&&parseFloat(one.dash)===0,one);
 await p.reload({waitUntil:'networkidle'});const two=await st();ok('Ponowne wejście w tej samej wizycie: bez powtarzania ruchu',/still/.test(two.cls)&&/done/.test(two.cls),two);await p.context().close();
 const r=await open('/founding-partners',1366,768,{reduced:true});ok('Ograniczony ruch: od razu gotowy kalendarz',await r.evaluate(()=>/still/.test(document.querySelector('.seatart').className.baseVal)));await r.context().close();
 API={...API,seats:{total:5,taken:2,held:0,free:3}};const q=await open('/founding-partners');
 ok('Nabór zamknięty wcześniej (2 z 5): brak symbolu kompletu',await q.evaluate(()=>!document.querySelector('.seatart.full')&&document.querySelectorAll('.seatart .t').length===2));await q.context().close()}

/* 4c. ekran do klikania i wybór wersji */
for(const w of [1366,390]){API={mode:'FOUNDING_PARTNERS',seats:{total:5,taken:1,held:0,free:4},terms:null,formOpen:true,waitlistOpen:true,contactOpen:true};
 const p=await open('/',w,800);await p.evaluate(()=>document.querySelector('.show').scrollIntoView({behavior:'instant'}));await p.click('#t-klik');await p.waitForTimeout(900);const f=p.frame({url:/ekran/}),n=()=>f.$eval('#wCount',e=>+e.textContent),a=await n();
 await f.click('#dock [data-open=strona]');await f.click('#site [data-k="0"]');const s=await f.$eval('#site [data-s]:not([disabled])',e=>e.dataset.s);await f.click(`#site [data-s="${s}"]`);await f.click('#site [data-pay]');await f.click('#site [data-see]');
 ok(`${w}px ekran: rezerwacja ze strony od razu w panelu, ze szczegółami`,await n()===a+1&&/Twoja rezerwacja/.test(await f.innerText('#det'))&&/328/.test(await f.innerText('#det')));
 await f.click('#dock [data-open=strona]');await f.click('#site [data-again]');ok(`${w}px ekran: zajęta godzina znika ze strony`,await f.$eval(`#site [data-s="${s}"]`,e=>e.disabled));
 await f.click('#dock [data-open=panel]');await f.click('#det [data-do=del]');ok(`${w}px ekran: odwołanie zwalnia termin`,await n()===a&&await f.$eval(`#site [data-s="${s}"]`,e=>!e.disabled));
 await p.click('#tiers [data-w=Plus]');await p.click('#wdr [data-w=opiekun]');ok(`${w}px oferta: wybór wersji i wdrożenia z podsumowaniem`,/Plus · Mam opiekuna strony/.test(await p.innerText('#wybor')));
 await p.reload({waitUntil:'networkidle'});ok(`${w}px oferta: wybór zostaje po odświeżeniu`,/Plus · Mam opiekuna strony/.test(await p.innerText('#wybor')));await p.context().close()}

/* 4d. pokaz na cały ekran, spis funkcji, przycisk oferty, stopka, ograniczony ruch */
for(const [w,h] of [[1366,768],[390,844],[1920,1080]]){const p=await open('/',w,h);await p.evaluate(()=>{document.documentElement.style.scrollBehavior='auto';scrollTo(0,document.querySelector('#show').getBoundingClientRect().top+scrollY-64)});await p.waitForTimeout(1500);
 const f=p.frame({url:/ekran/});const r=await p.evaluate(()=>{const s=document.querySelector('#show').getBoundingClientRect(),i=document.querySelector('.scena iframe').getBoundingClientRect();return {w:s.width,d:Math.round(s.bottom-innerHeight),iw:Math.round(i.width-innerWidth),id:Math.round(i.bottom-innerHeight)}});
 ok(`${w}px pokaz: wypełnia cały ekran pod menu`,r.w===w&&Math.abs(r.d)<3&&Math.abs(r.iw)<2&&Math.abs(r.id)<3,r);
 ok(`${w}px pokaz: startuje sam po dojechaniu do sekcji`,await f.evaluate(()=>window.POKAZ.film.on&&document.body.classList.contains('film')));
 await f.waitForFunction(()=>/Rezerwacja przyjęta/.test(document.querySelector('#site').textContent),null,{timeout:20000});ok(`${w}px pokaz: kursor sam kończy rezerwację gościa`,true);
 if(w!==1920){await p.$eval('#kroki li:nth-child(2) button',e=>e.click());await f.waitForSelector('#push.on',{timeout:6000});ok(`${w}px pokaz: powiadomienie z dopiskiem „w przygotowaniu”`,/przygotowaniu/.test(await f.innerText('#tel p')));
 await p.$eval('#kroki li:nth-child(3) button',e=>e.click());await f.waitForFunction(()=>/Julia Nowak/.test(document.querySelector('#det').textContent)&&!document.querySelector('#det').hidden,null,{timeout:8000});ok(`${w}px pokaz: panel ze szczegółami nowej rezerwacji`,true);
 await p.click('#pauza');await p.waitForTimeout(200);const g=()=>p.$eval('#kroki .now',e=>e.style.getPropertyValue('--p')),a=await g();await p.waitForTimeout(600);ok(`${w}px pokaz: pauza zatrzymuje`,a===await g());
 await p.$eval('#kroki li:nth-child(4) button',e=>e.click());await f.waitForFunction(()=>/wpłaty za dziś/.test(document.querySelector('#pmain').textContent),null,{timeout:20000});ok(`${w}px pokaz: przechodzi całe menu panelu aż do finansów`,true)}
 await p.click('#zasl');await p.waitForTimeout(700);ok(`${w}px pokaz: kliknięcie w ekran oddaje sterowanie`,await f.evaluate(()=>!window.POKAZ.film.on)&&await p.$eval('#zasl',e=>e.hidden));
 const st=[];for(const n of [2,5,8]){await p.evaluate(n=>scrollTo(0,document.getElementById('f'+n).getBoundingClientRect().top+scrollY-200),n);await p.waitForTimeout(250);st.push(await p.evaluate(()=>[Math.round(document.querySelector('#spis').getBoundingClientRect().top),document.querySelector('#spis [aria-current]').getAttribute('href')]))}
 ok(`${w}px spis treści stoi w miejscu i zaznacza bieżącą funkcję`,st.every(x=>Math.abs(x[0]-st[0][0])<2&&x[0]>0&&x[0]<h)&&st.map(x=>x[1]).join()==='#f2,#f5,#f8',st);
 const mq=await p.evaluate(()=>document.querySelector('#mq').scrollWidth/2>=innerWidth);ok(`${w}px pasek funkcji: połowa taśmy szersza niż ekran, pętla bez przerwy`,mq);
 const ft=await p.evaluate(()=>{const a=document.querySelector('.foot .logo').getBoundingClientRect(),b=document.querySelector('.foot .prawa').getBoundingClientRect();return [a.right,b.left,a.bottom,b.top]});ok(`${w}px stopka: logo i linki nie nachodzą na siebie`,w<=820?ft[2]<=ft[3]:ft[0]<=ft[1],ft);
 ok(`${w}px brak poziomego przewijania po animacjach`,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.context().close()}
{const p=await open('/',1366,768,{reduced:true});ok('Ograniczony ruch: bez kurtyny, treść od razu widoczna',await p.evaluate(()=>getComputedStyle(document.getElementById('intro')).display==='none'&&[...document.querySelectorAll('.up,.w>span')].every(e=>getComputedStyle(e).opacity==='1'&&getComputedStyle(e).transform==='none')));await p.context().close()}
{const p=await open('/',1366,768);ok('Bez wyboru wersji nie ma przycisku zamówienia',await p.$('#kup')===null);await p.click('#tiers [data-w=Plus]');const r=await p.evaluate(()=>{const b=document.querySelector('#kup').getBoundingClientRect();return {t:document.querySelector('#kup').textContent,widac:b.top>=0&&b.bottom<=innerHeight,h:document.querySelector('#kup').getAttribute('href')}});ok('Po wyborze wersji „Umów rozmowę” jest od razu na ekranie',r.t==='Umów rozmowę'&&r.widac&&r.h==='#zglos',r);await p.context().close()}
{const p=await open('/ekran?widok=panel',1366,768);ok('Panel pokazowy otwiera się od razu, bez logowania',await p.evaluate(()=>document.querySelector('#w-panel').classList.contains('max')&&document.querySelectorAll('.bk').length>5&&!document.querySelector('input[type=password]')&&!document.querySelector('#wroc').hidden));await p.context().close()}

/* 5. stare linki */
RUCH=false;
API={mode:'FOUNDING_PARTNERS',seats:{total:5,taken:1,held:0,free:4},terms:null,formOpen:true,waitlistOpen:true,contactOpen:true};
for(const [from,to] of [['kontakt','zglos'],['realizacja','2real'],['wdrozenie','jak']]){
 const p=await open('/#'+from);await p.waitForTimeout(500);const r=await p.evaluate(t=>({h:location.hash,top:document.getElementById(t).getBoundingClientRect().top}),to);
 ok(`Stary link #${from} prowadzi do #${to}`,r.h==='#'+to&&Math.abs(r.top)<200,r);await p.context().close()}

/* 6. formularz zgłoszenia */
{const p=await open('/');LEAD='ok';calls=[];
 await p.click('#lead [type=submit]');ok('Krok 1: puste pola → błędy i fokus na imieniu',await p.evaluate(()=>document.activeElement.id==='f_name'));
 await p.fill('#f_name','Jan');await p.fill('#f_company','Tor Testowy');await p.fill('#f_email','jan@przyklad.pl');await p.click('#lead [type=submit]');
 ok('Krok 1: brak adresu strony i brak zaznaczenia → błąd przy adresie',await p.$eval('#f_website',e=>e.getAttribute('aria-invalid')==='true'));
 await p.check('#f_noWebsite');ok('„Nie mam jeszcze strony” wyłącza pole adresu',await p.$eval('#f_website',e=>e.disabled));
 await p.click('#lead [type=submit]');ok('Krok 2 po poprawnym kroku 1',/2\. Twój obiekt/.test(await p.innerText('.fsteps li.now')));
 await p.selectOption('#f_industry','Karting');await p.click('#back');
 ok('Wstecz: dane z kroku 1 zostają',await p.inputValue('#f_company')==='Tor Testowy');
 await p.reload({waitUntil:'networkidle'});await p.waitForTimeout(300);
 ok('Po odświeżeniu dane i krok zostają',await p.inputValue('#f_name')==='Jan');
 await p.click('#lead [type=submit]');await p.selectOption('#f_industry','Karting');await p.selectOption('#f_intake','Telefonicznie');await p.click('#lead [type=submit]');
 await p.fill('#f_problem','Telefony w czasie obsługi gości');await p.selectOption('#f_desiredDate','W lutym 2027');await p.check('#f_interviews');
 // 500: dane zostają
 LEAD='500';await p.click('#lead [type=submit]');await p.waitForTimeout(500);
 ok('Błąd serwera: brak sukcesu, dane zostają',/Nie udało się/.test(await p.innerText('#fstat'))&&await p.inputValue('#f_problem')!=='');
 LEAD='429';await p.click('#lead [type=submit]');await p.waitForTimeout(500);ok('429: komunikat o limicie',/Za dużo prób/.test(await p.innerText('#fstat')));
 LEAD='503';await p.click('#lead [type=submit]');await p.waitForTimeout(500);ok('503: formularz chwilowo wyłączony, dane zostają',/chwilowo wyłączony/.test(await p.innerText('#fstat')));
 LEAD='422';await p.click('#lead [type=submit]');await p.waitForTimeout(500);
 ok('422 dla pola z kroku 1: powrót do kroku 1 i błąd przy polu',await p.$eval('#f_company',e=>e.getAttribute('aria-invalid')==='true'),await p.innerText('#fstat'));
 await p.click('#lead [type=submit]');await p.click('#lead [type=submit]');
 LEAD='409';await p.click('#lead [type=submit]');await p.waitForTimeout(500);
 ok('409 (zmiana trybu w trakcie): komunikat i propozycja listy, dane zostają',/Nabór właśnie się zmienił/.test(await p.innerText('#fstat'))&&await p.inputValue('#f_problem')!=='');
 LEAD='ok';calls=[];await p.evaluate(()=>{document.querySelector('#lead').requestSubmit();document.querySelector('#lead').requestSubmit()});await p.waitForTimeout(700);
 ok('Sukces dopiero po zapisie, podwójne wysłanie = jedno żądanie',calls.length===1&&/Zgłoszenie zapisane/.test(await p.innerText('#formRoot')),calls.length);
 const b=calls[0]||{};ok('Treść zgłoszenia zgodna z /api/leads',b.kind==='FOUNDING'&&b.company==='Tor Testowy'&&b.noWebsite===true&&b.industry==='Karting'&&b.intake==='Telefonicznie'&&b.desiredDate==='W lutym 2027'&&b.interviews===true&&b.idempotencyKey?.length>=8,b);
 ok('Sukces: kolejny krok bez obietnicy czasu odpowiedzi',!/godzin|24 h|dni robocz/.test(await p.innerText('#formRoot')));
 const dl=await p.evaluate(()=>JSON.stringify(window.dataLayer||[]));ok('Warstwa danych bez danych osobowych',!/Jan|przyklad|Tor Testowy/.test(dl),dl.slice(0,200));
 ok('Po sukcesie szkic formularza usunięty',await p.evaluate(()=>!sessionStorage.getItem('rezervly.zgloszenie.v1')));
 await p.context().close()}
{const p=await open('/');await p.click('#lead [data-k=CONTACT]');await p.fill('#f_name','Ola');await p.fill('#f_email','ola@przyklad.pl');await p.fill('#f_problem','Pytanie o system');calls=[];
 await p.click('#lead [type=submit]');await p.waitForTimeout(500);ok('Kontakt ogólny niezależnie od naboru (kind=CONTACT, treść w note)',calls[0]?.kind==='CONTACT'&&calls[0]?.note==='Pytanie o system',calls[0]);await p.context().close()}

/* 6b. kontakt ogólny nie przejmuje programu: osobny klucz i powrót głównego przycisku do zgłoszenia */
{API={mode:'FOUNDING_PARTNERS',seats:{total:5,taken:1,held:0,free:4},terms:null,formOpen:true,waitlistOpen:true,contactOpen:true};
 const p=await open('/?utm_source=instagram&utm_medium=bio');await p.click('#lead [data-k=CONTACT]');await p.fill('#f_name','Ola');await p.fill('#f_email','ola@przyklad.pl');await p.fill('#f_problem','Pytanie');
 LEAD='500';calls=[];await p.click('#lead [type=submit]');await p.waitForTimeout(500);LEAD='ok';
 await p.click('#hero [data-cta=primary]');await p.waitForTimeout(700);ok('Główny przycisk po kontakcie wraca do zgłoszenia firmy',await p.$$eval('.fsteps li',l=>l.length)===3);
 await p.fill('#f_company','Tor Testowy');await p.check('#f_noWebsite');await p.click('#lead [type=submit]');await p.selectOption('#f_industry','VR');await p.selectOption('#f_intake','Telefonicznie');await p.click('#lead [type=submit]');
 await p.fill('#f_problem','Brak wpłat z góry');await p.selectOption('#f_desiredDate','W lutym 2027');await p.click('#lead [type=submit]');await p.waitForTimeout(500);
 ok('Kontakt i zgłoszenie mają różne klucze ponowienia',calls.length===2&&calls[0].kind==='CONTACT'&&calls[1].kind==='FOUNDING'&&calls[0].idempotencyKey!==calls[1].idempotencyKey,calls);
 ok('Źródło kampanii (UTM z Instagrama) trafia do zgłoszenia',calls[1]?.utm?.source==='instagram'&&calls[1]?.utm?.medium==='bio',calls[1]?.utm);await p.context().close()}

/* 7. podstrona */
RUCH=true;
{const p=await open('/founding-partners');const r=await p.evaluate(()=>({h1:document.querySelector('h1').textContent,cur:document.querySelector('#menu a[aria-current=page]')?.textContent,form:!!document.getElementById('lead'),seats:document.getElementById('seats').innerText,sw:document.documentElement.scrollWidth<=innerWidth}));
 ok('/founding-partners: tytuł, licznik, ten sam formularz, menu zaznaczone',/Pięć firm/.test(r.h1)&&r.cur==='Founding Partners'&&r.form&&/Wolne/.test(r.seats)&&r.sw,r);
 await shot(p,'founding-partners-1366',true);await p.context().close();
 const m=await open('/founding-partners',390,844);await shot(m,'founding-partners-390',true);ok('/founding-partners 390 px: brak poziomego przewijania',await m.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await m.context().close()}

/* 8. klawiatura i ograniczony ruch */
{const p=await open('/');await p.keyboard.press('Tab');const f=await p.evaluate(()=>[document.activeElement.className,document.activeElement.textContent]);
 ok('Klawiatura: pierwszy Tab to „Przejdź do treści”',/skip/.test(f[0]),f);
 for(let i=0;i<3;i++)await p.keyboard.press('Tab');const o=await p.evaluate(()=>getComputedStyle(document.activeElement).outlineStyle);ok('Klawiatura: widoczny fokus',o!=='none',o);
 await p.context().close()}
{const p=await open('/',1366,768,{reduced:true});ok('Ograniczony ruch: płynne przewijanie wyłączone',await p.evaluate(()=>getComputedStyle(document.documentElement).scrollBehavior)==='auto');await p.context().close()}

/* 9. całe strony do przeglądu */
for(const [w,h] of [[1440,900],[390,844]]){const p=await open('/',w,h);await shot(p,`cala-${w}`,true);await p.context().close()}

ok('Brak błędów JavaScript',errs.length===0,errs);
fs.writeFileSync(path.join(OUT,'wyniki.json'),JSON.stringify(res,null,1));
const bad=res.filter(r=>r[0]!=='OK').length;console.log(`\n${res.length-bad} z ${res.length} OK`);
await browser.close();files.close();api.close();process.exit(bad?1:0);
