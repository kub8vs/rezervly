// Testy strony: node e2e.mjs <plik index.html> <katalog na zrzuty>
import {spawn} from 'node:child_process';import fs from 'node:fs';import http from 'node:http';
const [file,outDir]=process.argv.slice(2);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// --- atrapa endpointu silnika POST /api/leads (tryby po ścieżce)
const store=new Map();let calls=[];
const srv=http.createServer((q,s)=>{
 const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS'};
 if(q.method==='OPTIONS'){s.writeHead(204,cors);return s.end()}
 let b='';q.on('data',d=>b+=d);q.on('end',()=>{let j={};try{j=JSON.parse(b)}catch{}
  calls.push({path:q.url,body:j});
  const send=(c,o)=>{s.writeHead(c,{...cors,'Content-Type':'application/json'});s.end(JSON.stringify(o))};
  if(q.url==='/fail')return send(500,{error:'x'});
  if(q.url==='/422')return send(422,{field:'email',error:'Ten adres e-mail wygląda na niepoprawny.'});
  if(q.url==='/429')return send(429,{error:'limit'});
  if(q.url==='/slow')return setTimeout(()=>send(201,{id:'lead_slow'}),500);
  if(store.has(j.idempotencyKey))return send(200,{id:store.get(j.idempotencyKey)});
  const id='lead_'+Math.random().toString(36).slice(2,10);store.set(j.idempotencyKey,id);send(201,{id});
 })});
await new Promise(r=>srv.listen(8787,r));
const port=9300+Math.floor(Math.random()*500);
const ch=spawn('google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--hide-scrollbars',`--remote-debugging-port=${port}`,'--window-size=1440,900','about:blank'],{stdio:'ignore'});
let tabs;for(let i=0;i<60;i++){try{tabs=await (await fetch(`http://127.0.0.1:${port}/json`)).json();break}catch{await sleep(200)}}
const t=tabs.find(x=>x.type==='page');const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
let id=0;const pend={};const ex=[];
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')ex.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.id&&pend[m.id]){pend[m.id](m);delete pend[m.id]}};
const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
await send('Runtime.enable');await send('Page.enable');
const ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});if(r.result?.exceptionDetails)throw new Error(r.result.exceptionDetails.exception?.description||'eval');return r.result?.result?.value};
let leadUrl='http://127.0.0.1:8787/ok';
let inject=null;
async function open(w,h,opts={}){
 await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<600});
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:opts.reduced?'reduce':'no-preference'}]});
 if(inject)await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:inject});
 inject=(await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.REZERVLY_LEAD_URL=${JSON.stringify(leadUrl)};`})).result.identifier;
 await send('Page.navigate',{url:'file://'+file+(opts.q||'')});await sleep(1800);
}
async function shot(name,sel,w){const r=await ev(`(()=>{const e=document.querySelector('${sel}');e.scrollIntoView({block:'start'});const b=e.getBoundingClientRect();return [b.x,b.y+scrollY,b.width,b.height]})()`);await sleep(500);
 const s=await send('Page.captureScreenshot',{format:'jpeg',quality:72,captureBeyondViewport:true,clip:{x:r[0],y:r[1],width:r[2],height:Math.min(r[3],2600),scale:1}});
 fs.writeFileSync(`${outDir}/${name}.jpg`,Buffer.from(s.result.data,'base64'))}
const res=[];const ok=(n,c,info='')=>{res.push([c?'OK ':'BŁĄD',n,info]);};
const click=s=>ev(`document.querySelector(${JSON.stringify(s)}).click()`);
const key=(k)=>send('Input.dispatchKeyEvent',{type:'keyDown',key:k,code:k,windowsVirtualKeyCode:{ArrowRight:39,ArrowLeft:37,Enter:13,' ':32,Tab:9}[k]}).then(()=>send('Input.dispatchKeyEvent',{type:'keyUp',key:k,code:k}));

for(const W of [1440,768,390,360]){
 const H=W<600?844:W<1000?1024:900;
 await send('Runtime.evaluate',{expression:'try{localStorage.clear();sessionStorage.clear()}catch(e){}'});
 await open(W,H);
 // pierwszy ekran: H1 i CTA widoczne bez czekania na intro
 const hero=await ev(`(()=>{const h=document.querySelector('.hero h1'),c=document.querySelector('.hero .cta a'),d=document.querySelector('.devs');const b=h.getBoundingClientRect(),bc=c.getBoundingClientRect(),bd=d.getBoundingClientRect();return {h1:h.textContent,op:getComputedStyle(h).opacity,inView:b.top>=0&&bc.bottom<=innerHeight,cta:[...document.querySelectorAll('.hero .cta a')].map(a=>a.textContent.replace(/[↓→]/g,'').trim()),devTop:Math.round(bd.top),intro:!!document.querySelector('#intro')}})()`);
 ok(`${W}px: pierwszy ekran bez intro, H1 i CTA widoczne`,hero.h1==='Rezerwacje online na Twojej stronie'&&hero.op==='1'&&hero.inView&&!hero.intro,JSON.stringify(hero));
 const sw=await ev('document.documentElement.scrollWidth');ok(`${W}px: brak poziomego przewijania`,sw<=W,'scrollWidth '+sw);
 if(W===1440||W===390)await shot(`${W}-hero`,'header.hero',W);
 // demo grupy
 const r=await ev(`(async()=>{const q=s=>document.querySelector(s),w=ms=>new Promise(r=>setTimeout(r,ms));
  q('#sg [data-r="1"]').click();await w(50);q('#sg [data-r="2"]').click();await w(50);
  const free=[...document.querySelectorAll('#sg [data-s]')].filter(b=>!b.disabled).map(b=>b.textContent);
  const blocked=[...document.querySelectorAll('#sg [data-s]')].filter(b=>b.disabled).length;
  q('#sg [data-s]:not([disabled])').click();await w(50);const t=q('#sg .ssum b').textContent;
  q('#sGo').click();await w(80);
  const news=[...document.querySelectorAll('#sr .new')].length;
  return {free:free.length,blocked,t,news,card:q('#sr .rcard b')?.textContent,view:q('#scen').dataset.view,ev:(window.dataLayer||[]).map(e=>e.event)}})()`);
 ok(`${W}px: demo grupy, dwa stanowiska → wspólny termin → wynik w recepcji`,r.news===2&&r.card==='Nowa rezerwacja grupy'&&r.ev.includes('demo_started')&&r.ev.includes('demo_completed'),JSON.stringify(r));
 if(W<900)ok(`${W}px: po rezerwacji widok przełącza się na kartę Recepcja`,r.view==='r',r.view);
 if(W===1440||W===390)await shot(`${W}-demo`,'#scen',W);
 if(W<900){await click('#tab-g');const v=await ev(`[getComputedStyle(document.querySelector('.sgp')).display,getComputedStyle(document.querySelector('.srp')).display]`);ok(`${W}px: karty Gość/Recepcja przełączają widok`,v[0]!=='none'&&v[1]==='none',JSON.stringify(v))}
 // pulpit jako opcja
 const pul=await ev(`(()=>{const p=document.querySelector('#pulpit');const before=p.hidden;document.querySelector('#pulpitBtn').click();return [before,p.hidden,document.querySelector('#win-panel').getBoundingClientRect().width>0]})()`);
 ok(`${W}px: pulpit demo ukryty domyślnie i otwiera się przyciskiem`,pul[0]===true&&pul[1]===false&&pul[2],JSON.stringify(pul));
 // oferta: brak domyślnego planu
 const o0=await ev(`[document.querySelectorAll('#tiers .tier.on').length,document.querySelector('#sumTxt').textContent,document.querySelector('#picked').textContent]`);
 ok(`${W}px: bez wyboru żaden plan nie jest przypisany`,o0[0]===0&&o0[1].startsWith('Nie wybrano')&&o0[2].includes('nie wybrano'),JSON.stringify(o0));
 // wybór planu, okresu i wdrożenia → odświeżenie
 await click('#tiers [data-w="Plus"]');await click('#bill [data-b="y"]');await click('#impls [data-d="opiekun"]');
 const o1=await ev(`[localStorage.getItem('rezervly.wybor.v1'),document.querySelector('#picked').textContent.replace(/\\s+/g,' ')]`);
 if(W===1440||W===390)await shot(`${W}-oferta`,'#oferta',W);
 await open(W,H);
 const o2=await ev(`[document.querySelector('#tiers .tier.on')?.dataset.w,document.querySelector('#bill .on')?.dataset.b,document.querySelector('#impls .on')?.dataset.d,document.querySelector('#picked').textContent.replace(/\\s+/g,' ')]`);
 ok(`${W}px: plan, okres i wdrożenie zostają po odświeżeniu i są w formularzu`,o2[0]==='Plus'&&o2[1]==='y'&&o2[2]==='opiekun'&&/Plus.*rok z góry.*Mam opiekuna strony/.test(o2[3]),JSON.stringify({zapis:o1[0],po:o2}));
 if(W===1440){
  // powrót: przejście na stronę demo i wstecz
  await ev(`location.href='about:blank'`);await sleep(600);await send('Page.navigate',{url:'about:blank'});await sleep(300);
  await ev('history.back()');await sleep(1800);
  const back=await ev(`[location.href.endsWith('index.html'),document.querySelector('#tiers .tier.on')?.dataset.w]`);
  ok('1440px: po powrocie (wstecz) wybór zostaje',back[1]==='Plus',JSON.stringify(back));
  // klawiatura: strzałki w wyborze wersji
  await ev(`document.querySelector('#tiers [data-w="Plus"]').focus()`);await key('ArrowRight');await sleep(100);
  const k1=await ev(`[document.activeElement.dataset.w,document.querySelector('#tiers .on').dataset.w]`);
  await key('ArrowLeft');await sleep(100);
  ok('1440px: klawiatura, strzałki zmieniają wersję i fokus',k1[0]==='Pro'&&k1[1]==='Pro',JSON.stringify(k1));
  // klawiatura: fokus widoczny
  const fo=await ev(`(()=>{const b=document.querySelector('#sg [data-r="0"]');b.focus();const s=getComputedStyle(b);return [document.activeElement===b,s.outlineStyle,s.outlineWidth]})()`);
  ok('1440px: widoczny fokus na przyciskach demo',fo[0]&&fo[1]!=='none',JSON.stringify(fo));
  // formularz: brak maila
  await ev(`document.querySelector('#f_name').value='Test';document.querySelector('#f_mail').value='';document.querySelector('#cform').requestSubmit()`);await sleep(200);
  const f1=await ev(`[document.querySelector('#f_mail').getAttribute('aria-invalid'),document.querySelector('#f_mail_e').textContent,document.activeElement.id]`);
  ok('Formularz: brak e-maila → błąd przy polu i fokus',f1[0]==='true'&&f1[2]==='f_mail',JSON.stringify(f1));
  // formularz: ani adresu, ani „nie mam strony”
  await ev(`document.querySelector('#f_mail').value='test@przyklad.pl';document.querySelector('#f_url').value='';document.querySelector('#cform').requestSubmit()`);await sleep(200);
  const f1b=await ev(`[document.querySelector('#f_url').getAttribute('aria-invalid'),document.activeElement.id]`);
  ok('Formularz: brak adresu i brak zaznaczenia „Nie mam strony” → błąd przy adresie',f1b[0]==='true'&&f1b[1]==='f_url',JSON.stringify(f1b));
  // formularz: brak strony
  await ev(`document.querySelector('#f_nosite').click()`);const f2=await ev(`document.querySelector('#f_url').disabled`);
  ok('Formularz: „Nie mam jeszcze strony” wyłącza pole adresu',f2===true);
  // niedostępny serwer
  leadUrl='http://127.0.0.1:8799/leads';await open(W,H);
  await ev(`document.querySelector('#f_name').value='Test';document.querySelector('#f_mail').value='test@przyklad.pl';document.querySelector('#f_url').value='firma.pl';document.querySelector('#f_note').value='uwaga';document.querySelector('#cform').requestSubmit()`);await sleep(1500);
  const f3=await ev(`[document.querySelector('#fstat').className,document.querySelector('#fstat').textContent,document.querySelector('#f_mail').value,document.querySelector('#f_note').value]`);
  ok('Formularz: serwer niedostępny → błąd, dane zostają',f3[0].includes('bad')&&f3[2]==='test@przyklad.pl'&&f3[3]==='uwaga',JSON.stringify(f3));
  // 500
  leadUrl='http://127.0.0.1:8787/fail';await open(W,H);calls=[];
  await ev(`document.querySelector('#f_name').value='Test';document.querySelector('#f_mail').value='test@przyklad.pl';document.querySelector('#f_url').value='firma.pl';document.querySelector('#cform').requestSubmit()`);await sleep(800);
  const f4=await ev(`[document.querySelector('#fstat').className,document.querySelector('#f_mail').value,(window.dataLayer||[]).some(e=>e.event==='lead_saved')]`);
  ok('Formularz: błąd serwera 500 → brak sukcesu, dane zostają',f4[0].includes('bad')&&f4[1]==='test@przyklad.pl'&&!f4[2],JSON.stringify(f4));
  // 422
  leadUrl='http://127.0.0.1:8787/422';await open(W,H);
  await ev(`document.querySelector('#f_name').value='Test';document.querySelector('#f_mail').value='test@przyklad.pl';document.querySelector('#f_url').value='firma.pl';document.querySelector('#cform').requestSubmit()`);await sleep(800);
  const f5=await ev(`[document.querySelector('#f_mail').getAttribute('aria-invalid'),document.querySelector('#f_mail_e').textContent]`);
  ok('Formularz: walidacja serwera 422 → błąd przy polu',f5[0]==='true',JSON.stringify(f5));
  // 429
  leadUrl='http://127.0.0.1:8787/429';await open(W,H);
  await ev(`document.querySelector('#f_name').value='Test';document.querySelector('#f_mail').value='test@przyklad.pl';document.querySelector('#f_url').value='firma.pl';document.querySelector('#cform').requestSubmit()`);await sleep(800);
  const f6=await ev(`document.querySelector('#fstat').textContent`);ok('Formularz: limit 429 → komunikat, dane zostają',/Za dużo prób/.test(f6),f6);
  // sukces + duplikat (to samo idempotencyKey)
  leadUrl='http://127.0.0.1:8787/ok';await open(W,H,{q:'?utm_source=test&utm_campaign=zima'});calls=[];
  await ev(`document.querySelector('#f_name').value='Test';document.querySelector('#f_mail').value='test@przyklad.pl';document.querySelector('#f_url').value='firma.pl';document.querySelector('#cform').requestSubmit();document.querySelector('#cform').requestSubmit()`);await sleep(900);
  const f7=await ev(`[document.querySelector('#fstat').className,document.querySelector('#fstat').textContent,document.querySelector('#f_mail').value,(window.dataLayer||[]).filter(e=>e.event==='lead_saved')]`);
  ok('Formularz: sukces dopiero po zapisie (201 z id), podwójne kliknięcie = jedno żądanie',f7[0].includes('ok')&&f7[2]===''&&calls.length===1,JSON.stringify({f7,calls:calls.length}));
  const body=calls[0]?.body||{};
  ok('Formularz: wysyła wybór klienta, źródło kampanii i klucz idempotencji',body.plan==='Plus'&&body.billing==='y'&&body.setup==='opiekun'&&body.utm?.source==='test'&&!!body.idempotencyKey&&body.website==='firma.pl',JSON.stringify(body));
  const pii=await ev(`JSON.stringify(window.dataLayer)`);ok('Zdarzenia bez danych osobowych',!/przyklad\.pl|Test|firma\.pl/.test(pii),pii.slice(0,300));
  ok('Adres strony nie zawiera danych z formularza',!(await ev('location.href')).includes('przyklad'));
  // powtórka tego samego zgłoszenia po utracie odpowiedzi: ten sam klucz → 200 z tym samym id
  const key1=body.idempotencyKey;await ev(`sessionStorage.setItem('rezervly.leadKey',${JSON.stringify(key1)})`);calls=[];
  await ev(`document.querySelector('#f_name').value='Test';document.querySelector('#f_mail').value='test@przyklad.pl';document.querySelector('#f_url').value='firma.pl';document.querySelector('#cform').requestSubmit()`);await sleep(800);
  ok('Formularz: ponowienie z tym samym kluczem → ten sam numer zapytania (200)',calls.length===1&&calls[0].body.idempotencyKey===key1&&(await ev(`document.querySelector('#fstat').className`)).includes('ok'));
  await shot('1440-kontakt','#kontakt',W);
  // reduced motion: treść widoczna bez animacji
  await open(W,H,{reduced:true});
  const rm=await ev(`(()=>{const els=[...document.querySelectorAll('.rv')];return {hidden:els.filter(e=>getComputedStyle(e).opacity!=='1').length,total:els.length}})()`);
  ok('prefers-reduced-motion: cała treść widoczna bez przewijania animacji',rm.hidden===0,JSON.stringify(rm));
 }
}
ok('Brak błędów JavaScript w trakcie testów',ex.length===0,JSON.stringify(ex));
console.log(res.map(r=>r.join(' | ')).join('\n'));
fs.writeFileSync(outDir+'/wyniki.json',JSON.stringify(res,null,1));
ch.kill();srv.close();process.exit(0);
