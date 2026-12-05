import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';

const site='https://pickcut.click';

test('search discovery exposes only indexable pages',async t=>{
 const dataDir=mkdtempSync(join(tmpdir(),'pickcut-search-'));
 t.after(()=>rmSync(dataDir,{recursive:true,force:true}));
 process.env.PICKCUT_DATA=dataDir;
 delete process.env.TURSO_DATABASE_URL;
 delete process.env.TURSO_AUTH_TOKEN;
 delete process.env.VERCEL;

 const {default:serve}=await import('./server.mjs');
 const server=createServer(serve);
 await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const get=(path,options)=>fetch(`http://127.0.0.1:${server.address().port}${path}`,options);

 const robots=await get('/robots.txt');
 assert.equal(robots.status,200);
 assert.match(robots.headers.get('content-type'),/^text\/plain\b/);
 assert.equal(robots.headers.get('set-cookie'),null);
 assert.equal(await robots.text(),`User-agent: *\nAllow: /\nSitemap: ${site}/sitemap.xml\n`);

 const initial=await get('/sitemap.xml');
 assert.equal(initial.status,200);
 assert.ok((await initial.text()).includes(`<loc>${site}/p/breath</loc>`));
 const db=new DatabaseSync(join(dataDir,'pickcut.sqlite'));
 try {
  const insert=db.prepare('INSERT INTO polls(id,series,title,options,created,hidden,spoiler) VALUES(?,?,?,?,?,?,?)');
  for(const [id,hidden,spoiler] of [['visible-poll',0,0],['hidden-poll',1,0],['spoiler-poll',0,1]]){
   insert.run(id,'slayer',id,'["A","B"]',Date.now(),hidden,spoiler);
  }
 } finally {
  db.close();
 }

 const {rewrites}=JSON.parse(readFileSync(new URL('./vercel.json',import.meta.url),'utf8'));
 process.env.VERCEL='1';
 const sitemapRoute=rewrites.find(rule=>rule.source==='/sitemap.xml');
 const robotsRoute=rewrites.find(rule=>rule.source==='/robots.txt');
 assert.equal((await get(robotsRoute.destination,{method:'HEAD'})).status,200);
 const response=await get(sitemapRoute.destination);
 delete process.env.VERCEL;
 assert.equal(response.status,200);
 assert.match(response.headers.get('content-type'),/^application\/xml\b/);
 assert.equal(response.headers.get('set-cookie'),null);
 const xml=await response.text();
 assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));
 assert.ok(xml.endsWith('</urlset>\n'));
 const urls=[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match=>match[1]);
 assert.equal(urls[0],`${site}/`);
 assert.ok(urls.includes(`${site}/p/visible-poll`));
 for(const path of ['/new','/p/hidden-poll','/p/spoiler-poll']){
  assert.ok(!urls.includes(site+path));
 }

 for(const path of ['/','/p/visible-poll']){
  const response=await get(`${path}?utm_source=test`);
  assert.equal(response.status,200);
  const html=await response.text();
  assert.ok(html.includes(`<link rel="canonical" href="${site+path}">`));
  assert.ok(!html.includes('content="noindex"'));
 }
 for(const [path,status] of [['/new',200],['/p/spoiler-poll',200],['/p/hidden-poll',404],['/p/not-found',404]]){
  const response=await get(path);
  assert.equal(response.status,status);
  assert.ok((await response.text()).includes('<meta name="robots" content="noindex">'));
 }
});
