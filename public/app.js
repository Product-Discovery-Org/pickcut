const app=document.querySelector('#app');
const message=document.querySelector('#message');
const url=new URL(location.href);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={
 arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',back:'<path d="m14 5-7 7 7 7"/>',next:'<path d="m9 5 7 7-7 7"/>',vote:'<path d="M4 20h16M6 16v-5m6 5V4m6 12V8"/>',chat:'<path d="M4 4h16v12H10l-5 4v-4H4z"/>',star:'<path d="m12 2 2.5 7L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-3z"/>',check:'<path d="m4 12 5 5L20 6"/>',share:'<path d="M12 15V3m-4 4 4-4 4 4M5 12v8h14v-8"/>',flag:'<path d="M5 21V4q4-3 8 0t7 0v9q-3 3-7 0t-8 0"/>',layers:'<path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',eye:'<path d="M2 12q10-14 20 0-10 14-20 0z"/><circle cx="12" cy="12" r="3"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'
};
const ico=(name,size=18)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';
let timer;
function toast(msg){message.textContent=msg;message.classList.add('on');clearTimeout(timer);timer=setTimeout(()=>message.classList.remove('on'),3000);}
async function api(path,data){
 const res=await fetch(path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const value=await res.json();if(!res.ok)throw Error(value.error||'요청을 완료하지 못했어요.');return value;
}
let works=[],polls=[],current,results=false,revealed=false,editingReason=false;
const expanded=new Set();
const work=id=>works.find(s=>s.id===id);
const catalogCoverFolder='https://s4.anilist.co/file/anilistcdn/media/anime/cover/';
function cover(id, placement, currentSlide=false) {
 const item = work(id);
 const signature = Array.from(id).reduce((hash, ch) => (hash * 31 + ch.codePointAt(0)) >>> 0, 0);
 const palette = ['cobalt', 'orchid', 'mint', 'apricot'][signature % 4];
 const imageUrl=(placement==='cardart'&&item.cardCover)||item.cover||item.cardCover;
 const isPoster=imageUrl&&imageUrl===item.remoteCover;
 const imageHint=placement==='cardart'?'loading="lazy"':placement==='heroart'?`fetchpriority="${currentSlide?'high':'low'}"`:'';
 const fullSizeCover=placement==='cardart'&&isPoster&&imageUrl.startsWith(catalogCoverFolder+'medium/')
  ?imageUrl.replace('/cover/medium/','/cover/large/')
  :imageUrl;
 const fallback=fullSizeCover!==imageUrl?` data-fallback-src="${esc(imageUrl)}"`:'';
 const imageAttrs = `src="${esc(fullSizeCover)}" alt="" ${imageHint}${fallback}`;
 const backdrop = isPoster && placement !== 'cardart' ? `<img class="poster-backdrop" ${imageAttrs}>` : '';
 const photo = imageUrl ? `<img ${isPoster ? 'class="poster-image" ' : ''}${imageAttrs}>` : '';
 const picture=placement==='heroart'&&item.cardCover
  ?`<picture><source media="(max-width: 600px)" srcset="${esc(item.cardCover)}">${photo}</picture>`
  :photo;
 return `<div class="cover ${placement} tone-${palette}${isPoster?' poster-cover':''}${currentSlide?' is-current':''}" aria-hidden="true"><span class="cover-title">${esc(item.name)}</span>${backdrop}${picture}</div>`;
}
app.addEventListener('error', event => {
 const image = event.target;
 if (!(image instanceof HTMLImageElement) || !image.closest('.cover')) return;
 const fallback=image.dataset.fallbackSrc;
 if (fallback) {
  delete image.dataset.fallbackSrc;
  image.src=fallback;
  return;
 }
 if (image.classList.contains('poster-image')) image.parentElement.querySelector('.poster-backdrop')?.remove();
 image.remove();
}, true);

const workLabel=id=>'<span class="work-label">'+esc(work(id).name)+'</span>';
function stats(p,detail=false){
 const reasons=ico('chat',14)+' 이유 '+p.reasons;
 const reasonLink=detail&&p.options.some(option=>option.reasons.length)
  ?`<a class="reason-jump" href="#public-reasons">${reasons}개 보기</a>`:reasons;
 return `<span class="stats">${ico('vote',14)} ${p.total}표 <b>·</b> ${reasonLink}</span>`;
}
const spotlight=['breath','travel','advice'];
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const heroDelay=7000;
let heroPolls=[],slide=0,heroTimer;
const heroBanner=()=>app.querySelector('#feature .hero');
function heroCopy(p){
 return `<span class="herowork">${esc(work(p.series).name)}</span><h2>${esc(p.title)}</h2>`;
}
function hero(series){
 heroPolls=spotlight.map(id=>polls.find(p=>p.id===id))
  .filter(p=>p&&!p.spoiler&&(series==='all'||p.series===series));
 if(!heroPolls.length)return '';
 slide%=heroPolls.length;
 const p=heroPolls[slide];
 const multiple=heroPolls.length>1;
 const arrows=multiple?`
  <button class="hero-arrow hero-prev" type="button" data-act="prev" aria-label="이전 추천 질문">${ico('back',18)}</button>
  <button class="hero-arrow hero-next" type="button" data-act="next" aria-label="다음 추천 질문">${ico('next',18)}</button>`:'';
 const images=heroPolls.map((poll,index)=>cover(poll.series,'heroart',index===slide)).join('');
 return `<section class="hero" aria-label="에디터 추천 질문"${multiple?' aria-roledescription="슬라이드 모음"':''}>
  <div class="hero-images" aria-hidden="true">${images}</div><div class="shade"></div>
  <div class="herotext">
   <span class="picklabel">${ico('star',15)} 에디터 픽</span>
   <div class="hero-copy">${heroCopy(p)}</div>
   <a class="herocta" href="/p/${p.id}">투표하러 가기</a>
   ${multiple?'<span class="hero-announcement" role="status"></span>':''}
  </div>
  ${arrows}
 </section>`;
}
function advanceHero(offset=1,manual=false){
 const banner=heroBanner();
 slide=(slide+offset+heroPolls.length)%heroPolls.length;
 const poll=heroPolls[slide];
 banner.querySelectorAll('.heroart').forEach((image,index)=>image.classList.toggle('is-current',index===slide));
 banner.querySelector('.hero-copy').innerHTML=heroCopy(poll);
 banner.querySelector('.herocta').href='/p/'+poll.id;
 if(manual)banner.querySelector('.hero-announcement').textContent=`${work(poll.series).name}. ${poll.title}`;
}
function scheduleHero(){
 clearTimeout(heroTimer);
 if(heroPolls.length<2||document.hidden)return;
 heroTimer=setTimeout(()=>{
  advanceHero();
  scheduleHero();
 },heroDelay);
}
document.addEventListener('visibilitychange',scheduleHero);

const revealedCards=new Set();
const cardRevealThreshold=.08;
const cardObserver=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
 let delay=0;
 for(const {target,intersectionRatio} of entries){
  if(intersectionRatio<cardRevealThreshold||!target.classList.contains('card-waiting'))continue;
  revealCard(target,delay);
  delay=Math.min(delay+45,90);
 }
},{threshold:cardRevealThreshold}):null;
function revealCard(card,delay){
 cardObserver?.unobserve(card);
 revealedCards.add(card.dataset.pollId);
 card.classList.remove('card-waiting');
 if(delay!==undefined){
  card.style.setProperty('--card-delay',delay+'ms');
  card.classList.add('card-entering');
 }
}
function observeCards(){
 cardObserver?.disconnect();
 if(!cardObserver||reducedMotion.matches)return;
 for(const card of app.querySelectorAll('.pollcard')){
  if(revealedCards.has(card.dataset.pollId))continue;
  card.classList.add('card-waiting');
  cardObserver.observe(card);
 }
}
app.addEventListener('focusin',event=>{
 const card=event.target.closest('.pollcard.card-waiting');
 if(card)revealCard(card);
});
reducedMotion.addEventListener('change',event=>{
 if(event.matches)app.querySelectorAll('.card-waiting').forEach(card=>revealCard(card));
});
function pollCard(p){
 return `<a class="pollcard" data-poll-id="${esc(p.id)}" href="/p/${p.id}">${cover(p.series,'cardart')}<div class="cardbody">${workLabel(p.series)}<h3>${p.spoiler?ico('lock',16)+' ':''}${esc(p.title)}</h3><div class="cardfoot">${stats(p)}<span class="openarrow">${ico('arrow',17)}</span></div></div></a>`;
}
function listingHref(series,sort){
 const params=new URLSearchParams();
 if(series && series!=='all')params.set('series',series);
 if(sort==='popular')params.set('sort','popular');
 return params.size?'/?'+params:'/';
}
function home(){
 const {searchParams}=new URL(location.href);
 const selected=work(searchParams.get('series'))?.id||'all';
 const sort=searchParams.get('sort');
 const visible=polls.filter(p=>selected==='all'||p.series===selected);
 if(sort==='popular')visible.sort((a,b)=>b.total-a.total);
 const createUrl=selected==='all'?'/new':'/new?series='+selected;
 document.querySelector('.make').href=createUrl;
 app.className='wrap';
 const options=[{id:'all',name:'전체 작품'},...works].map(({id,name})=>
  `<option value="${esc(id)}" ${id===selected?'selected':''}>${esc(name)}</option>`
 ).join('');
 const cards=visible.length?`<div class="grid">${visible.map(pollCard).join('')}</div>`:
  `<div class="empty-polls"><p>아직 올라온 질문이 없어요.</p><a class="primary" href="${createUrl}">첫 질문 만들기 ${ico('arrow',16)}</a></div>`;
 app.innerHTML=`<div id="feature">${hero(selected)}</div>
  <section id="poll-list" class="collection">
   <div class="sectionhead">
    <div class="heading"><span class="sectionicon">${ico('layers',21)}</span><h2>팬 투표</h2><span class="count">${visible.length}</span></div>
   </div>
   <div class="collection-filters">
    <label class="filter-control">
     <select id="poll-series" aria-label="작품 선택">${options}</select>${ico('next',15)}
    </label>
    <label class="filter-control">
     <select id="poll-sort" aria-label="질문 정렬"><option value="recent">최근 등록순</option><option value="popular" ${sort==='popular'?'selected':''}>투표 많은 순</option></select>${ico('next',15)}
    </label>
   </div>
   ${cards}
  </section>`;
 observeCards();
 scheduleHero();
}
app.addEventListener('change',event=>{
 const id=event.target.id;
 if(id!=='poll-series'&&id!=='poll-sort')return;
 const series=document.querySelector('#poll-series').value;
 const sort=document.querySelector('#poll-sort').value;
 const href=listingHref(series,sort);
 if(id==='poll-series'){
  slide=0;
  history.pushState(null,'',href);
 }
 else history.replaceState(null,'',href);
 home();
 document.getElementById(id).focus({preventScroll:true});
});
window.addEventListener('popstate',()=>{
 if(location.pathname==='/'&&document.querySelector('#poll-series')){
  slide=0;
  home();
 }
});
function topLink(id){return '<a class="back" href="/?series='+id+'">'+ico('back',15)+' '+esc(work(id).name)+' 질문 목록</a>';}
function reasonRows(o,i){
 const items=expanded.has(i)?o.reasons:o.reasons.slice(0,2);
 return items.map(r=>`<div class="reason"><span>${esc(r.reason)}</span>${r.mine?'':'<button class="subtle" data-act="report" data-subject="'+r.id+'" aria-label="이 이유 신고">'+ico('flag',13)+'</button>'}</div>`).join('')+(o.reasons.length>2?`<button class="txt" data-act="more" data-i="${i}" aria-expanded="${expanded.has(i)}">${expanded.has(i)?'접기':'이유 더 보기 ('+(o.reasons.length-2)+')'}</button>`:'');
}
function voteControls(p){
 if(!results&&!p.myVote){
  return `<div class="choices">${p.options.map((o,i)=>`<button class="choice" data-act="vote" data-i="${i}"><span class="radio"></span>${esc(o.label)}</button>`).join('')}</div><button class="vote-view-toggle" data-act="results">${ico('eye',16)} 결과만 보기</button>`;
 }
 return `<div class="subtitle"><h2 id="vote-results" tabindex="-1">투표 결과</h2>${!p.myVote?`<button class="vote-view-toggle" data-act="votemode">${ico('vote',16)} 나도 투표하기</button>`:''}</div>${!p.total?'<p class="hint">아직 첫 표를 기다리고 있어요.</p>':''}<div class="results">${p.options.map((o,i)=>{
  const pct=p.total?Math.round(o.n*100/p.total):0;
  return `<div class="result"><div class="resulttop"><strong>${esc(o.label)} ${p.myVote?.choice===i?'<small>내 선택</small>':''}</strong><span>${o.n}표 · <b>${pct}%</b></span></div><div class="track"><i style="width:${pct}%"></i></div></div>`;
 }).join('')}</div>`;
}
function reasonComposer(vote){
 if(!vote||vote.reason===null||(vote.reason&&!editingReason))return '';
 const editActions=editingReason?'<button type="button" class="txt muted" data-act="erase">이유 삭제</button><button type="button" class="txt" data-act="cancel-reason">취소</button>':'';
 return `<form id="reasonform"><label for="reason">내가 고른 이유 <small>선택</small></label><p class="hint" id="reason-visibility">남긴 이유는 누구나 볼 수 있어요.</p><textarea id="reason" required maxlength="80" rows="2" aria-describedby="reason-visibility" placeholder="왜 이 답을 골랐나요? (80자 이내)">${esc(vote.reason)}</textarea><div class="actions">${editActions}<button class="primary">${editingReason?'수정 저장':'한 줄 남기기'}</button></div></form>`;
}
function publicReasons(p){
 const groups=p.options.map((option,index)=>{
  if(!option.reasons.length)return '';
  return `<div class="result reason-group"><h3>${esc(option.label)}</h3><div class="reason-entries">${reasonRows(option,index)}</div></div>`;
 }).join('');
 if(!groups)return '';
 const edit=p.myVote?.reason&&!editingReason?'<button class="txt" data-act="edit-reason">내 이유 수정</button>':'';
 return `<section aria-labelledby="public-reasons"><div class="subtitle"><h2 id="public-reasons" tabindex="-1">선택한 이유</h2>${edit}</div><div class="results">${groups}</div></section>`;
}
function renderDetail(){
 const p=current;
 app.className='narrow';
 document.querySelector('.make').href='/new?series='+p.series;
 const ownerTools=p.owner?'<button class="txt muted" data-act="remove">내 질문 내리기</button>':'<button class="txt muted" data-act="report" data-subject="0">질문 신고</button>';
 const content=p.locked?`<div class="locked">${ico('lock',28)}<h1>스포일러가 포함된 질문이에요</h1><button class="primary" data-act="reveal">내용 보기</button></div>`:`<h1 tabindex="-1">${esc(p.title)}</h1><div class="detailstats">${stats(p,true)}</div>${voteControls(p)}${reasonComposer(p.myVote)}${publicReasons(p)}`;
 const other=polls.find(x=>x.id!==p.id&&x.series===p.series);
 app.innerHTML=`${topLink(p.series)}<article class="sheet">${cover(p.series,'detailart')}<div class="inner"><div class="between">${workLabel(p.series)}<button class="iconbtn" data-act="share" aria-label="질문 공유하기">${ico('share')}</button></div>${content}<div class="bottomtools">${ownerTools}<button class="txt" data-act="copy">링크 복사</button></div></div></article><div class="after"><a class="primary" href="/new?series=${p.series}">이 작품에 질문하기 ＋</a>${other?`<a class="nextpoll" href="/p/${other.id}"><small>같은 작품의 다른 질문</small><strong>${esc(other.title)} ${ico('arrow',16)}</strong></a>`:''}</div>`;
}
async function loadDetail(id){
 current=await api('/api/polls/'+id+(revealed?'?reveal=1':''));renderDetail();
}
const addOption=(n)=>`<div class="optionrow"><span>${n}</span><input required maxlength="50" aria-label="선택지 ${n}" placeholder="선택지 ${n}"><button type="button" data-act="drop" aria-label="선택지 ${n} 삭제">×</button></div>`;
function create(){
 app.className='narrow';
 const select=work(url.searchParams.get('series'))?.id||works[0].id;
 app.innerHTML=`${work(url.searchParams.get('series'))?topLink(select):'<a class="back" href="/">'+ico('back',15)+' 전체 질문 목록</a>'}<section class="sheet create"><div class="formhead"><span class="sectionicon">${ico('chat',22)}</span><h1>질문 만들기</h1></div><form id="newpoll"><label for="work">작품 검색</label><input id="work" required maxlength="100" autocomplete="off" placeholder="작품명이나 약칭으로 검색" aria-describedby="work-hint"><p class="hint workhint" id="work-hint" role="status"></p><div id="work-list" class="workresults"></div><label for="title">팬들에게 물어볼 질문</label><textarea id="title" required maxlength="100" rows="2" placeholder="이 작품에서 가장 궁금한 건 무엇인가요?"></textarea><label>선택지 <small>2~4개</small></label><div id="options">${addOption(1)+addOption(2)}</div><button class="addopt" data-act="add" type="button">＋ 선택지 추가</button><label class="spoiler"><input type="checkbox" id="spoiler"> 스포일러 포함</label><p class="hint">체크하면 질문과 답이 목록 및 공유 미리보기에서 가려져요.</p><button class="primary publish">투표 열기 ${ico('arrow',17)}</button></form><details class="catalog-credit"><summary>작품 데이터 출처</summary><a href="https://www.themoviedb.org"><img src="/tmdb.svg" width="65" alt="TMDB"></a><p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p><p>작품 정보와 표지 · AniList</p></details></section>`;syncOptions();
 const preset=work(url.searchParams.get('series'));
 if(preset?.catalogId)chooseWork(preset);else if(preset){document.querySelector('#work').value=preset.name;searchWorks();}else searchWorks();
}
let selectedWork=null,workResults=[],searchTimer,searchVersion=0;
const formatName={TV:'TV 시리즈',TV_SHORT:'단편 TV',MOVIE:'극장판',OVA:'OVA',ONA:'웹 애니',SPECIAL:'스페셜',MUSIC:'뮤직비디오'};
function drawWorks(items){
 workResults=items;
 document.querySelector('#work-list').innerHTML=items.map((item,index)=>{
  const info=[item.year,formatName[item.format]||item.format,item.original].filter(Boolean).join(' · ');
  const art=item.cover?`<img src="${esc(item.cover)}" alt="" loading="lazy">`:'';
  return `<button type="button" class="workresult" data-act="choosework" data-i="${index}"><span class="workthumb">${art}</span><span><strong>${esc(item.name)}</strong><small>${esc(info)}</small></span></button>`;
 }).join('');
}
function chooseWork(item){
 ++searchVersion;clearTimeout(searchTimer);
 selectedWork=item;
 const input=document.querySelector('#work');input.value=item.name;input.setCustomValidity('');
 drawWorks([]);
 const hint=document.querySelector('#work-hint');
 hint.innerHTML='선택한 작품 · <a target="_blank" rel="noopener noreferrer" href="https://anilist.co/anime/'+item.catalogId+'">AniList에서 보기 ↗</a>';
}
function searchWorks(){
 selectedWork=null;clearTimeout(searchTimer);
 const version=++searchVersion;
 const input=document.querySelector('#work'),hint=document.querySelector('#work-hint');
 const q=input.value.trim();
 const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
 const local=works.filter(w=>w.catalogId && normalize(w.name).includes(normalize(q))).slice(0,8);
 input.setCustomValidity('검색 결과에서 작품을 선택해 주세요.');
 drawWorks(local);
 if(!q){hint.textContent='등록된 작품을 고르거나 작품명을 검색하세요.';return;}
 hint.textContent='작품을 찾고 있어요…';
 searchTimer=setTimeout(async()=>{
  try{
   const {items}=await api('/api/anime?q='+encodeURIComponent(q));
   if(version!==searchVersion)return;
   const found=[...items,...local.filter(w=>!items.some(i=>i.catalogId===w.catalogId))];
   drawWorks(found);
   hint.textContent=found.length?'연도와 원제를 확인하고 작품을 선택하세요.':'결과가 없어요. 원제 또는 영문 제목으로도 검색해 보세요.';
  }catch(e){
   if(version===searchVersion)hint.textContent=e.message+(local.length?' 아래의 등록 작품은 선택할 수 있어요.':'');
  }
 },320);
}
app.addEventListener('input',event=>{if(event.target.id==='work')searchWorks();});
function syncOptions(){
 const rows=[...document.querySelectorAll('.optionrow')];
 rows.forEach((r,i)=>{r.firstElementChild.textContent=i+1;const input=r.querySelector('input');input.setAttribute('aria-label','선택지 '+(i+1));input.placeholder='선택지 '+(i+1);r.lastElementChild.disabled=rows.length<=2;r.lastElementChild.setAttribute('aria-label','선택지 '+(i+1)+' 삭제');});
 document.querySelector('.addopt').disabled=rows.length>=4;
}
let busy=false;
async function run(task){
 if(busy)return;busy=true;try{await task();}catch(e){toast(e.message);}finally{busy=false;}
}
async function sharePoll(button){
 const link=new URL('/p/'+current.id,location.origin).href;
 if(button.dataset.act==='share'&&navigator.share){
  try{await navigator.share({title:document.title,url:link});return;}
  catch(error){if(error.name==='AbortError')return;}
 }
 try{await navigator.clipboard.writeText(link);toast('링크를 복사했어요.');}
 catch{
  const dialog=document.querySelector('#share-link');
  const input=dialog.querySelector('input');
  input.value=link;
  dialog.addEventListener('close',()=>button.focus({preventScroll:true}),{once:true});
  dialog.showModal();
  input.select();
 }
}
const post=(action,data)=>api('/api/polls/'+current.id+'/'+action,data);
const confirmDialog=document.querySelector('#confirm-action');
const confirmError=confirmDialog.querySelector('.confirm-error');
const confirmButton=confirmDialog.querySelector('.confirm-submit');
const confirmButtons=[...confirmDialog.querySelectorAll('button')];
let confirmation;
let confirming=false;
function openConfirmation(trigger){
 const action=trigger.dataset.act;
 const subject=Number(trigger.dataset.subject||0);
 const remove=action==='remove';
 const reportHeading=subject?'이 이유를 신고할까요?':'이 질문을 신고할까요?';
 confirmation={action,subject,label:remove?'질문 내리기':'신고하기'};
 confirmDialog.querySelector('#confirm-heading').textContent=remove?'이 질문을 내릴까요?':reportHeading;
 confirmDialog.querySelector('#confirm-description').textContent=remove
  ?'질문 목록에서 사라지고, 공유한 링크로도 열 수 없어요.'
  :'운영자에게 신고를 보내 검토를 요청해요.';
 confirmError.textContent='';
 confirmButton.textContent=confirmation.label;
 confirmDialog.addEventListener('close',()=>trigger.focus(),{once:true});
 confirmDialog.showModal();
}
confirmDialog.addEventListener('cancel',event=>{
 if(confirming)event.preventDefault();
});
confirmDialog.addEventListener('submit',async event=>{
 if(event.submitter?.value!=='confirm')return;
 event.preventDefault();
 if(confirming)return;
 const {action,subject,label}=confirmation;
 confirming=true;
 confirmError.textContent='';
 confirmButtons.forEach(button=>{button.disabled=true;});
 confirmButton.textContent=action==='remove'?'내리는 중…':'신고하는 중…';
 try{
  await post(action,action==='report'?{subject}:{});
  if(action==='remove'){
   location.assign(listingHref(current.series));
   return;
  }
  confirmDialog.close();
  toast('신고를 접수했어요.');
 }catch(error){
  confirmError.textContent=error.message;
 }
 confirming=false;
 confirmButtons.forEach(button=>{button.disabled=false;});
 confirmButton.textContent=label;
 if(confirmDialog.open)confirmButton.focus();
});
app.addEventListener('click',e=>{
 const btn=e.target.closest('button[data-act]');if(!btn)return;
 const a=btn.dataset.act,i=Number(btn.dataset.i);
 if(a==='prev'||a==='next'){
  advanceHero(a==='prev'?-1:1,true);
  scheduleHero();
  return;
 }
 if(a==='choosework'){chooseWork(workResults[i]);document.querySelector('#title').focus();return;}
 if(a==='add'){document.querySelector('#options').insertAdjacentHTML('beforeend',addOption(document.querySelectorAll('.optionrow').length+1));syncOptions();document.querySelector('.optionrow:last-child input').focus();return;}
 if(a==='drop'){btn.closest('.optionrow').remove();syncOptions();return;}
 if(a==='more'){
  if(expanded.has(i))expanded.delete(i);else expanded.add(i);
  const entries=btn.closest('.reason-entries');
  entries.innerHTML=reasonRows(current.options[i],i);
  entries.querySelector('[data-act="more"]').focus({preventScroll:true});
  return;
 }
 if(a==='edit-reason'||a==='cancel-reason'){
  if(busy)return;
  editingReason=a==='edit-reason';
  renderDetail();
  document.querySelector(editingReason?'#reason':'[data-act="edit-reason"]').focus();
  return;
 }
 if(a==='results'||a==='votemode'){
  results=a==='results';
  renderDetail();
  document.querySelector(results?'#vote-results':'.choice')?.focus();
  return;
 }
 if(a==='remove'||a==='report'){
  if(!busy)openConfirmation(btn);
  return;
 }
 run(async()=>{
  if(a==='reveal'){
   revealed=true;
   await loadDetail(current.id);
   app.querySelector('h1')?.focus();
  }
  if(a==='vote'){
   await post('vote',{choice:i});
   await loadDetail(current.id);
   document.querySelector('#vote-results')?.focus();
  }
  if(a==='share'||a==='copy')await sharePoll(btn);
  if(a==='erase'){await post('reason',{reason:''});editingReason=false;await loadDetail(current.id);toast('이유를 삭제했어요.');}
 });
});
app.addEventListener('submit',e=>{
 e.preventDefault();run(async()=>{
  if(e.target.id==='reasonform'){
   const reason=document.querySelector('#reason').value.trim();
   if(!reason)throw Error('이유를 입력해 주세요.');
   await post('reason',{reason});
   editingReason=false;
   await loadDetail(current.id);
   document.querySelector('[data-act="edit-reason"]')?.focus({preventScroll:true});
   toast('이유를 저장했어요.');
  }
  if(e.target.id==='newpoll'){
   const options=[...document.querySelectorAll('.optionrow input')].map(x=>x.value.trim());
   if(new Set(options).size!==options.length)throw Error('선택지는 서로 다르게 입력해 주세요.');
   if(!selectedWork)throw Error('검색 결과에서 작품을 선택해 주세요.');
   const p=await api('/api/polls',{catalogId:selectedWork.catalogId,title:document.querySelector('#title').value,options,spoiler:document.querySelector('#spoiler').checked});
   location.assign('/p/'+p.id);
  }
 });
});
try{
 const id=url.pathname.startsWith('/p/')?url.pathname.split('/')[2]:null;
 const [data,poll]=await Promise.all([api('/api/polls'),id?api('/api/polls/'+id):null]);
 works=data.series;polls=data.polls;
 if(url.pathname==='/'){
  home();
  if(url.hash==='#poll-list')document.querySelector('#poll-list').scrollIntoView();
 }else if(url.pathname==='/new')create();
 else{current=poll;renderDetail();}
}catch(e){app.className='narrow';app.innerHTML='<h1>'+esc(e.message)+'</h1><a class="primary" href="/">목록으로</a>';}
finally{app.removeAttribute('aria-busy');}
