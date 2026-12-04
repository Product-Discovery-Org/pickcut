import test from 'node:test';
import assert from 'node:assert/strict';
import { getAnime, searchAnime } from './anime-catalog.mjs';

test('한국어 편성표에 원제가 없어도 TV판과 극장판을 서로 다른 ID로 찾는다', async t => {
  const series = { id: 21827, type: 'ANIME', countryOfOrigin: 'JP', isAdult: false,
    title: { english: 'Violet Evergarden' }, synonyms: [], format: 'TV', startDate: { year: 2018 } };
  const film = { ...series, id: 103047, format: 'MOVIE', startDate: { year: 2020 } };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (String(url).includes('anissia.net')) {
      return Response.json({ code: 'ok', data: { content: [{ subject: '바이올렛 에버가든', originalSubject: '' }] } });
    }
    const { variables } = JSON.parse(init.body);
    assert.ok(variables.ids.includes(series.id));
    const media = [film, series].filter(m => variables.ids.includes(m.id));
    return Response.json({ data: { matches: { media }, Page: { media: [series] } } });
  });
  for (const term of ['바이올렛 에버가든', '바이올렛에버가든', '바이올렛']) {
    const results = await searchAnime(term);
    assert.deepEqual(results.map(r => r.catalogId), [series.id, film.id]);
    assert.equal(results[0].name, '바이올렛 에버가든');
  }
  assert.equal((await getAnime(series.id)).name, '바이올렛 에버가든');
});

test('외부 작품 API 장애를 검색 결과 없음과 구분한다', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  await assert.rejects(searchAnime('하늘색테스트'), {status: 503});
});

test('TMDB 시즌 0과 연관 OVA가 일치할 때 특별편 ID로 작품을 선택한다', async t => {
  const { matchSpecials } = await import('./tmdb-catalog.mjs');
  const { mock } = t;
  const originalToken = process.env.TMDB_READ_ACCESS_TOKEN;
  process.env.TMDB_READ_ACCESS_TOKEN = 'local-test';
  t.after(() => {
    if (originalToken === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN;
    else process.env.TMDB_READ_ACCESS_TOKEN = originalToken;
  });
  const parent = {id: 610001, title: {native:'親作品'}, startDate:{year:2018}, format:'TV',
    type:'ANIME', countryOfOrigin:'JP', isAdult:false, synonyms:[]};
  const child = {...parent, id:610002, format:'OVA', episodes:1,
    title:{native:'親作品 夏の日'}, startDate:{year:2018,month:7,day:4}};
  const relation = {relationType:'SIDE_STORY',node:child};
  const tmdbParent = {id:400, media_type:'tv', name:'가상작품', original_name:'親作品',
    original_language:'ja',genre_ids:[16],first_air_date:'2018-01-11'};
  const episode = {name:'夏の日', air_date:'2018-07-04'};
  mock.method(globalThis,'fetch',async (url,init) => {
    const endpoint=new URL(url);
    if(endpoint.hostname==='api.anissia.net') return Response.json({code:'ok',data:{content:[]}});
    if(endpoint.hostname==='api.themoviedb.org'){
      assert.equal(init.headers.Authorization,'Bearer local-test');
      if(endpoint.pathname.endsWith('season/0'))return Response.json({episodes:[episode]});
      return Response.json({results:endpoint.searchParams.get('query')==='가상작품'?[tmdbParent]:[]});
    }
    const {variables}=JSON.parse(init.body);
    if(variables.id===parent.id)return Response.json({data:{Media:{relations:{edges:[relation]}}}});
    assert.equal(variables.q0,tmdbParent.original_name);
    return Response.json({data:{Page:{media:[]},p0:{media:[parent]}}});
  });
  const results=await searchAnime('가상작품 특별편');
  assert.deepEqual(results.map(r=>[r.catalogId,r.name]),[[child.id,'가상작품 특별편']]);
  assert.equal((await getAnime(child.id)).format,'OVA');
  for(const incorrect of [{...episode,air_date:'2019-07-04'},{...episode,name:'다른 작품'}]){
    assert.deepEqual(matchSpecials(tmdbParent,[relation],[incorrect]),[]);
  }
});

test('원제와 연도가 같은 실사판·후속작을 TMDB 애니메이션으로 연결하지 않는다', async () => {
  const { matchTmdb }=await import('./tmdb-catalog.mjs');
  const row={type:'tv',native:'君に届け',year:2009};
  const first={id:6045,format:'TV',title:{native:'君に届け'},synonyms:[],startDate:{year:2009}};
  const film={...first,format:'MOVIE'}, sequel={...first,startDate:{year:2024}};
  assert.equal(matchTmdb(row,[film,sequel,first]),first);
  assert.equal(matchTmdb(row,[film,sequel]),null);
  assert.equal(matchTmdb(row,[first,{...first,id:1}]),null);
});

test('재시작 후 같은 검색어와 작품 ID를 디스크 캐시에서 복구한다', async t => {
  const { DatabaseSync }=await import('node:sqlite');
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const first=await import('./anime-catalog.mjs?initial');
  first.useCatalogCache(db);
  const media={id:12345,title:{english:'Cache Fixture'},format:'TV',type:'ANIME',countryOfOrigin:'JP',isAdult:false,synonyms:[]};
  t.mock.method(globalThis,'fetch',async()=>Response.json({data:{Page:{media:[media]}}}));
  const results=await first.searchAnime('Cache Fixture');
  const second=await import('./anime-catalog.mjs?restarted');
  second.useCatalogCache(db);
  t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected request')});
  assert.deepEqual((await second.searchAnime('Cache Fixture')).map(r=>r.catalogId),[12345]);
  assert.equal((await second.getAnime(12345)).name,results[0].name);
});
