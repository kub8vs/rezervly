/* Rezervly · ekran do klikania. Wszystko dzieje się w przeglądarce: nic nie jest wysyłane ani zapisywane.
   Strona firmy, panel i asystent korzystają z jednej listy rezerwacji (B), tak jak w prawdziwym systemie. */
(()=>{
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const zl=n=>n.toLocaleString('pl-PL')+' zł';
const KARTS=['Sport 3','Sport 5','Pro 11','Pro 14','Tandem 27'];
const PRICE={Sport:{30:139,60:249},Pro:{30:189,60:339},Tandem:{30:189,60:339}}; // cennik wymyślonej firmy gokart4you
const price=(k,min)=>PRICE[KARTS[k].split(' ')[0]][min];
const OPEN=14,SLOTS=16; // 14:00–22:00 co pół godziny
const hm=s=>`${OPEN+(s>>1)}:${s%2?'30':'00'}`;
const day=i=>{const d=new Date();d.setDate(d.getDate()+i);return d};
const dn=i=>i===0?'Dziś':i===1?'Jutro':day(i).toLocaleDateString('pl-PL',{weekday:'short',day:'numeric',month:'numeric'});

/* ---------- dane ---------- */
let id=1,B=[];const film={on:false,play:true,tok:0,krok:0,cb:null};
const put=(name,d,s,len,karts,paid,extra)=>{const b={id:id++,name,d,s,len,karts,paid,sum:karts.reduce((a,k)=>a+price(k,len*30),0),...extra};B.push(b);return b};
const zasiej=()=>{id=1;B=[];
[['Marta Z.',0,2,1,[0,2],1],['Paweł K.',0,5,2,[1],0],['Iga N.',0,6,1,[0,3],1],['Tomek R.',0,9,2,[2,3],1],['Magda L.',0,12,1,[0,1],0],['Ola P.',0,10,1,[4],1],
 ['Bartek W.',1,1,2,[2],1],['Firma Delta',1,5,2,[0,1,2,3],1],['Kasia D.',1,10,1,[4],0],['Natalia Z.',1,12,1,[2,3],1],
 ['Szymon G.',2,3,1,[0],0],['Urodziny Leny',2,6,2,[0,1,4],1],['Adam C.',2,11,2,[3],1]].forEach(a=>put(...a,{src:a[5]?'Strona':'Telefon'}));
[0,1,2].forEach(d=>B.push({id:id++,block:1,name:'Przerwa techniczna',d,s:8,len:1,karts:[0,1,2,3,4]}));};
zasiej();
const free=(d,s,len,karts,skip)=>s+len<=SLOTS&&!B.some(b=>b.id!==skip&&b.d===d&&b.s<s+len&&s<b.s+b.len&&b.karts.some(k=>karts.includes(k)));
const real=()=>B.filter(b=>!b.block);

/* ---------- panel ---------- */
const TABS=['Kalendarz','Rezerwacje','Klienci','Bony','Finanse'];
let tab='Kalendarz',cd=0,sel=null,fresh=null;
const when=b=>`${dn(b.d)}, ${hm(b.s)}–${hm(b.s+b.len)}`;
const seg=()=>`<div class="seg">${[0,1,2].map(i=>`<button type="button" data-d="${i}" class="${i===cd?'on':''}" aria-pressed="${i===cd}">${dn(i)}</button>`).join('')}</div>`;
const V={
 Kalendarz(){
  let h=`<div class="ph"><h2>Kalendarz</h2>${seg()}</div><div class="cal" style="grid-template-columns:46px repeat(${KARTS.length},minmax(84px,1fr))"><div class="h"></div>${KARTS.map(k=>`<div class="h">${k}</div>`).join('')}`;
  for(let s=0;s<SLOTS;s++){h+=`<div class="t">${s%2?'':hm(s)}</div>`;
   KARTS.forEach((_,k)=>{const b=B.find(b=>b.d===cd&&b.s===s&&b.karts.includes(k));
    h+=`<div class="c">${b?`<button type="button" class="bk ${b.block?'block':b.paid?'':'due'} ${b.id===sel?'on':''} ${b.id===fresh?'new':''}" data-id="${b.id}" style="height:${b.len*27-3}px" aria-label="${esc(b.name)}, ${KARTS[k]}, ${when(b)}">${esc(b.name)}</button>`:''}</div>`})}
  return h+'</div>'},
 Rezerwacje:()=>`<div class="ph"><h2>Rezerwacje</h2></div><table class="tb"><tr><th>Gość</th><th>Termin</th><th>Do zapłaty</th></tr>${real().sort((a,b)=>a.d-b.d||a.s-b.s).map(b=>`<tr data-id="${b.id}" tabindex="0"><td>${esc(b.name)}</td><td>${when(b)}</td><td>${b.paid?'opłacone':zl(b.sum)}</td></tr>`).join('')}</table>`,
 Klienci(){const m={};real().forEach(b=>{const c=m[b.name]||(m[b.name]={n:0,z:0});c.n++;c.z+=b.paid?b.sum:0});
  return `<div class="ph"><h2>Klienci</h2></div><table class="tb"><tr><th>Klient</th><th>Rezerwacje</th><th>Wpłacił</th></tr>${Object.entries(m).sort((a,b)=>a[0].localeCompare(b[0],'pl')).map(([n,c])=>`<tr><td>${esc(n)}</td><td>${c.n}</td><td>${zl(c.z)}</td></tr>`).join('')}</table>`},
 Bony:()=>`<div class="ph"><h2>Bony</h2></div><table class="tb"><tr><th>Kod</th><th>Stan</th><th>Zostało</th></tr>${bony.map(b=>`<tr><td>${b[0]}</td><td>${b[2]?'aktywny':'wykorzystany'}</td><td>${zl(b[2])} z ${zl(b[1])}</td></tr>`).join('')}</table><div class="act" style="margin-top:14px;max-width:220px"><button type="button" class="p" data-bon>Sprzedaj bon 300 zł</button></div>`,
 Finanse(){const t=real().filter(b=>b.paid),s=d=>t.filter(b=>d==null||b.d===d).reduce((a,b)=>a+b.sum,0)+(d===0||d==null?bonCash:0);
  const v=[1240,1610,980,1890,2450,2210,s(0)],mx=Math.max(...v);
  return `<div class="ph"><h2>Finanse</h2></div><div class="kp"><div><b>${zl(s(0))}</b><span>wpłaty za dziś</span></div><div><b>${zl(real().filter(b=>!b.paid).reduce((a,b)=>a+b.sum,0))}</b><span>do zapłaty na miejscu</span></div></div><div class="ch">${v.map((x,i)=>`<div><i style="height:${Math.round(x/mx*95)}px"></i>${i===6?'Dziś':day(i-6).toLocaleDateString('pl-PL',{weekday:'short'})}</div>`).join('')}</div>`}
};
const bony=[['RZ-4K2M',300,300],['RZ-9TQ1',200,80],['RZ-7HB5',139,0]];let bonCash=0;
function panel(){
 $('#tabs').innerHTML=TABS.map(t=>`<button type="button" data-t="${t}" class="${t===tab?'on':''}" ${t===tab?'aria-current="page"':''}>${t}</button>`).join('');
 const m=$('#pmain'),y=m.scrollTop,x=m.scrollLeft;m.innerHTML=V[tab]();m.scrollTop=y;m.scrollLeft=x;fresh=null;
 const b=B.find(b=>b.id===sel),d=$('#det');d.hidden=!b;
 if(b)d.innerHTML=`<button type="button" class="x" data-x aria-label="Zamknij szczegóły">×</button><h3>${esc(b.name)}</h3><p class="m">${when(b)}<br>${b.block?'Wszystkie gokarty':b.karts.map(k=>KARTS[k]).join(', ')}</p>`+
  (b.block?`<p class="m">Goście nie widzą tych godzin na stronie.</p><div class="act" style="margin-top:14px"><button type="button" data-do="del">Usuń ${b.ai?'blokadę':'przerwę'}</button></div>`:
  `<span class="pill ${b.here?'ok':''}">${b.here?'Na miejscu':'Czeka na wizytę'}</span><span class="pill ${b.paid?'ok':'w'}">${b.paid?'Opłacone':'Do zapłaty'}</span>
  <dl>${b.karts.map(k=>`<dt>${KARTS[k]}</dt><dd>${zl(price(k,b.len*30))}</dd>`).join('')}<dt class="sum">Razem</dt><dd class="sum">${zl(b.sum)}</dd></dl>
  <div class="act">${b.here?'':`<button type="button" class="p" data-do="here">Potwierdź przyjście</button>`}${b.paid?'':`<button type="button" data-do="pay">Przyjmij zapłatę</button>`}<button type="button" data-do="move">Przełóż o pół godziny</button><button type="button" class="bad" data-do="del">Odwołaj</button></div>`);
 const td=real().filter(b=>b.d===0),used=td.reduce((a,b)=>a+b.karts.length*b.len,0),all=(SLOTS-1)*KARTS.length;
 $('#wCount').textContent=td.length;$('#wBar').style.width=Math.round(used/all*100)+'%';$('#wFree').textContent=`Obłożenie ${Math.round(used/all*100)}%`;$('#wCash').textContent=zl(td.filter(b=>b.paid).reduce((a,b)=>a+b.sum,0)+bonCash);
}
$('#tabs').onclick=e=>{const t=e.target.closest('[data-t]');if(t){tab=t.dataset.t;sel=null;$('#pmain').scrollTop=0;panel()}};
const pick=e=>{const d=e.target.closest('[data-d]'),i=e.target.closest('[data-id]');
 if(e.target.closest('[data-bon]')){bony.unshift(['RZ-'+Math.random().toString(36).slice(2,6).toUpperCase(),300,300]);bonCash+=300;note('Sprzedany bon','300 zł, gotowy do wysłania');panel()}
 else if(d){cd=+d.dataset.d;sel=null;panel()}else if(i){sel=+i.dataset.id;panel()}};
$('#pmain').onclick=pick;$('#pmain').onkeydown=e=>{if(e.key==='Enter'&&e.target.matches('tr'))pick(e)};
$('#det').onclick=e=>{const b=B.find(b=>b.id===sel);if(e.target.closest('[data-x]')){sel=null;return panel()}
 const a=e.target.closest('[data-do]')?.dataset.do;if(!a||!b)return;
 if(a==='here'){b.here=1;note('Gość na miejscu',b.name)}
 if(a==='pay'){b.paid=1;note('Zapłata przyjęta',`${b.name}, ${zl(b.sum)}`)}
 if(a==='del'){B=B.filter(x=>x!==b);sel=null;note(b.block?'Termin otwarty':'Rezerwacja odwołana',b.block?'Goście znowu widzą te godziny':'Termin wrócił na stronę')}
 if(a==='move'){const s=[...Array(SLOTS).keys()].find(s=>s>b.s&&free(b.d,s,b.len,b.karts,b.id));if(s==null)note('Brak wolnego terminu','Tego dnia nie ma już miejsca');else{b.s=s;note('Termin zmieniony',`${b.name}, ${hm(s)}`)}}
 panel();site()};

/* ---------- strona firmy ---------- */
let F={karts:[2],min:30,d:0,s:null,done:null},brand={n:'gokart4you',acc:'#dc0f1d',bg:'#ffffff'};
/* gokart z góry, ten sam rysunek co na stronie gokart4you (demo/src/cars.tsx) */
const car=n=>{const kind=n.split(' ')[0],no=n.split(' ')[1],T=kind==='Tandem',P=kind==='Pro',[p,d,a]=P?['#0d0d0f','#29292d','#dc0f1d']:T?['#fff','#d4d4d6','#0d0d0f']:['#dc0f1d','#a30812','#fff'],e=P?'#d9d9dc':'#0a0a0b',w=P?26:23;
 const ty=(x,y,w,h)=>`<rect x="${x-w/2}" y="${y-h/2}" width="${w}" height="${h}" rx="5" fill="#0a0a0b" stroke="#77777d" stroke-width="1.2"/>`,se=x=>`<path d="M${x-17} 112q-3 34 4 44q13 7 26 0q7-10 4-44q-4-4-8 0v18q-9 6-18 0v-18q-4-4-8 0z" fill="#19191c" stroke="#8a8a91" stroke-width="1.4"/>`,st=(x,y)=>`<path d="M${x} ${y}v-26" stroke="#9b9ba2" stroke-width="3"/><ellipse cx="${x}" cy="${y}" rx="13" ry="7.5" fill="none" stroke="#f1f1f2" stroke-width="3.6"/>`;
 return `<svg viewBox="0 8 120 218" aria-hidden="true"><path d="M22 62H98M20 172H100M44 50V186M76 50V186" stroke="#8d8d94" stroke-width="5"/>${ty(18,62,17,34)}${ty(102,62,17,34)}${ty(17,172,w,42)}${ty(103,172,w,42)}<path d="M38 78H82V164H38z" fill="#2b2b2f"/><path d="M60 16C84 16 101 22 104 33L100 41C92 38 82 40 78 48L73 74H47L42 48C38 40 28 38 20 41L16 33C19 22 36 16 60 16Z" fill="${p}" stroke="${e}" stroke-width="1.6"/><path d="M22 88C16 90 14 98 14 112S17 140 24 143L34 141V90Z" fill="${p}" stroke="${e}" stroke-width="1.6"/><path d="M98 88C104 90 106 98 106 112S103 140 96 143L86 141V90Z" fill="${d}" stroke="${e}" stroke-width="1.6"/><path d="M17 104L34 98V110L17 118ZM103 104L86 98V110L103 118Z" fill="${a}"/><path d="M30 203Q60 211 90 203V212Q60 221 30 212Z" fill="${p}" stroke="${e}" stroke-width="1.6"/><circle cx="60" cy="42" r="14.5" fill="${P?'#dc0f1d':T?'#0d0d0f':'#fff'}"/><text x="60" y="48.5" text-anchor="middle" font-size="18" font-weight="800" fill="${P||T?'#fff':'#0d0d0f'}">${no}</text>${T?se(43)+se(77)+st(43,102):se(58)+st(60,100)}<path d="M46 180H72V196H46z" fill="${a}" stroke="#0a0a0b" stroke-width="1.2"/></svg>`};
const lum=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};
const onC=h=>lum(h)>.4?'#101820':'#ffffff';
function site(){
 const el=$('#site'),len=F.min/30,sum=F.karts.reduce((a,k)=>a+price(k,F.min),0),y=el.scrollTop;
 for(const [k,v] of [['--bg',brand.bg],['--acc',brand.acc],['--fg',onC(brand.bg)],['--on',onC(brand.acc)]])el.style.setProperty(k,v);
 $('#addr').textContent=(brand.n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l').replace(/[^a-z0-9]+/g,'')||'twojafirma')+'.pl/rezerwacja';
 const g4=brand.n==='gokart4you';el.classList.toggle('g4',g4);
 const top=`<div class="top"><b>${g4?'gokart<i>4</i>you':esc(brand.n)}</b><span class="mn" aria-hidden="true"><span>Tor</span><span>Cennik</span><span>Bony</span></span><span>Rezerwacja</span></div>`;
 if(F.done){const b=F.done;el.innerHTML=`${top}<div class="fin"><h2>Rezerwacja przyjęta</h2><p>${when(b)}<br>${b.karts.map(k=>KARTS[k]).join(', ')}, razem ${zl(b.sum)}</p><p>Płatność była symulowana. Rezerwacja jest już w kalendarzu recepcji.</p><button type="button" class="pay" data-see>Zobacz ją w panelu</button><button type="button" class="pay o2" data-again>Zarezerwuj kolejną</button></div>`;return}
 if(F.s!=null&&!free(F.d,F.s,len,F.karts))F.s=null;
 el.innerHTML=`${top}<h2>Zarezerwuj jazdę</h2><div class="uk"><div>
 <p class="lb">Ile jedziesz i kiedy</p><div class="fl">${[30,60].map(m=>`<button type="button" class="o ${m===F.min?'on':''}" aria-pressed="${m===F.min}" data-m="${m}">${m} min</button>`).join('')}<span class="od"></span>${[0,1,2].map(d=>`<button type="button" class="o ${d===F.d?'on':''}" aria-pressed="${d===F.d}" data-d="${d}">${dn(d)}</button>`).join('')}</div>
 <p class="lb">Czym jedziesz, możesz wybrać kilka</p><div class="ks">${KARTS.map((k,i)=>`<button type="button" class="o ${F.karts.includes(i)?'on':''}" aria-pressed="${F.karts.includes(i)}" data-k="${i}">${g4?car(k):''}${k}<small>${zl(price(i,F.min))}</small></button>`).join('')}</div>
 <p class="lb">Godzina, wolna dla wszystkich wybranych</p><div class="fl gd">${[...Array(SLOTS).keys()].map(s=>`<button type="button" class="o ${s===F.s?'on':''}" aria-pressed="${s===F.s}" data-s="${s}" ${F.karts.length&&free(F.d,s,len,F.karts)?'':'disabled'}>${hm(s)}</button>`).join('')}</div></div>
 <div class="pod"><div class="ps"><b>Twoja jazda</b>${F.karts.map(k=>`<div><span>${KARTS[k]}</span><span>${zl(price(k,F.min))}</span></div>`).join('')||'<div><span>Wybierz gokart z listy</span></div>'}<div><span>${dn(F.d)}${F.s==null?'':', '+hm(F.s)}</span><span>${F.min} min</span></div><div class="rz"><span>Razem</span><span>${zl(sum)}</span></div></div>
 <button type="button" class="pay" data-pay ${F.s==null||!F.karts.length?'disabled':''}>${!F.karts.length?'Wybierz gokart':F.s==null?'Wybierz godzinę':`Zapłać ${zl(sum)} i zarezerwuj`}</button></div></div>`;el.scrollTop=y}
$('#site').onclick=e=>{const b=e.target.closest('button');if(!b||b.disabled)return;const x=b.dataset;
 if(x.k){const k=+x.k;F.karts=F.karts.includes(k)?F.karts.filter(i=>i!==k):[...F.karts,k].sort()}
 else if(x.m)F.min=+x.m;else if(x.d)F.d=+x.d;else if(x.s)F.s=+x.s;
 else if('pay' in x){if(!free(F.d,F.s,F.min/30,F.karts))return site();
  F.done=put(film.on?'Julia Nowak':'Twoja rezerwacja',F.d,F.s,F.min/30,F.karts,1,{src:'Strona'});tab='Kalendarz';cd=F.d;sel=F.done.id;fresh=F.done.id;panel();note('Nowa rezerwacja',`${dn(F.d)} ${hm(F.s)}, ${zl(F.done.sum)}`);$('#site').scrollTop=0}
 else if('see' in x){tab='Kalendarz';cd=F.done.d;sel=B.includes(F.done)?F.done.id:null;panel();open('panel');return}
 else if('again' in x)F={...F,s:null,done:null};
 site()};

/* ---------- marka ---------- */
const PRE=[['gokart4you','#dc0f1d','#ffffff'],['Pokój Zagadek','#c9f24b','#14162b'],['Kręgle Centrum','#1f6f5c','#ffffff']];
$('#presets').innerHTML=PRE.map((p,i)=>`<button type="button" data-i="${i}">${p[0]}</button>`).join('');
const setB=()=>{brand={n:$('#mName').value.trim()||'Twoja firma',acc:$('#mAcc').value,bg:$('#mBg').value};site()};
$('#presets').onclick=e=>{const p=PRE[e.target.dataset.i];if(p){[$('#mName').value,$('#mAcc').value,$('#mBg').value]=p;setB()}};
$('#marka').oninput=setB;$('#marka').onsubmit=e=>{e.preventDefault();setB();open('strona')};

/* ---------- asystent (scenariusz, bez AI) ---------- */
const say=(h,u)=>{const m=document.createElement('div');m.className='msg'+(u?' u':'');m.innerHTML=h;$('#msgs').append(m);$('#msgs').scrollTop=1e6;return m};
const ask=(txt,doit)=>{const m=say(`${txt}<div class="r"><button type="button" class="y">Potwierdź</button><button type="button">Anuluj</button></div>`),r=m.querySelector('.r'),[y,n]=r.children;
 n.onclick=()=>{r.textContent='Anulowano. Nic się nie zmieniło.'};
 y.onclick=()=>{const b=doit();if(!b){r.textContent='Ten termin jest już zajęty.';return}r.innerHTML='<button type="button">Cofnij</button><button type="button">Pokaż w kalendarzu</button>';panel();site();
  r.children[0].onclick=()=>{B=B.filter(x=>x!==b);r.textContent='Cofnięte.';panel();site()};r.children[1].onclick=()=>{tab='Kalendarz';cd=b.d;sel=b.id;panel();open('panel')}}};
const find=(len,k)=>[...Array(SLOTS).keys()].find(s=>free(1,s,len,k));
const Q=[['Zarezerwuj jutro dwa gokarty dla Ani',()=>{const k=[0,1],s=find(1,k);if(s==null)return say('Jutro nie ma już wspólnej godziny dla dwóch gokartów.');ask(`Sport 3 i Sport 5, jutro o ${hm(s)}, 30 minut, ${zl(278)}. Zapisać?`,()=>free(1,s,1,k)&&put('Ania M.',1,s,1,k,0,{src:'Asystent'}))}],
 ['Zablokuj jutro tor na godzinę',()=>{const k=[0,1,2,3,4],s=find(2,k);if(s==null)return say('Jutro nie ma godziny bez rezerwacji.');ask(`Jutro ${hm(s)}–${hm(s+2)} nie ma rezerwacji. Zablokować wszystkie gokarty?`,()=>{if(!free(1,s,2,k))return;const b={id:id++,block:1,ai:1,name:'Blokada',d:1,s,len:2,karts:k};B.push(b);return b})}],
 ['Ile mamy dziś rezerwacji?',()=>{const t=real().filter(b=>b.d===0);say(`Dziś jest ${t.length} rezerwacji. Opłacone: ${zl(t.filter(b=>b.paid).reduce((a,b)=>a+b.sum,0))}.`)}],
 ['Zwróć pieniądze klientowi',()=>say('Tego nie zrobię. Zwroty robi właściciel w panelu.')]];
$('#qs').innerHTML=Q.map((q,i)=>`<button type="button" data-i="${i}">${q[0]}</button>`).join('');
$('#qs').onclick=e=>{const q=Q[e.target.dataset.i];if(q){say(q[0],1);setTimeout(q[1],350)}};
say('Wybierz polecenie. Każdą zmianę zatwierdzasz Ty.');

/* ---------- okna ---------- */
const mac=$('#mac'),W={};let z=20;$$('.win').forEach(w=>W[w.dataset.w]=w);const desk=()=>innerWidth>=900;
let nt;function note(t,b){$('#nfT').textContent=t;$('#nfB').textContent=b;$('#nText').textContent=`${t}: ${b}`;const n=$('#notif');n.classList.add('show');clearTimeout(nt);nt=setTimeout(()=>n.classList.remove('show'),3200)}
const front=w=>{w.style.zIndex=++z;$$('.win').forEach(x=>x.classList.toggle('front',x===w));dock()};
const dock=()=>$$('#dock button').forEach(b=>{const w=W[b.dataset.open];b.classList.toggle('on',desk()?!w.classList.contains('hide'):w.classList.contains('front'))});
function open(k){W[k].classList.remove('hide');front(W[k])}
function layout(){if(!desk()){return dock()}const w=mac.clientWidth,h=mac.clientHeight,l=248,r=w-l-16,sw=Math.min(400,Math.max(320,r*.42));
 const L={panel:[l,48,Math.max(480,r-sw-10),h-190],strona:[w-sw-16,84,sw,h-190],ai:[l+40,70,Math.min(520,r-60),h-200],marka:[l+80,84,400,Math.min(430,h-190)]};
 for(const k in L)if(!W[k].dataset.moved){const [x,y,a,b]=L[k];Object.assign(W[k].style,{left:x+'px',top:y+'px',width:a+'px',height:b+'px'})}dock()}
['ai','marka'].forEach(k=>W[k].classList.add('hide'));
$$('[data-open]').forEach(b=>b.addEventListener('click',()=>open(b.dataset.open)));
$$('.win').forEach(w=>{w.addEventListener('pointerdown',()=>{if(!w.classList.contains('front'))front(w)});
 w.querySelector('[data-a=close]').onclick=()=>{w.classList.add('hide');dock()};w.querySelector('[data-a=max]').onclick=()=>{w.classList.toggle('max');front(w)};
 const bar=w.querySelector('.wbar');bar.onpointerdown=e=>{if(!desk()||e.target.closest('button')||w.classList.contains('max'))return;const dx=e.clientX-w.offsetLeft,dy=e.clientY-w.offsetTop;bar.setPointerCapture(e.pointerId);
  bar.onpointermove=v=>{w.style.left=Math.max(120-w.offsetWidth,Math.min(mac.clientWidth-120,v.clientX-dx))+'px';w.style.top=Math.max(34,Math.min(mac.clientHeight-130,v.clientY-dy))+'px';w.dataset.moved=1};
  bar.onpointerup=bar.onpointercancel=()=>{bar.onpointermove=null}}});
const tick=()=>{const d=new Date();$('#clock').textContent=d.toLocaleDateString('pl-PL',{weekday:'short',day:'numeric',month:'short'})+', '+d.toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'});$('#dkD').textContent=d.toLocaleDateString('pl-PL',{weekday:'short'});$('#dkN').textContent=d.getDate()};
tick();setInterval(tick,20000);panel();site();front(W.panel);front(W.strona);layout();addEventListener('resize',layout);

/* ---------- pokaz: kursor sam przechodzi całą rezerwację, a potem panel ----------
   Klika te same przyciski co odwiedzający. Strona główna steruje nim przez window.POKAZ. */
const RM=matchMedia('(prefers-reduced-motion:reduce)').matches,kur=$('#kur'),tel=$('#tel'),tv=$('#tv');
const DL=[14.5,4.8,7.6,15]; // przybliżony czas kroków, tylko do paska postępu
let czas=0;
const czekaj=ms=>new Promise((ok,no)=>{const t=film.tok;if(RM)return setTimeout(()=>t===film.tok?ok():no('stop'),0);let zost=ms,was=performance.now();
 const k=n=>{if(t!==film.tok)return no('stop');const d=Math.min(100,Math.max(0,n-was));was=n;if(film.play){zost-=d;czas+=d/1000;film.cb&&film.cb(film.krok,Math.min(1,czas/DL[film.krok]))}zost<=0?ok():requestAnimationFrame(k)};requestAnimationFrame(k)});
async function klik(f,po=600){let el=f();if(!el)return;const box=el.closest('.site,.pmain,.det,.side');
 if(box){const r=el.getBoundingClientRect(),q=box.getBoundingClientRect(),y=r.bottom>q.bottom-24||r.top<q.top+40,x=r.right>q.right||r.left<q.left;
  if(x||y){box.scrollTo({top:box.scrollTop+(y?r.top-q.top-q.height*.45:0),left:box.scrollLeft+(x?r.left-q.left-40:0),behavior:RM?'auto':'smooth'});await czekaj(620)}}
 el=f();if(!el)return;const r=el.getBoundingClientRect(),q=mac.getBoundingClientRect();
 kur.style.transform=`translate(${r.left-q.left+Math.min(r.width*.55,130)}px,${r.top-q.top+Math.min(r.height*.6,120)}px)`;await czekaj(780);
 kur.classList.remove('cl');void kur.getBoundingClientRect();kur.classList.add('cl');await czekaj(110);el=f();if(el)el.click();await czekaj(po)}
const naj=k=>{W[k].classList.remove('hide');for(const x in W)W[x].classList.toggle('max',x===k);front(W[k])};
const kup=()=>{if(F.done&&B.includes(F.done))return;F={karts:[1,2],min:60,d:1,s:null,done:null};F.s=[...Array(SLOTS).keys()].find(s=>s>=6&&free(1,s,2,F.karts));F.done=put('Julia Nowak',1,F.s,2,F.karts,1,{src:'Strona'});site()};
const SC=[async()=>{zasiej();bonCash=0;F={karts:[],min:30,d:0,s:null,done:null};brand={n:'gokart4you',acc:'#dc0f1d',bg:'#ffffff'};tab='Kalendarz';cd=0;sel=null;panel();site();$('#site').scrollTop=0;naj('strona');await czekaj(1000);
  await klik(()=>$('#site [data-m="60"]'));await klik(()=>$('#site [data-d="1"]'));await klik(()=>$('#site [data-k="1"]'));await klik(()=>$('#site [data-k="2"]'),700);
  await klik(()=>$$('#site [data-s]:not(:disabled)').find(b=>+b.dataset.s>=6)||$('#site [data-s]:not(:disabled)'),900);await klik(()=>$('#site [data-pay]'),1900)},
 async()=>{kup();tel.classList.add('on');$('#pushT').textContent=`Julia Nowak, ${F.done.karts.length} gokarty, ${dn(F.done.d).toLowerCase()} ${hm(F.done.s)}, opłacone`;try{tv.currentTime=0}catch(_){}if(!RM)tv.play().catch(()=>{});
  await czekaj(1300);$('#push').classList.add('on');await czekaj(1500);await klik(()=>$('#push'),RM?0:350)},
 async()=>{kup();tab='Kalendarz';cd=F.done.d;sel=null;fresh=F.done.id;panel();naj('panel');await czekaj(1300);await klik(()=>$(`#pmain .bk[data-id="${F.done.id}"]`),1700);await klik(()=>$('#det [data-do=here]'),1700)},
 async()=>{kup();naj('panel');for(const t of ['Rezerwacje','Klienci','Bony','Finanse']){await klik(()=>$(`#tabs [data-t="${t}"]`),1500);if(t==='Bony')await klik(()=>$('#pmain [data-bon]'),1300)}await czekaj(1600)}];
async function graj(i){const t=++film.tok;film.on=true;document.body.classList.add('film');
 try{for(let k=i;;k=(k+1)%SC.length){film.krok=k;czas=0;if(k!==1){tel.classList.remove('on');$('#push').classList.remove('on');tv.pause()}film.cb&&film.cb(k,0);await SC[k]();if(RM||t!==film.tok)return}}catch(e){if(e!=='stop')throw e}}
function oddaj(){film.tok++;film.on=false;document.body.classList.remove('film');tel.classList.remove('on');tv.pause();for(const x in W)W[x].classList.remove('max');W.strona.classList.remove('hide');W.panel.classList.remove('hide');F={karts:[2],min:30,d:0,s:null,done:null};site();panel();front(W.panel);front(W.strona);layout()}
window.POKAZ={graj,oddaj,film,pauza:v=>{film.play=!v;if(tel.classList.contains('on'))v?tv.pause():tv.play().catch(()=>{})}};
if(parent===window){const b=$('#wroc');b.hidden=false}
if(/widok=panel/.test(location.search)){W.strona.classList.add('hide');naj('panel')}
})();
