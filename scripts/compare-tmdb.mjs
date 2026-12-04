// Run from the project root: node --env-file-if-exists=data/tmdb.env scripts/compare-tmdb.mjs
// Count the intended edition; related films, remakes and later seasons do not qualify.
const cases = [
  ['바이올렛 에버가든 특별편', 101432, 'movie', null, 2018, 'ヴァイオレット・エヴァーガーデン きっと"愛"を知る日が来るのだろう'],
  ['케이온', 5680, 'tv', 42253, 2009],
  ['카구야 님은 고백받고 싶어', 101921, 'tv', 83121, 2019],
  ['울려라 유포니엄', 20912, 'tv', 62564, 2015],
  ['스파이 패밀리', 140960, 'tv', 120089, 2022],
  ['시원찮은 그녀를 위한 육성방법 피날레', 100675, 'movie', null, 2019, '冴えない彼女の育てかた Fine'],
  ['목소리의 형태', 20954, 'movie', 378064, 2016],
  ['리틀 위치 아카데미아', 21858, 'tv', 69293, 2017],
  ['너에게 닿기를', 6045, 'tv', 68854, 2009],
  ['울려라 유포니엄 앙상블 콘테스트', 150429, 'movie', 1108306, 2023],
  ['너의 이름은', 21519, 'movie', 372058, 2016],
  ['바이올렛 에버가든', 21827, 'tv', 75214, 2018]
];
const token = process.env.TMDB_READ_ACCESS_TOKEN?.trim();
const normalize = name => name.normalize('NFKC').replace(/[\p{P}\p{Z}]/gu, '').toLowerCase();
async function request(url, headers) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}
async function tmdb(path, search = {}) {
  const url = new URL('https://api.themoviedb.org/3/' + path);
  url.search = new URLSearchParams({ language: 'ko-KR', ...search });
  return request(url, { Authorization: 'Bearer ' + token });
}
if (token) await tmdb('authentication');
const rank = index => index < 0 ? '누락' : index + 1;
const rows = [];
for (const [term, animeId, type, tmdbId, year, native] of cases) {
  const row = { 검색어: term, AniList: animeId };
  const url = new URL('http://127.0.0.1:4387/api/anime');
  url.searchParams.set('q', term);
  try {
    const { items } = await request(url);
    row.픽컷순위 = rank(items.findIndex(item => item.catalogId === animeId));
  } catch (error) { row.픽컷순위 = '오류 ' + error.message; }
  if (token) {
    try {
      const { results } = await tmdb('search/multi', { query: term, include_adult: 'false' });
      row.TMDB순위 = rank(results.findIndex(item => {
        if (item.media_type !== type) return false;
        const date = item.first_air_date || item.release_date || '';
        if (Number(date.slice(0, 4)) !== year) return false;
        return tmdbId ? item.id === tmdbId : normalize(item.original_title || '') === normalize(native);
      }));
      // Retain the candidates for manual review if an alternate title prevents an exact match.
      if (row.TMDB순위 === '누락' && results.length) {
        row.TMDB후보 = results.slice(0, 5).map(i => [i.media_type, i.id, i.original_name || i.original_title || i.name].join('/')).join(', ');
      }
    } catch (error) { row.TMDB순위 = '오류 ' + error.message; }
  }
  rows.push(row);
}
console.table(rows);
if (token) {
  const { episodes } = await tmdb('tv/75214/season/0');
  console.log('바이올렛 에버가든 시즌 0 (직접 검색 결과와 별도)');
  console.table(episodes.map(e => ({ id: e.id, 회차: e.episode_number, 제목: e.name, 방영일: e.air_date })));
} else {
  console.log('TMDB 토큰 미설정. 픽컷 검색만 측정했습니다.');
}
