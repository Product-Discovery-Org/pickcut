import http from 'node:http';
import {randomUUID,createHash} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {searchAnime,getAnime} from './anime-catalog.mjs';
import {openDatabase,statement} from './database.mjs';
import {series} from './seed.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.PICKCUT_DATA || join(root,'data');
let connection;
function database(){
 if(!connection)connection=openDatabase(dataDir).catch(error=>{connection=undefined;throw error;});
 return connection;
}
async function rows(sql,...args){
 return (await (await database()).execute(statement(sql,...args))).rows;
}
async function first(sql,...args){
 return (await rows(sql,...args))[0];
}
async function run(sql,...args){
 return (await database()).execute(statement(sql,...args));
}
async function batch(statements){
 return (await database()).batch(statements,'write');
}
const linkedWork=id=>first('SELECT work_id AS id,cover FROM catalog_works WHERE catalog_id=?',id);

async function moderation(){
 if(process.argv[2]==='reports'){
  console.table(await rows('SELECT id,poll,subject FROM reports WHERE done=0'));
  return;
 }
 const report=await first('SELECT * FROM reports WHERE id=?',Number(process.argv[3]));
 if(!report)throw Error('신고 번호를 확인하세요.');
 const hide=report.subject
  ? statement('UPDATE votes SET hidden=1 WHERE id=? AND poll=?',report.subject,report.poll)
  : statement('UPDATE polls SET hidden=1 WHERE id=?',report.poll);
 await batch([hide,statement('UPDATE reports SET done=1 WHERE poll=? AND subject=?',report.poll,report.subject)]);
}
const template=readFileSync(new URL('./index.template.html',import.meta.url),'utf8');
const safe=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const publicSite=new URL('https://pickcut.click');
const sitemapUrl=new URL('/sitemap.xml',publicSite).href;
const siteDescription='가입 없이 투표하고, 고른 이유를 한 줄로 나눠요.';
const homeIntro=`<section class="landing-intro" aria-labelledby="site-intro">
  <h1 id="site-intro">같은 애니, <span>다른 한 표.</span></h1>
  <p>${siteDescription}</p>
</section>`;
const err=(status,msg)=>Object.assign(Error(msg),{status});
const json=(res,data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
const cardSql=`SELECT p.*, (SELECT count(*) FROM votes WHERE poll=p.id) AS total,
(SELECT count(*) FROM votes WHERE poll=p.id AND reason!='' AND hidden=0) AS reasons FROM polls p WHERE p.hidden=0`;
function card(p){
 return {id:p.id,series:p.series,title:p.spoiler?'스포일러 포함 질문':p.title,spoiler:!!p.spoiler,total:p.total,reasons:p.reasons};
}
async function body(req){
 if(req.body && typeof req.body==='object' && !Buffer.isBuffer(req.body)){
  if(Array.isArray(req.body)||Buffer.byteLength(JSON.stringify(req.body))>12000)throw err(400,'입력을 확인해 주세요.');
  return req.body;
 }
 let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>12000)throw err(413,'입력이 너무 길어요.');}
 try{const value=JSON.parse(raw);if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value;}catch{throw err(400,'입력을 확인해 주세요.');}
}
const bounded=(s,max)=>typeof s==='string'&&s.trim()&&[...s.trim()].length<=max;
function identity(req,res){
 let token=(req.headers.cookie||'').match(/(?:^|; )pickcut=([a-f0-9-]{36})(?:;|$)/)?.[1];
 if(!token){token=randomUUID();res.setHeader('Set-Cookie','pickcut='+token+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000'+(process.env.VERCEL || process.env.PICKCUT_HTTPS==='1'?'; Secure':''));}
 return createHash('sha256').update(token).digest('hex');
}
async function detail(p,visitor,reveal){
 const base={...card(p),owner:p.owner===visitor};
 if(p.spoiler&&!reveal)return {...base,locked:true};
 const [votes,reasons,myVote]=await Promise.all([
  rows('SELECT choice,COUNT(*) AS n FROM votes WHERE poll=? GROUP BY choice',p.id),
  rows("SELECT id,choice,reason,visitor=? AS mine FROM votes WHERE poll=? AND reason!='' AND hidden=0 ORDER BY updated DESC,id DESC",visitor,p.id),
  first('SELECT choice,CASE WHEN hidden=0 THEN reason ELSE NULL END AS reason FROM votes WHERE poll=? AND visitor=?',p.id,visitor)
 ]);
 return {...base,title:p.title,options:JSON.parse(p.options).map((label,i)=>({label,n:votes.find(v=>v.choice===i)?.n||0,reasons:reasons.filter(r=>r.choice===i)})),myVote:myVote||null};
}
const workArt=suffix=>new Map(
 series.map(({id})=>[id,'/art/'+id+suffix+'.webp']).filter(([,file])=>existsSync(join(root,'public',file)))
);
const coverById=workArt('');
const cardCoverById=workArt('-card');
const shareArtById = new Map(series.map(({id})=>[id,'/social/'+id+'.jpg']).filter(([,file])=>existsSync(join(root,'public',file))));
const files = {
 '/app.js':'application/javascript', '/style.css':'text/css', '/logo.svg':'image/svg+xml', '/tmdb.svg':'image/svg+xml',
 ...Object.fromEntries([...coverById.values(),...cardCoverById.values()].map(file=>[file,'image/webp'])),
 ...Object.fromEntries([...shareArtById.values()].map(file=>[file,'image/jpeg']))
};
const visibleWorks = `SELECT id,name,c.catalog_id AS catalogId,c.cover AS remoteCover FROM works LEFT JOIN catalog_works c ON c.work_id=works.id
 WHERE id IN (SELECT series FROM polls WHERE hidden=0) OR id IN (${series.map(()=>'?').join(',')})
 ORDER BY works.rowid`;
async function listWorks(){
 return (await rows(visibleWorks,...series.map(entry=>entry.id))).map(entry=>({
  ...entry,
  en:series.find(s=>s.id===entry.id)?.en,
  cover:coverById.get(entry.id)??entry.remoteCover??null,
  cardCover:cardCoverById.get(entry.id)
 }));
}
async function sitemap(){
 // Sitemap protocol allows 50,000 URLs, including the home page.
 const polls=await rows('SELECT id FROM polls WHERE hidden=0 AND spoiler=0 ORDER BY created DESC,id LIMIT 49999');
 const urls=[publicSite.href,...polls.map(({id})=>new URL('/p/'+encodeURIComponent(id),publicSite).href)];
 return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(url=>`  <url><loc>${safe(url)}</loc></url>`).join('\n')}\n</urlset>\n`;
}
async function handle(req,res){
 const u=new URL(req.url,'http://localhost');
 const path=process.env.VERCEL && u.pathname==='/api/pickcut' ? u.searchParams.get('pickcutRoute') || u.pathname : u.pathname;
 const method=req.method;
 res.setHeader('X-Content-Type-Options','nosniff');
 if(files[path]&&method==='GET'){res.writeHead(200,{'Content-Type':files[path]});res.end(readFileSync(join(root,'public',path)));return;}
 if((method==='GET'||method==='HEAD')&&(path==='/robots.txt'||path==='/sitemap.xml')){
  const robots=path==='/robots.txt';
  const content=robots?`User-agent: *\nAllow: /\nSitemap: ${sitemapUrl}\n`:await sitemap();
  res.writeHead(200,{'Content-Type':`${robots?'text/plain':'application/xml'}; charset=utf-8`,'Cache-Control':'no-store'});
  return res.end(method==='HEAD'?undefined:content);
 }
 const visitor=identity(req,res);
 if(method!=='GET' && (req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin && new URL(req.headers.origin).host!==req.headers.host)))throw err(403,'이 페이지에서 다시 시도해 주세요.');
 if(method==='GET'&&path==='/api/anime'){
  const q=(u.searchParams.get('q')||'').trim();
  if(!bounded(q,100))throw err(400,'작품명을 입력해 주세요.');
  return json(res,{items:await searchAnime(q)});
 }
 if(method==='GET'&&path==='/api/polls'){
  const [works,polls]=await Promise.all([listWorks(),rows(cardSql+' ORDER BY p.created DESC,p.id')]);
  return json(res,{series:works,polls:polls.map(card)});
 }
 if(method==='POST'&&path==='/api/polls'){
  const b=await body(req);
  if(!bounded(b.title,100)||!Array.isArray(b.options)||b.options.length<2||b.options.length>4||!b.options.every(s=>bounded(s,50))||new Set(b.options.map(s=>s.trim())).size!==b.options.length)throw err(400,'질문과 서로 다른 선택지 2~4개를 확인해 주세요.');
  const now=Date.now();
  if((await first('SELECT count(*) AS n FROM polls WHERE owner=? AND created>?',visitor,now-3600000)).n>=6)throw err(429,'한 시간에 질문 6개까지 열 수 있어요.');
  const catalogId=b.catalogId;
  if(!Number.isSafeInteger(catalogId)||catalogId<=0)throw err(400,'검색 결과에서 작품을 선택해 주세요.');
  const existing=await linkedWork(catalogId);
  const needsMetadata=!existing || (!existing.cover && !coverById.get(existing.id));
  const anime=needsMetadata ? await getAnime(catalogId) : null;
  if(!existing&&!anime)throw err(400,'카탈로그에서 작품을 찾을 수 없어요.');
  const id=randomUUID();
  const newWork='al-'+catalogId;
  const saveWork=anime?[
   statement('INSERT OR IGNORE INTO works(id,name,name_key) SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM catalog_works WHERE catalog_id=?)',
    newWork,anime.name,'anilist-id:'+catalogId,catalogId),
   statement('INSERT OR IGNORE INTO catalog_works(catalog_id,work_id,cover) SELECT ?,id,? FROM works WHERE id=?',
    catalogId,anime.cover,newWork),
   statement('UPDATE catalog_works SET cover=? WHERE catalog_id=? AND cover IS NULL AND ? IS NOT NULL',anime.cover,catalogId,anime.cover)
  ]:[];
  const results=await batch([...saveWork,statement(
   `INSERT INTO polls(id,series,title,options,spoiler,owner,created)
    SELECT ?,work_id,?,?,?,?,? FROM catalog_works WHERE catalog_id=?
    AND (SELECT count(*) FROM polls WHERE owner=? AND created>?)<6`,
   id,b.title.trim(),JSON.stringify(b.options.map(s=>s.trim())),b.spoiler===true?1:0,visitor,now,catalogId,visitor,now-3600000
  )]);
  if(!results.at(-1).rowsAffected)throw err(429,'한 시간에 질문 6개까지 열 수 있어요.');
  return json(res,{id},201);
 }
 const match=path.match(/^\/api\/polls\/([a-z0-9-]+)(?:\/(vote|reason|report|remove))?$/);
 if(match){
  const [,id,action]=match,p=await first(cardSql+' AND p.id=?',id);
  if(!p)throw err(404,'찾을 수 없는 질문이에요.');
  if(method==='GET'&&!action){
   await run('INSERT OR IGNORE INTO visits VALUES(?,?)',id,visitor);return json(res,await detail(p,visitor,u.searchParams.get('reveal')==='1'));
  }
  if(method==='POST'&&action){
   const b=await body(req);
   if(action==='vote'){
    if(!Number.isInteger(b.choice)||b.choice<0||b.choice>=JSON.parse(p.options).length)throw err(400,'선택지를 확인해 주세요.');
    await run('INSERT OR IGNORE INTO votes(poll,visitor,choice) VALUES(?,?,?)',id,visitor,b.choice);
   }else if(action==='reason'){
    if(typeof b.reason!=='string'||[...b.reason.trim()].length>80)throw err(400,'이유는 80자까지 쓸 수 있어요.');
    if(!(await run('UPDATE votes SET reason=?,updated=? WHERE poll=? AND visitor=? AND hidden=0',b.reason.trim(),Date.now(),id,visitor)).rowsAffected)throw err(403,'이유를 저장할 수 없어요. 투표 상태를 확인해 주세요.');
   }else if(action==='remove'){
    if(p.owner!==visitor)throw err(403,'작성한 브라우저에서만 내릴 수 있어요.');
    await run('UPDATE polls SET hidden=1 WHERE id=?',id);
   }else{
    const target=b.subject??0;
    if(!Number.isSafeInteger(target)||target<0||(target&&!await first("SELECT id FROM votes WHERE id=? AND poll=? AND reason!='' AND hidden=0",target,id)))throw err(400,'신고 대상을 확인해 주세요.');
    await run('INSERT OR IGNORE INTO reports(poll,subject,visitor) VALUES(?,?,?)',id,target,visitor);
   }
   return json(res,{ok:true});
  }
 }
 if(method==='GET'&&(path==='/'||path==='/new'||/^\/p\/[a-z0-9-]+$/.test(path))){
  const p=path.startsWith('/p/')?await first(cardSql+' AND p.id=?',path.slice(3)):null;
  const work=p?await first('SELECT name,cover FROM works LEFT JOIN catalog_works ON work_id=works.id WHERE works.id=?',p.series):null;
  const title=p?`${p.spoiler?'스포일러 포함 질문':p.title} · ${work.name} | 픽컷`:path==='/new'?'질문 만들기 | 픽컷':'픽컷 · 애니 팬 투표';
  const description=p?.spoiler?'스포일러가 포함된 팬 투표예요. 페이지에서 내용을 열어 확인할 수 있어요.':siteDescription;
  const shareArt=shareArtById.get(p?.series ?? (path==='/'?'slayer':null));
  const cover=shareArt ?? (p?(coverById.get(p.series)??work.cover):null);
  const image=cover?`<meta property="og:image" content="${safe(new URL(cover,publicSite).href)}">`:'';
  const imageDetails=shareArt?`
  <meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="같은 애니, 다른 한 표. 픽컷">`:'';
  const publicUrl=safe(new URL(path,publicSite).href);
  const fields={
   TITLE:safe(title),
   DESCRIPTION:safe(description),
   PUBLIC_URL:publicUrl,
   SEARCH_META:path==='/'||(p&&!p.spoiler)
    ? `<link rel="canonical" href="${publicUrl}">`
    : '<meta name="robots" content="noindex">',
   PREVIEW_IMAGE:image+imageDetails,
   INTRO:path==='/'?homeIntro:''
  };
  res.writeHead(path.startsWith('/p/')&&!p?404:200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
  res.end(template.replace(/__(\w+)__/g,(_,key)=>fields[key]??''));return;
 }
 throw err(404,'페이지를 찾을 수 없어요.');
}
export default function serve(req,res){
 return handle(req,res).catch(error=>{
  if(!error.status)console.error(error);
  json(res,{error:error.status?error.message:'잠시 후 다시 시도해 주세요.'},error.status||500);
 });
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 if(['reports','hide'].includes(process.argv[2]))await moderation();
 else http.createServer(serve).listen(Number(process.env.PORT||4387),process.env.HOST||'127.0.0.1',()=>console.log('픽컷 서버 준비 완료'));
}
