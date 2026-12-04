const specialSuffix = /(?:특별편|스페셜|OVA|OAD)\s*$/iu;
export const titleKey = name => name.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]/gu, '');

async function tmdb(path, params = {}) {
  const url = new URL('https://api.themoviedb.org/3/' + path);
  url.search = new URLSearchParams({ language: 'ko-KR', ...params });
  const response = await fetch(url, {
    headers: { Authorization: 'Bearer ' + process.env.TMDB_READ_ACCESS_TOKEN },
    signal: AbortSignal.timeout(3500)
  });
  if (response.status === 404) return {};
  if (!response.ok) throw new Error('TMDB 작품 검색을 완료하지 못했어요.');
  return response.json();
}

async function search(term) {
  const { results } = await tmdb('search/multi', { query: term, include_adult: 'false' });
  return results.filter(row =>
    ['movie', 'tv'].includes(row.media_type) && row.genre_ids?.includes(16) &&
    row.original_language === 'ja' && !row.adult
  ).slice(0, 5).map(row => ({
    id: row.id, type: row.media_type, native: row.original_name || row.original_title,
    name: row.name || row.title, year: Number((row.first_air_date || row.release_date || '').slice(0,4))
  })).filter(row => row.native && row.year && row.name);
}

export async function tmdbCandidates(term) {
  const base = term.replace(specialSuffix, '').trim();
  const special = Boolean(base && base !== term);
  const [direct, series] = await Promise.all([search(term), special ? search(base) : []]);
  const parent = (special ? series : direct).find(row =>
    row.type === 'tv' && titleKey(row.name).includes(titleKey(base || term))
  );
  return { direct, parent };
}

export async function seasonSpecials(id) {
  const season = await tmdb('tv/' + id + '/season/0', { language: 'ja-JP' });
  return season.episodes || [];
}

export function matchTmdb(row, media) {
  const formats = row.type === 'tv' ? ['TV','TV_SHORT','ONA'] : ['MOVIE','OVA','SPECIAL'];
  const native = titleKey(row.native);
  const matches = media.filter(m => formats.includes(m.format) && m.startDate?.year === row.year &&
    [m.title.native, m.title.romaji, m.title.english, ...m.synonyms].some(title =>
      title && titleKey(title.replace(/\s*[(（](?:TV|Movie)[)）]$/iu, '')) === native));
  return matches.length === 1 ? matches[0] : null;
}

export function matchSpecials(parent, relations, episodes) {
  const specials = relations.filter(({relationType,node}) =>
    ['SIDE_STORY','OTHER','SEQUEL','SPIN_OFF'].includes(relationType) &&
    ['SPECIAL','OVA'].includes(node.format) && node.episodes === 1 && node.isAdult === false &&
    node.type === 'ANIME' && node.countryOfOrigin === 'JP'
  ).map(edge => edge.node);
  const matched = [];
  for (const episode of episodes) {
    if (!episode.air_date) continue;
    const candidates = specials.filter(m => {
      const {year, month, day} = m.startDate || {};
      const date = [year, month, day].map(value => String(value).padStart(2,'0')).join('-');
      return date === episode.air_date && episode.name &&
        titleKey(m.title.native || '').includes(titleKey(episode.name));
    });
    if (candidates.length === 1) matched.push({ media: candidates[0], episode });
  }
  return matched.map(({ media, episode }) => ({
    media, name: parent.name + ' 특별편' + (matched.length > 1 ? ' · ' + episode.name : '')
  }));
}
