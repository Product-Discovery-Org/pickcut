import { tmdbCandidates, matchTmdb, matchSpecials, seasonSpecials } from './tmdb-catalog.mjs';
import koreanTitles from './catalog/korean-titles.json' with { type: 'json' };
import { CLUB_TITLE } from './seed.mjs';
export const keyOf = text => text.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
export const anchors = [
 {id:191656,name:'학생회에도 구멍은 있다!',aliases:['학생회에도 구멍은 있다','학생회에도 빈틈이 있다','학생회에도 빈틈은 있다'],search:'Seitokai ni mo Ana wa Aru!'},
 {id:16498,name:'진격의 거인',aliases:['진격거','Attack on Titan','Shingeki no Kyojin','AoT'],search:'Shingeki no Kyojin'},
 {id:101922,name:'귀멸의 칼날',aliases:['귀칼','Demon Slayer'],search:'Kimetsu no Yaiba',local:'slayer'},
 {id:154587,name:'장송의 프리렌',aliases:['프리렌','Frieren'],search:'Sousou no Frieren',local:'frieren'},
 {id:14813,name:CLUB_TITLE,aliases:['내청코','역내청','역시 내 청춘 러브코메디는 잘못됐다','내 청춘 러브코미디는 잘못되었다','Oregairu'],search:'Yahari Ore no Seishun Love Come wa Machigatteiru',local:'club'},
 {id:21,name:'원피스',aliases:['One Piece'],search:'ONE PIECE'},
 {id:20464,name:'하이큐!!',aliases:['하이큐','Haikyuu'],search:'Haikyuu!!'},
 {id:20,name:'나루토',aliases:['Naruto'],search:'Naruto'}
];
const byId = new Map(anchors.map(a=>[a.id,a]));
const byName = new Map(anchors.flatMap(a=>[a.name,...a.aliases].map(n=>[keyOf(n),a])));
const indexedTitles = new Map(koreanTitles.map(([id, title, aliases]) => [id, {
 name: title,
 keys: [...new Set([title, ...aliases].filter(Boolean).map(keyOf))]
}]));

// Keep exact titles ahead of related seasons or films, including when spaces differ.
function koreanCandidates(key) {
 const ranked = [];
 if (!/[가-힣]/u.test(key)) return ranked;
 for (const [id, entry] of indexedTitles) {
  let rank = Infinity;
  for (const title of entry.keys) {
   if (title === key) rank = 0;
   else if (title.startsWith(key)) rank = Math.min(rank, 1);
   else if (title.includes(key)) rank = Math.min(rank, 2);
  }
  if (Number.isFinite(rank)) ranked.push({ id, rank });
 }
 return ranked.sort((a,b) => a.rank - b.rank);
}
const fields = 'id type countryOfOrigin isAdult title{native romaji english} synonyms coverImage{large} format startDate{year}';
const directPages = `
 Page(perPage:12){media(search:$q,type:ANIME,isAdult:false,countryOfOrigin:"JP",sort:SEARCH_MATCH){${fields}}}
 matches: Page(perPage:50) @include(if:$supplement){media(id_in:$ids,type:ANIME,isAdult:false,countryOfOrigin:"JP",sort:POPULARITY_DESC){${fields}}}
`;
const cache = new Map();
let storedCache;

export function useCatalogCache(db) {
 db.exec('CREATE TABLE IF NOT EXISTS catalog_cache(key TEXT PRIMARY KEY,payload TEXT NOT NULL,expires INTEGER NOT NULL)');
 db.prepare('DELETE FROM catalog_cache WHERE expires<=?').run(Date.now());
 storedCache={
  read:db.prepare('SELECT payload, expires FROM catalog_cache WHERE key=? AND expires>?'),
  write:db.prepare('INSERT OR REPLACE INTO catalog_cache VALUES(?,?,?)'),
  prune:db.prepare('DELETE FROM catalog_cache WHERE key IN (SELECT key FROM catalog_cache ORDER BY expires DESC LIMIT -1 OFFSET 3000)')
 };
}

function cached(key){
 const entry=cache.get(key);
 if(entry && entry.until>Date.now())return entry.value;
 const row=storedCache?.read.get(String(key),Date.now());
 if(row)return JSON.parse(row.payload);
}
let writes=0;
function remember(key,value){
 if(cache.size>=600)cache.delete(cache.keys().next().value);
 const until=Date.now()+(Array.isArray(value) && !value.length ? 15*60_000 : 6*3600_000);
 cache.set(key,{value,until});
 if(storedCache){
  storedCache.write.run(String(key),JSON.stringify(value),until);
  if(++writes%100===0)storedCache.prune.run();
 }
 return value;
}
let retryAfter=0;
async function query(document,variables){
 const unavailable=()=>Object.assign(Error('작품 목록에 연결할 수 없어요. 잠시 후 다시 검색해 주세요.'),{status:503});
 if(Date.now()<retryAfter)throw unavailable();
 let response;
 try{
  response=await fetch('https://graphql.anilist.co',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({query:document,variables}),signal:AbortSignal.timeout(6000)});
  if(response.status===429)retryAfter=Date.now()+1000*(Number(response.headers.get('Retry-After'))||60);
  if(response.status===404)return {};
  if(!response.ok)throw unavailable();
  const payload=await response.json();
  if(payload.errors?.length)throw unavailable();
  return payload.data;
 }catch{throw unavailable();}
}
function record(m, koreanTitle){
 if(!m||m.type!=='ANIME'||m.isAdult!==false||m.countryOfOrigin!=='JP')return null;
 const name=byId.get(m.id)?.name||koreanTitle||indexedTitles.get(m.id)?.name||cached(m.id)?.localizedName||m.synonyms.find(s=>/[가-힣]/u.test(s))||m.title.english||m.title.romaji||m.title.native;
 return remember(m.id,{catalogId:m.id,name,localizedName:koreanTitle||cached(m.id)?.localizedName,original:m.title.native||m.title.romaji,year:m.startDate?.year,format:m.format,cover:m.coverImage?.large||null});
}
// Match localized schedule entries to AniList only when the original title and year agree.
async function scheduleCandidates(term){
 const url=new URL('https://api.anissia.net/anime/list/0');
 url.searchParams.set('q',term);
 const response=await fetch(url,{signal:AbortSignal.timeout(3000)});
 if(!response.ok)throw Error('편성표를 불러올 수 없어요.');
 const payload=await response.json();
 if(payload.code!=='ok'||!Array.isArray(payload.data?.content))throw Error('편성표를 불러올 수 없어요.');
 return payload.data.content.filter(row=>row.originalSubject && row.startDate &&
  keyOf(row.subject).includes(keyOf(term))).slice(0,5);
}

async function catalogPages(variables,titles) {
 const media = new Map(titles.map(t => [t, cached('native:'+t)]));
 const missing = [...media].filter(([,value])=>!value).map(([t])=>t);
 const args=['$q:String!', '$ids:[Int!]!', '$supplement:Boolean!'], pages=[directPages];
 missing.forEach((title,i)=>{
  variables['q'+i]=title;
  args.push('$q'+i+':String!');
  pages.push(`p${i}:Page(perPage:5){media(search:$q${i},type:ANIME,isAdult:false,countryOfOrigin:"JP",sort:SEARCH_MATCH){${fields} externalLinks{site url}}}`);
 });
 let data;
 try{
  data=await query(`query(${args.join(',')}){${pages.join(' ')}}`,variables);
 }catch(error){
  const saved=variables.ids.map(cached).filter(Boolean);
  if(!saved.length && ![...media.values()].some(results=>results?.length))throw error;
  for(const title of missing)media.set(title,[]);
  return {data:{},media,saved,partial:true};
 }
 missing.forEach((t,i)=>media.set(t,remember('native:'+t,data['p'+i]?.media || [])));
 return {data,media};
}

function matchSchedule(row,media) {
 const native=keyOf(row.originalSubject);
 const matches=media.filter(m=>{
  if(!m.title.native || m.startDate?.year!==Number(row.startDate.slice(0,4)))return false;
  const title=keyOf(m.title.native);
  if(title===native)return true;
  const official=row.website?.replace(/\/+$/u,'');
  return title.startsWith(native) && official && m.externalLinks?.some(link=>
    link.site==='Official Site' && link.url.replace(/\/+$/u,'')===official);
 });
 return matches.length===1 ? record(matches[0],row.subject) : null;
}

async function relatedSpecials(parent,anime) {
 const key='specials:'+anime.id;
 const known=cached(key);
 if(known)return known;
 const episodes=await seasonSpecials(parent.id);
 if(!episodes.length)return remember(key,[]);
 const document=`query($id:Int!){Media(id:$id,type:ANIME){relations{edges{relationType node{${fields} episodes startDate{month day}}}}}}`;
 const data=await query(document,{id:anime.id});
 return remember(key,matchSpecials(parent,data.Media?.relations?.edges || [],episodes));
}

async function lookup(input,variables,useKorean) {
 const useTmdb=useKorean && Boolean(process.env.TMDB_READ_ACCESS_TOKEN?.trim());
 const [schedule,tmdb]=await Promise.allSettled([useKorean?scheduleCandidates(input):[],useTmdb?tmdbCandidates(input):null]);
 const rows=schedule.value || [];
 const {direct=[],parent}=tmdb.value || {};
 const titles=[...rows.map(r=>r.originalSubject),...direct.map(r=>r.native)];
 if(parent)titles.push(parent.native);
 const {media,data,saved=[],partial=false}=await catalogPages(variables,[...new Set(titles)]);
 const items=rows.map(row=>matchSchedule(row,media.get(row.originalSubject))).filter(Boolean);
 let firstTmdbId;
 for(const row of direct){
  const anime=matchTmdb(row,media.get(row.native));
  if(anime){
   items.push(record(anime,row.name));
   if(row===direct[0])firstTmdbId=anime.id;
  }
 }
 let incomplete=partial||schedule.status==='rejected'||tmdb.status==='rejected';
 const anime=parent && matchTmdb(parent,media.get(parent.native));
 if(anime){
  try{
   for(const special of await relatedSpecials(parent,anime))items.push(record(special.media,special.name));
  }catch{incomplete=true;}
 }
 return {data,localized:[...saved,...items.filter(Boolean)],firstTmdbId,incomplete};
}
async function performSearch(input,cacheKey){
 const key=keyOf(input),anchor=byName.get(key);
 const known=cached(cacheKey);
 if(known)return known;
 // Keep upstream matches for the typed query and supplement incomplete Korean titles by ID.
 const matches=anchor ? [anchor] : anchors.filter(a=>
  [a.name,...a.aliases].some(name=>keyOf(name).includes(key))
 );
 const candidates=koreanCandidates(key);
 const rank=new Map(candidates.map(({id,rank})=>[id,rank]));
 if(anchor)rank.set(anchor.id,-1);
 const ids=[...new Set([...matches.map(a=>a.id),...rank.keys()])].slice(0,50);
 const useKorean=!anchor && /[가-힣]/u.test(input) && key.length>=2;
 const {data,localized,firstTmdbId,incomplete}=await lookup(input,{q:anchor?.search||input,ids,supplement:ids.length>0},useKorean);
 if(firstTmdbId && !anchor)rank.set(firstTmdbId,-0.5);
 const entries=[...(data.matches?.media||[]),...(data.Page?.media||[])].map(m=>record(m)).filter(Boolean);
 const items=[...new Map([...entries,...localized].map(e=>[e.catalogId,e])).values()];
 items.sort((a,b)=>(rank.get(a.catalogId)??3)-(rank.get(b.catalogId)??3));
 if(incomplete){
  if(!items.length)throw Object.assign(Error('작품 검색을 완료하지 못했어요. 잠시 후 다시 검색해 주세요.'),{status:503});
  return items;
 }
 return remember(cacheKey,items);
}
// One search shared by simultaneous requests for the same spelling.
const pending=new Map();
export function searchAnime(input){
 const spelling=input.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
 const key=(process.env.TMDB_READ_ACCESS_TOKEN?.trim()?'search:tmdb:':'q:')+spelling;
 if(!pending.has(key))pending.set(key,performSearch(input,key).finally(()=>pending.delete(key)));
 return pending.get(key);
}
export async function getAnime(id){
 if(!Number.isSafeInteger(id)||id<=0||id>2147483647)return null;
 return cached(id)||record((await query(`query($id:Int!){Media(id:$id,type:ANIME,isAdult:false,countryOfOrigin:"JP"){${fields}}}`,{id})).Media);
}
