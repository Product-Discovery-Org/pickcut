import { readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const query = await readFile(new URL('./korean-titles.rq', import.meta.url), 'utf8');
const endpoint = new URL('https://query.wikidata.org/sparql');
endpoint.search = new URLSearchParams({ query, format: 'json' });
const response = await fetch(endpoint, {
  headers: { 'User-Agent': 'PickcutCatalog/0.1 (Korean anime title index)' },
  signal: AbortSignal.timeout(90_000)
});
if (!response.ok) throw new Error('Wikidata HTTP ' + response.status);

const byId = new Map();
for (const row of (await response.json()).results.bindings) {
  const id = Number(row.id.value);
  const title = row.name.value.trim();
  if (!Number.isSafeInteger(id) || id < 1 || !/[가-힣]/u.test(title)) continue;
  const entry = byId.get(id) ?? { title: [], adapted: [], alias: [] };
  entry[row.kind.value].push(title);
  byId.set(id, entry);
}
if (!byId.size) throw new Error('빈 색인으로 갱신할 수 없습니다.');
const rows = [...byId].sort(([a], [b]) => a - b).map(([id, names]) => {
  const preferred = names.title.sort()[0] || names.adapted.sort()[0] || null;
  const aliases = [...new Set([...names.title, ...names.alias, ...names.adapted])].sort()
    .filter(alias => alias !== preferred);
  return JSON.stringify([id, preferred, aliases]);
});
const file = new URL('../catalog/korean-titles.json', import.meta.url);
const temporary = new URL(file.href + '.' + randomUUID());
await writeFile(temporary, '[\n' + rows.join(',\n') + '\n]\n');
await rename(temporary, file);
console.log(byId.size + '개 작품의 한국어 검색 색인을 갱신했습니다.');
