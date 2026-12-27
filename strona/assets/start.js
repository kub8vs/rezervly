/* Rezervly · ruch i ekrany na stronie głównej: karuzela, pokaz rezerwacji, spis funkcji, odsłanianie nagłówków.
   Wszystkie ekrany pokazują dane wymyślonej firmy gokart4you. Nic nie jest wysyłane. */
(()=>{
'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const RUCH=!matchMedia('(prefers-reduced-motion:reduce)').matches;

/* ---------- małe ekrany systemu ---------- */
const row=(a,b,c='')=>`<div class="r ${c}"><span>${a}</span><b>${b}</b></div>`;
const hd=(a,b='')=>`<div class="hd0">${a}<span>${b}</span></div>`;
const kal=(cols,rows,b,f)=>`<div class="mini"><div class="mg" style="display:grid;grid-template-columns:52px repeat(${cols.length},1fr)"><div class="hd"></div>${cols.map(x=>`<div class="hd">${x}</div>`).join('')}${rows.map(r=>`<div class="t">${r}</div>`+cols.map(()=>'<div class="c"></div>').join('')).join('')}${b.map(([c,r,n,k,t],i)=>`<div class="b ${k}" style="--k:${i};left:calc(52px + (100% - 52px) * ${c}/${cols.length} + 3px);width:calc((100% - 52px)/${cols.length} - 6px);top:${37+r*34}px;height:${n*34-6}px">${t}</div>`).join('')}</div>${f?`<div class="mf"><span>${f[0]}</span><b>${f[1]}</b></div>`:''}</div>`;
const slupki=(a,k)=>`<div class="bars">${a.map((h,i)=>`<i class="${i===k?'k':''}" style="--h:${h}%;--i:${i}"></i>`).join('')}</div>`;
const U={
 termin:()=>`<div class="ui">${hd('Zarezerwuj jazdę','gokart4you.pl')}<div>Gokarty</div><div class="chips"><i class="on">Sport 3</i><i>Sport 5</i><i class="on">Pro 11</i><i class="x">Pro 14</i></div><div>Godzina, dziś</div><div class="chips"><i>17:30</i><i class="x">18:00</i><i class="x">18:15</i><i class="on">18:45</i><i>19:30</i><i>20:00</i></div><div class="bt">Dalej, 238 zł</div></div>`,
 platnosc:()=>`<div class="ui">${hd('Płatność','termin czeka 14:32')}${row('Sport 3, 20 minut','99 zł')}${row('Pro 11, 20 minut','139 zł')}${row('Razem','238 zł','s')}<div class="chips"><i class="on">BLIK</i><i>Karta</i><i>Na miejscu</i></div><div class="bt">Zapłać 238 zł</div></div>`,
 kalendarz:()=>`<div class="ui">${hd('Kalendarz','dziś')}${kal(['Sport 3','Pro 11','Tandem'],['18:00','18:30','19:00','19:30'],[[0,0,1,'n','Natalia Z.'],[2,0,2,'s','Serwis'],[0,1,1,'g','Marta Z.'],[1,1,1,'g','Marta Z.'],[1,3,1,'n','Ola P.']],['Wolne o 19:00','2 gokarty'])}</div>`,
 grupa:()=>`<div class="ui">${hd('Marta Zielińska','grupa')}${kal(['Sport 3','Sport 5','Pro 11'],['18:15','18:45','19:15'],[[1,0,1,'n','Iga N.'],[0,1,1,'g','Marta Z.'],[2,1,1,'g','Marta Z.']],['2 gokarty, 18:45','1 płatność'])}</div>`,
 bon:()=>`<div class="ui">${hd('Bon B-120','ważny')}<div class="big1">200 zł</div>${row('Wykorzystano','−99 zł')}${row('Zostało na bonie','101 zł','s')}<div class="bg0">Kod wpisuje gość na stronie albo recepcja w panelu.</div></div>`,
 klient:()=>`<div class="ui">${hd('Karta klienta','4 wizyty')}<div class="big1" style="font-size:26px">Marta Zielińska</div>${row('Ostatnia wizyta','26 grudnia')}${row('Wydane łącznie','812 zł')}<div class="bg0">Notatka: urodziny, dwa kaski S</div><div class="chips"><i>Dodaj rezerwację</i></div></div>`,
 raport:()=>`<div class="ui">${hd('Finanse','grudzień')}<div class="big1" data-licz="18420">18 420 zł</div>${slupki([38,52,44,61,57,88,100],6)}${row('Online','12 960 zł')}${row('Na miejscu','5 460 zł')}</div>`,
 zmiana:()=>`<div class="ui">${hd('Zmiana terminu','z linku w potwierdzeniu')}<div class="bg0"><s>Sobota, 16:00</s><br><b>Sobota, 17:00</b></div>${kal(['Sport 3','Sport 5','Sport 8'],['16:00','16:30','17:00'],[[2,0,1,'n','Ewa L.'],[0,2,1,'g','Firma Delta'],[1,2,1,'g','Firma Delta']],['Historia','zmiana przez gościa'])}</div>`,
 serwis:()=>`<div class="ui">${hd('Tandem 27','nieczynny 12:00–13:30')}${kal(['Pro 11','Pro 14','Tandem 27'],['12:00','12:30','13:00'],[[2,0,3,'s','Serwis'],[0,1,1,'n','Ola K.'],[1,2,1,'n','Tomek R.']],['Na stronie','niewidoczny dla gości'])}</div>`,
 doplata:()=>`<div class="ui">${hd('Kasia P.','Junior 2')}${row('Jazda 20 minut','99 zł')}${row('Bon B-120','−79 zł')}${row('Do zapłaty na miejscu','20 zł','s')}<div class="chips"><i>Gotówka</i><i class="on">Karta</i><i>BLIK</i><i>Przelew</i></div><div class="bt">Przyjmij zapłatę</div></div>`,
 zespol:()=>`<div class="ui">${hd('Zespół','co widzi recepcja')}${[['Kalendarz i rezerwacje',1],['Przyjmowanie wpłat',1],['Finanse i raporty',0],['Ustawienia i cennik',0]].map(([t,y])=>`<div class="r" style="align-items:center"><span style="color:var(--ink)">${t}</span><span class="sw ${y?'y':''}"></span></div>`).join('')}<div class="chips"><i class="on">Recepcja</i><i>Pracownik</i><i>Księgowość</i><i>Szef</i></div></div>`,
 miesiac:()=>`<div class="ui">${hd('Rozliczenie R/2026/012','grudzień')}${row('Rezerwacje','14 210 zł')}${row('Sprzedaż na miejscu','2 730 zł')}${row('Bony','1 480 zł')}${row('Razem','18 420 zł','s')}<div class="chips"><i class="on">Zamknięte</i><i>Drukuj</i><i>Excel</i></div></div>`
};

/* ---------- karuzela na wejściu ---------- */
const cov=$('#cov');
if(cov){
 const K=[['Termin','na stronie firmy','termin'],['Płatność','online lub na miejscu','platnosc'],['Kalendarz','cała recepcja','kalendarz'],['Grupa','jedna rezerwacja','grupa'],['Bony','i kody rabatowe','bon'],['Klienci','historia wizyt','klient'],['Finanse','wpływy i raport','raport']];
 cov.innerHTML=K.map((k,i)=>`<div class="cd anim" data-i="${i}">${U[k[2]]()}</div>`).join('');
 const T=$('#tabs7');T.innerHTML=K.map((k,i)=>`<button type="button" data-i="${i}">${k[0]}<small>${k[1]}</small></button>`).join('');
 const cards=$$('.cd',cov),tabs=$$('button',T),n=K.length;let cur=0,timer=0,stoi=!RUCH,widac=true;
 const pokaz=i=>{cur=(i+n)%n;cards.forEach((c,j)=>{let o=(j-cur+n)%n;if(o>n/2)o-=n;const a=Math.abs(o);c.style.setProperty('--o',o);c.style.setProperty('--ab',a);c.classList.toggle('far',a>2);c.classList.toggle('c',!a);c.classList.toggle('in',a<3)});
  tabs.forEach((t,j)=>t.setAttribute('aria-current',j===cur));
  if(T.scrollWidth>T.clientWidth)T.scrollTo({left:tabs[cur].offsetLeft-T.offsetLeft-20,behavior:RUCH?'smooth':'auto'})};
 const plan=()=>{clearTimeout(timer);const run=!stoi&&widac&&!document.hidden;T.classList.toggle('run',run);if(run)timer=setTimeout(()=>{pokaz(cur+1);plan()},5200)};
 const idz=i=>{T.classList.remove('run');pokaz(i);void T.offsetWidth;plan()};
 cards.forEach((c,i)=>c.onclick=()=>{if(i!==cur)idz(i)});tabs.forEach((t,i)=>t.onclick=()=>idz(i));
 let x0=null;cov.addEventListener('pointerdown',e=>x0=e.clientX);cov.addEventListener('pointerup',e=>{if(x0===null)return;const d=e.clientX-x0;x0=null;if(Math.abs(d)>45)idz(cur+(d<0?1:-1))});cov.style.touchAction='pan-y';
 const st=$('#stop'),v=$('#tor');
 const gra=()=>{if(stoi||!widac)v.pause();else v.play().catch(()=>{})};
 st.onclick=()=>{stoi=!stoi;st.textContent=stoi?'Wznów pokaz':'Zatrzymaj pokaz';plan();gra()};if(!RUCH)st.hidden=true;
 new IntersectionObserver(e=>{widac=e[0].isIntersecting;plan();gra()}).observe($('#hero'));document.addEventListener('visibilitychange',plan);
 pokaz(0);
 const h=$('#hero');if(RUCH&&matchMedia('(hover:hover)').matches)h.addEventListener('pointermove',e=>{const r=h.getBoundingClientRect();h.style.setProperty('--mx',e.clientX-r.left+'px');h.style.setProperty('--my',e.clientY-r.top+'px')});
}

/* ---------- liczby ---------- */
const licz=(el,od,d,fmt)=>{const t0=performance.now(),k=t=>{const p=Math.min(1,(t-t0)/1300),e=1-Math.pow(1-p,3);el.textContent=fmt(Math.round(od+(d-od)*e));if(p<1)requestAnimationFrame(k)};requestAnimationFrame(k)};
const raz=(els,fn,o={threshold:.25})=>{if(!els.length)return;const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){io.unobserve(e.target);fn(e.target)}}),o);els.forEach(e=>io.observe(e))};
if(RUCH)raz($$('#nums b'),b=>licz(b,+b.dataset.od,+b.dataset.do,v=>v+b.dataset.po));

/* ---------- ciemne karty ---------- */
const bento=$('#bento');
if(bento)bento.innerHTML=[['l','Rezerwacja na Twojej stronie','Gość widzi tylko wolne stanowiska i godziny. Zajęty termin znika od razu.','termin'],['m','Kalendarz recepcji','Stanowiska obok siebie, godziny w dół. Szczegóły otwierają się po prawej.','kalendarz'],
 ['','Wpłaty i dopłaty','Online na Twoje konto u operatora albo na miejscu.','platnosc'],['','Klienci','Historia wizyt i notatki dla recepcji.','klient'],['','Finanse','Wpływy, metody płatności i obłożenie stanowisk.','raport']]
 .map(([c,h,p,u],i)=>`<article class="bc glow up ${c}" style="--i:${i%3}"><h3>${h}</h3><p>${p}</p><div class="fr anim" aria-hidden="true">${U[u]()}</div></article>`).join('');
{const m=$('#mq');if(m){const t=['Rezerwacje online','Kalendarz stanowisk','Wpłaty','Rezerwacje grupowe','Bony','Kody rabatowe','Klienci','Serwis stanowisk','Sprzedaż na miejscu','Rozliczenia','Role w zespole','Raport Excel'].map(x=>`<span>${x}</span>`).join('');m.innerHTML=RUCH?t+t:t}}

/* ---------- funkcje ze spisem treści ---------- */
const etapy=$('#etapy');
if(etapy){
 const E=[
 ['Rezerwacja na stronie','Gość rezerwuje bez telefonu','Wybiera stanowisko, dzień i godzinę na Twojej stronie. Nie zakłada konta i nie widzi ofert konkurencji.','termin'],
 ['Grupa','Kilka stanowisk w jednej rezerwacji','Gość zaznacza dwa gokarty i widzi tylko godziny, w których oba są wolne. W kalendarzu stoi jedna grupa z jedną płatnością.','grupa'],
 ['Płatność','Termin czeka na wpłatę tyle, ile ustawisz','Gość płaci online na Twoje konto u operatora albo na miejscu. Jeśli nie zapłaci w czasie, termin wraca do sprzedaży.','platnosc',['Płatność online wymaga konta Tpay','kon']],
 ['Kalendarz','Jeden grafik dla całej recepcji','Rezerwacje ze strony i z telefonu trafiają w to samo miejsce. Drugiej rezerwacji na zajęty termin system nie przyjmie.','kalendarz'],
 ['Zmiana terminu','Gość zmienia wizytę z linku','Grupa przenosi się w całości, a w historii rezerwacji zostaje wpis, kto i kiedy ją zmienił.','zmiana'],
 ['Serwis i przerwy','Stanowisko w serwisie znika ze strony','Oznaczasz gokart jako nieczynny na kilka godzin. Gość go nie wybierze, a recepcja widzi serwis w kalendarzu.','serwis'],
 ['Bony i dopłaty','Bon przy rezerwacji, reszta przy kasie','Recepcja widzi, ile zostało do pobrania. Kupujący bon dostaje kod. Karty bonu do druku jeszcze nie ma.','doplata'],
 ['Zespół','Każdy widzi to, czego potrzebuje','Osobne konta dla szefa, recepcji, pracownika i księgowości. Historia zmian pokazuje, kto co zrobił.','zespol'],
 ['Koniec miesiąca','Rozliczenie gotowe do druku','Rezerwacje, sprzedaż na miejscu i bony w jednym zestawieniu. Raport pobierzesz do Excela.','miesiac']];
 etapy.innerHTML=E.map(([k,h,p,u,s],i)=>`<article class="et" id="f${i+1}"><div><div class="no up">0${i+1} / 0${E.length}</div><h3 class="rise">${h}</h3><p class="up">${p}</p>${s?`<span class="st ${s[1]}">${s[0]}</span>`:''}</div><div class="kf anim up" aria-hidden="true">${U[u]()}</div></article>`).join('');
 const sp=$('#spis');sp.innerHTML=E.map((e,i)=>`<li><a href="#f${i+1}">${e[0]}</a></li>`).join('');
 const L=$$('a',sp),A=$$('.et',etapy);let akt=-1;
 const ust=()=>{const y=innerHeight*.45;let k=0;A.forEach((a,i)=>{if(a.getBoundingClientRect().top<y)k=i});if(k===akt)return;akt=k;L.forEach((l,i)=>i===k?l.setAttribute('aria-current','true'):l.removeAttribute('aria-current'));
  if(sp.scrollWidth>sp.clientWidth)sp.scrollTo({left:L[k].offsetLeft-16,behavior:RUCH?'smooth':'auto'})};
 addEventListener('scroll',ust,{passive:true});ust();
}

/* ---------- siatka dodatków ---------- */
const kom=$('#kom');
if(kom){const I={cena:'M4 12 12 4h7v7l-8 8zM15.5 8.5h.01',czas:'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',klucz:'M14 7a4 4 0 0 0-5 5l-6 6 3 3 6-6a4 4 0 0 0 5-5l-3 3-3-3z',procent:'M6 18 18 6M7.5 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM16.5 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',bon:'M4 8h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4zM14 8v10',kasa:'M4 10h16v9H4zM7 10V5h10v5M8 14h2M12 14h4',fakt:'M7 3h8l4 4v14H7zM10 12h6M10 16h6',druk:'M7 9V4h10v5M5 9h14v8h-3M8 14h8v6H8zM5 17h3',hist:'M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4v4.5h4.5M12 8v4l3 2',xls:'M4 5h16v14H4zM4 10h16M10 5v14',lud:'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-3 2.7-5 6-5s6 2 6 5M16 5.5a3 3 0 0 1 0 5M18 14.5c1.9.8 3 2.3 3 4.5',plus:'M12 5v14M5 12h14'};
 kom.innerHTML=[['cena','Cennik stanowiska','Pro może kosztować więcej niż Sport, na tej samej godzinie.'],['czas','Przerwa po jeździe','System sam zostawia czas na zjazd i przygotowanie gokarta.'],['klucz','Serwis stanowiska','Wyłączasz jeden gokart, reszta toru sprzedaje dalej.'],['procent','Promocje godzinowe','Taniej w wybrane godziny albo dla większej grupy. Liczy się samo.'],
 ['bon','Bony online','Gość kupuje bon na stronie i dostaje kod.'],['kasa','Sprzedaż na miejscu','Napoje, gadżety i karnety w tym samym rozliczeniu co jazdy.'],['fakt','Faktura na firmę','NIP przy rezerwacji, faktura po wpłacie.',['Wymaga konta','kon']],['plus','Rezerwacja z telefonu','Recepcja dodaje kilka stanowisk naraz, gdy ktoś dzwoni.'],
 ['druk','Wydruk dnia','Kartka z planem dla każdego stanowiska.'],['hist','Historia zmian','Kto, co i kiedy zmienił w rezerwacji.'],['lud','Role w zespole','Szef, recepcja, pracownik i księgowość.'],['xls','Raport Excel','Dane za wybrany okres dla Ciebie i księgowości.']]
 .map(([i,h,p,s])=>`<div><span class="ico"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${I[i]}"/></svg></span>${s?`<span class="st ${s[1]}">${s[0]}</span>`:''}<h3>${h}</h3><p>${p}</p></div>`).join('')}

/* ---------- manifest: słowa ciemnieją przy przewijaniu ---------- */
const man=$('#manifest');
if(man){man.innerHTML=man.textContent.trim().split(/\s+/).map(w=>`<span class="s">${w}</span>`).join(' ');
 const S=$$('.s',man),f=()=>{const r=man.getBoundingClientRect(),p=(innerHeight*.86-r.top)/(innerHeight*.42+r.height*.5);S.forEach((s,i)=>s.classList.toggle('on',i/S.length<p))};addEventListener('scroll',f,{passive:true});f()}

/* ---------- nagłówki i wejścia ---------- */
const linie=h=>{const w=$$('.w',h);let y=null,l=-1;w.forEach(x=>{if(y===null||Math.abs(x.offsetTop-y)>6){l++;y=x.offsetTop}x.style.setProperty('--l',l)})};
$$('.rise').forEach(h=>{h.innerHTML=h.textContent.trim().replace(/(^|\s)([aiouwz]|do|na|ze|od) /gi,'$1$2\u00a0').split(/[ \n]+/).map(w=>`<span class="w"><span>${w}</span></span>`).join(' ');linie(h)});
raz($$('.rise,.up,.anim:not(.cd),#os'),e=>{if(e.matches('.rise'))linie(e);e.classList.add('in');const q=RUCH&&$('[data-licz]',e);if(q&&e.matches('.anim'))licz(q,0,+q.dataset.licz,v=>v.toLocaleString('pl-PL')+' zł')},{threshold:.18,rootMargin:'0px 0px -6% 0px'});
// linki do sekcji: treść nad celem nie może czekać na przewinięcie
$$('.glow').forEach(g=>g.addEventListener('pointermove',e=>{const r=g.getBoundingClientRect();g.style.setProperty('--mx',e.clientX-r.left+'px');g.style.setProperty('--my',e.clientY-r.top+'px')}));
{const nav=$('#nav'),f=()=>{const d=document.documentElement,m=d.scrollHeight-innerHeight;nav.style.setProperty('--sp',m>0?Math.min(1,scrollY/m):0);nav.classList.toggle('top',scrollY<24)};addEventListener('scroll',f,{passive:true});addEventListener('resize',f);f()}

/* ---------- pokaz: gość, powiadomienie, panel ---------- */
const sc=$('#scena');
if(sc){

 const godz=['18:00','18:15','18:45','19:00','19:15','19:30'],cols=['Sport 3','Pro 11','Sport 5','Sport 8'];
 $('#gr').innerHTML=`<div class="k"></div>${cols.map((c,i)=>`<div class="k ${i===3?'m0':''}">${c}</div>`).join('')}${godz.map((g,r)=>`<div class="g" style="grid-area:${r+2}/1">${g}</div>${cols.map((c,i)=>`<div class="c ${i===3?'m0':''}" style="grid-area:${r+2}/${i+2}"></div>`).join('')}`).join('')}
 ${[['2/2/3/3','Natalia Z.',''],['2/4/4/5','Szymon L.','d'],['3/3/4/4','Iga N.',''],['5/5/6/6','Paweł B.','d m0'],['6/2/7/3','Przerwa','p'],['6/3/7/4','Przerwa','p'],['6/4/7/5','Przerwa','p'],['6/5/7/6','Przerwa','p m0'],['7/4/8/5','Ola P.','']].map(([a,t,c])=>`<div class="bl ${c}" style="grid-area:${a}">${t}</div>`).join('')}
 <div class="bl d nw" id="k6" data-t="12.9-99" style="grid-area:4/2/5/3">Marta Z.</div><div class="bl d nw" data-t="13.1-99" style="grid-area:4/3/5/4">Marta Z.</div>`;
 const START=[0,7.4,12,16.6],KONIEC=22.5,el=$$('[data-t]',sc).map(e=>[e,...e.dataset.t.split('-').map(Number)]),kroki=$$('#kroki li'),kur=$('#kur'),post=$('#post'),vid=$('#telv'),ile=$('#ile');
 // kursor: [od kiedy jedzie, do czego, kiedy klika]
 const KUR=[[0.6,'#k1',1.4],[1.7,'#k2',2.4],[2.7,'#k3',3.5],[4.1,'#k4',5],[9.7,'#k5',11.4],[13.7,'#k6',14.8],[18.2,'#k7',19.5]];
 let krok=-1,T=0,last=0,gra=RUCH,widac=false,ost=-1,klik=-1,raf=0,vs=false;
 const rysuj=()=>{
  el.forEach(([e,a,b])=>e.classList.toggle('on',T>=a&&T<b));$('#k6').classList.toggle('sel',T>=14.8);
  let s=0;START.forEach((a,i)=>{if(T>=a)s=i});if(s!==krok){krok=s;const l=$('#kroki');if(l.scrollWidth>l.clientWidth)l.scrollTo({left:kroki[s].offsetLeft-l.offsetLeft-4,behavior:RUCH?'smooth':'auto'})}kroki.forEach((k,i)=>{k.classList.toggle('now',i===s);k.classList.toggle('done',i<s);$('i',k).textContent=i<s?'✓':i+1;const b=$('button',k);i===s?b.setAttribute('aria-current','step'):b.removeAttribute('aria-current')});
  ile.textContent=T>=12.9?12:11;post.style.transform=`scaleX(${T/KONIEC})`;
  let k=-1;KUR.forEach((c,i)=>{if(T>=c[0])k=i});
  kur.style.opacity=k<0||(T>=5.6&&T<9.7)||(T>=11.9&&T<13.7)||T>21?0:1;
  if(k!==ost){ost=k;if(k>=0){const t=$(KUR[k][1]),r=t.getBoundingClientRect(),q=sc.getBoundingClientRect();let x=r.left-q.left+Math.min(r.width*.6,150),y=r.top-q.top+r.height*.6;if(KUR[k][1]==='#k5')y=sc.clientHeight*.16+46;kur.style.transform=`translate(${x}px,${y}px)`}else kur.style.transform=`translate(${sc.clientWidth*.6}px,${sc.clientHeight*.85}px)`}
  const c=k>=0&&T>=KUR[k][2]?k:-1;if(c!==klik){klik=c;if(c>=0&&T-KUR[c][2]<.4){kur.classList.remove('cl');void kur.getBoundingClientRect();kur.classList.add('cl')}}
  const v=T>=7.2&&T<12.3;if(v!==vs){vs=v;if(v){vid.currentTime=0;if(RUCH)vid.play().catch(()=>{})}else vid.pause()}
 };
 const tik=t=>{raf=0;const d=Math.min(.1,(t-last)/1000);last=t;T+=d;if(T>=KONIEC){T=0;ost=-2}rysuj();start()};
 const start=()=>{if(gra&&widac&&!document.hidden&&!raf){raf=requestAnimationFrame(tik)}};
 const rusz=()=>{last=performance.now();start()};
 const P=$('#pauza'),ik=()=>{P.innerHTML=gra?'<svg width="14" height="14" viewBox="0 0 14 14"><path d="M3 1h3v12H3zM8 1h3v12H8z" fill="currentColor"/></svg>':'<svg width="14" height="14" viewBox="0 0 14 14"><path d="M3 1l10 6-10 6z" fill="currentColor"/></svg>';P.setAttribute('aria-label',gra?'Zatrzymaj animację':'Odtwórz animację')};
 P.onclick=()=>{gra=!gra;if(!gra){cancelAnimationFrame(raf);raf=0}ik();rusz()};
 kroki.forEach((k,i)=>$('button',k).onclick=()=>{T=RUCH?START[i]:[6,10,15.5,20][i];ost=-2;rysuj();rusz()});
 new IntersectionObserver(e=>{widac=e[0].isIntersecting;if(widac)vid.preload='auto';rusz()},{threshold:.35}).observe(sc);
 document.addEventListener('visibilitychange',rusz);
 if(!RUCH)T=15.5;ik();rysuj();
 // zakładki: pokaz albo samodzielne klikanie
 const tb=[$('#t-pokaz'),$('#t-klik')],pn=[$('#w-pokaz'),$('#w-klik')];
 const tab=(i,f)=>{tb.forEach((b,j)=>{b.setAttribute('aria-selected',i===j);b.tabIndex=i===j?0:-1;pn[j].hidden=i!==j});if(i){const fr=$('iframe',pn[1]);if(!fr.src)fr.src=fr.dataset.src}if(f)tb[i].focus()};
 tb.forEach((b,i)=>{b.onclick=()=>tab(i);b.onkeydown=e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();tab(1-i,true)}}});
}
})();
