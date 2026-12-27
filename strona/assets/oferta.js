/* Rezervly · wybór wersji i wdrożenia. Widoczny zawsze; kwoty tylko, gdy REZ_OFERTA.ceny (sprzedaż otwarta przez operatora).
   Kwoty, nazwy wersji i zobowiązania bez zmian względem wersji z 26.12 (NIEZATWIERDZONE). */
(()=>{
const {ceny:KWOTY=false,formOff=false}=window.REZ_OFERTA||{};
const CENY={
 wdrozenie:1490,      // jednorazowo, ze szkoleniem
 pakiet1:590,         // System w stronie / mies.
 pakiet2:790,         // System + aplikacja / mies.
 ai:290,              // Dodatek AI / mies.
 komplet:990,         // Pakiet 2 + AI / mies. (wersja Pro)
 samodzielne:0,       // dawne wdrożenie samodzielne; NIE wyświetlane (opcja „Mam opiekuna strony” = kwota do ustalenia)
 gratisMies:2,        // płatność za rok z góry = tyle miesięcy gratis
 minMies:6            // minimalna umowa
};

const ROZMOWA='https://ig.me/m/rezervly.app'; // dopóki formularz jest wyłączony, rozmowę umawiamy na Instagramie
const ST={ok:['Działa','ok'],konto:['Wymaga konta','konto'],plan:['W przygotowaniu','plan']};

const WERSJE=[
 {id:'Start',what:'Rezerwacje i panel na Twojej stronie',cena:'pakiet1',
  li:[['Rezerwacje online na Twojej stronie','ok'],['Kilka stanowisk w jednej rezerwacji','ok'],['Panel recepcji i kalendarz','ok'],['Płatności online na Twoim koncie Tpay','konto'],['Maile i SMS-y do gości','konto'],['Hosting i utrzymanie','ok']],
  usp:['Klient rezerwuje u Ciebie','Gość rezerwuje na Twojej stronie, pod Twoją marką. Rezervly nie pobiera prowizji od rezerwacji. Operator płatności pobiera swoją opłatę za transakcję według Twojej umowy z nim.']},
 {id:'Plus',what:'Start + aplikacja z Twoim logo',cena:'pakiet2',
  li:[['Wszystko ze Start','ok'],['Aplikacja na telefon z Twoim logo','plan'],['Powiadomienia o rezerwacjach na telefon','plan'],['Osobne konta: właściciel, recepcja, księgowość, pracownik','ok']]},
 {id:'Pro',what:'Plus + asystent AI',cena:'komplet',
  li:[['Wszystko z Plus','ok'],['Czat na stronie, który odpowiada i rezerwuje','plan'],['Asystent w panelu, polecenia tekstem','plan'],['Każda zmiana z „Potwierdź” i historią','plan']]},
 {id:'Na wymiar',what:'Funkcje dopisane pod Twoją firmę',cena:null,
  li:[['Wszystko, co działa w Start','ok'],['Funkcje dopisane pod Twój sposób pracy','ok'],['Wycena indywidualna w planie wdrożenia','ok']],
  more:[['Lista oczekujących','Odwołany termin trafia do osób, które na niego czekały.'],
   ['Odzyskiwanie klientów','Wiadomość do gości, którzy dawno nie byli, z kodem rabatowym.'],
   ['Karnety i pakiety wejść','Gość kupuje kilka wizyt, a system odlicza kolejne rezerwacje.'],
   ['Program lojalnościowy','Punkty za wizyty i nagrody.'],
   ['Prośba o opinię Google','Po wizycie każdy gość dostaje ten sam link do opinii.'],
   ['Grafik i rozliczenie pracowników','Godziny pracy i obsłużone wizyty policzone na koniec miesiąca.'],
   ['Eventy i rezerwacje firmowe','Wynajem całego lokalu z zaliczką w jednym miejscu.']]}
];
const WDROZ=[
 {id:'rezervly',nm:'Wdrożenie przez Rezervly',p:'Konfigurujemy usługi, stanowiska, godziny i ceny według Twojego cennika, podłączamy rezerwacje do Twojej strony i szkolimy zespół.',cena:'wdrozenie',sub:'jednorazowo, ze szkoleniem'},
 {id:'opiekun',nm:'Mam opiekuna strony',p:'Konfigurujemy system, a osoba, która prowadzi Twoją stronę, dostaje gotowy link lub kod do wklejenia i czasowy dostęp tylko do tej części.',cena:null,sub:'kwota w planie wdrożenia'}
];


const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const nz=n=>Math.round(n).toLocaleString('pl-PL');
const badge=s=>s==='ok'?'':`<span class="st ${s==='plan'?'plan':'part'}" style="margin-left:6px;padding:1px 6px;font-size:12px">${ST[s][0]}</span>`;
const KEY='rezervly.wybor.v1';
const S=(()=>{let s={};try{s=JSON.parse(localStorage.getItem(KEY))||{}}catch(_){}
 return {wer:WERSJE.some(w=>w.id===s.wer)?s.wer:null,okres:s.okres==='y'?'y':'m',wdr:WDROZ.some(d=>d.id===s.wdr)?s.wdr:'rezervly'}})();
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch(_){}};
const perMonth=k=>S.okres==='y'?CENY[k]*(12-CENY.gratisMies)/12:CENY[k];
function render(){
 $('#tiers').innerHTML=WERSJE.map((v,i)=>`<div class="tier" role="radio" tabindex="${(S.wer?v.id===S.wer:i===0)?0:-1}" aria-checked="${v.id===S.wer}" data-w="${v.id}">
  <h3>${v.id}</h3><p>${v.what}</p>
  ${!KWOTY?`<div class="pr tx">${v.cena?'Wycena w ofercie':'Wycena indywidualna'}</div>`:v.cena?`<div class="pr">${nz(perMonth(v.cena))} <small>zł netto / mies.</small></div>`:`<div class="pr" style="font-size:22px">Wycena indywidualna</div>`}
  <ul>${v.li.map(([t,s])=>`<li>${t}${badge(s)}</li>`).join('')}</ul></div>`).join('');
 const w=WERSJE.find(x=>x.id===S.wer),d=WDROZ.find(x=>x.id===S.wdr),wd=d.cena?CENY[d.cena]:null,custom=w&&!w.cena;
 const rows=[['Wdrożenie, jednorazowo',custom?'w wycenie':wd!=null?nz(wd)+' zł netto':'do ustalenia'],
  ['Abonament Rezervly',!w?'zależy od wersji':custom?'w wycenie':S.okres==='y'?`${nz(CENY[w.cena]*(12-CENY.gratisMies))} zł netto za rok z góry`:`${nz(CENY[w.cena])} zł netto / mies.`],
  ['Prowizja Rezervly od rezerwacji','0 zł'],['Opłaty operatora płatności','według Twojej umowy z operatorem']];
 $('#costs').innerHTML=rows.map(r=>`<div><span>${r[0]}</span><b>${r[1]}</b></div>`).join('');
 $('#bill').hidden=$('#costs').hidden=!KWOTY;
 $('#wdr').innerHTML=WDROZ.map(x=>`<div class="tier" role="radio" tabindex="${x.id===S.wdr?0:-1}" aria-checked="${x.id===S.wdr}" data-w="${x.id}"><h3>${x.nm}</h3><p>${x.p}</p></div>`).join('');
 const box=$('#wybor'),msg=w?`Dzień dobry, interesuje mnie Rezervly: wersja ${w.id}, ${d.nm.toLowerCase().replace('rezervly','Rezervly')}. Proszę o termin rozmowy.`:'';
 box.classList.toggle('jest',!!w);
 box.innerHTML=`<p><b>${w?`${w.id} · ${d.nm}`:'Wybierz wersję powyżej'}</b><span id="wybInfo">${!w?'Wybór możesz zmienić w każdej chwili.':formOff?'Napisz do nas na Instagramie @rezervly.app. Treść wiadomości skopiujemy, wystarczy ją wkleić.':KWOTY?'Zakres i koszt potwierdzamy na piśmie przed płatnością.':'W rozmowie ustalimy zakres, termin i koszt. Rozmowa jest bezpłatna.'}</span></p>${w?`<div class="akcje">${formOff?`<a class="btn" id="kup" href="${ROZMOWA}" target="_blank" rel="noopener">Umów rozmowę</a>`:`<a class="btn" id="kup" href="#zglos">${KWOTY?'Zamów wdrożenie':'Umów rozmowę'}</a>`}</div>`:''}`;
 if(w&&formOff)$('#kup').onclick=()=>{const t=$('#wybInfo'),ok=()=>{t.textContent='Skopiowane. Wklej wiadomość w rozmowie na Instagramie.'},nie=()=>{t.textContent='Wiadomość do wysłania: '+msg};navigator.clipboard?navigator.clipboard.writeText(msg).then(ok,nie):nie()};
 $$('#bill button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.b===S.okres));
 for(const [box,key] of [['#tiers','wer'],['#wdr','wdr']]){const items=$$(box+' .tier');
  items.forEach((t,i)=>{t.onclick=()=>{S[key]=t.dataset.w;save();render();$(`${box} [data-w="${S[key]}"]`).focus({preventScroll:true})};
   t.onkeydown=e=>{const k=e.key;if(k==='Enter'||k===' '){e.preventDefault();t.click()}else if(['ArrowRight','ArrowDown','ArrowLeft','ArrowUp'].includes(k)){e.preventDefault();items[(i+(k==='ArrowRight'||k==='ArrowDown'?1:items.length-1))%items.length].click()}}})}
}
// porównanie: od której wersji jest dana funkcja (0 Start, 1 Plus, 2 Pro)
const POR=[['Rezerwacje online na Twojej stronie',0,'ok'],['Kilka stanowisk w jednej rezerwacji',0,'ok'],['Panel recepcji i kalendarz',0,'ok'],['Bony, kody rabatowe i sprzedaż na miejscu',0,'ok'],['Finanse, rozliczenia i raport Excel',0,'ok'],['Płatności online, maile i SMS-y do gości',0,'konto'],['Osobne konta dla zespołu',1,'ok'],['Aplikacja z Twoim logo i powiadomienia',1,'plan'],['Asystent AI w panelu i na stronie',2,'plan']];
{const t=$('#por');if(t)t.innerHTML=`<table><caption>Porównanie wersji</caption><thead><tr><th scope="col"><span class="sr">Funkcja</span></th>${WERSJE.map(w=>`<th scope="col">${w.id}</th>`).join('')}</tr></thead><tbody>${POR.map(([n,od,s])=>`<tr><th scope="row">${n}</th>${WERSJE.map((w,i)=>i===3&&od?'<td>do ustalenia</td>':i<od?'<td>nie</td>':`<td class="${s==='ok'?'y':''}">${s==='ok'?'tak':ST[s][0].toLowerCase()}</td>`).join('')}</tr>`).join('')}</tbody></table>`}
$$('#bill button').forEach(b=>b.onclick=()=>{S.okres=b.dataset.b;save();render()});
$('#bill button[data-b=y]').textContent=`Rok z góry, ${CENY.gratisMies} mies. gratis`;
render();
})();
