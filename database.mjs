import { createClient } from '@libsql/client';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { anchors, keyOf, useCatalogCache } from './anime-catalog.mjs';
import { seed, series } from './seed.mjs';

const schema = [
  'CREATE TABLE IF NOT EXISTS works(id TEXT PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE)',
  'CREATE TABLE IF NOT EXISTS polls(id TEXT PRIMARY KEY, series TEXT NOT NULL,title TEXT NOT NULL,options TEXT NOT NULL,spoiler INTEGER DEFAULT 0,owner TEXT,created INTEGER NOT NULL,hidden INTEGER DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS catalog_works(catalog_id INTEGER PRIMARY KEY, work_id TEXT NOT NULL UNIQUE REFERENCES works(id), cover TEXT)',
  "CREATE TABLE IF NOT EXISTS votes(id INTEGER PRIMARY KEY,poll TEXT REFERENCES polls(id),visitor TEXT,choice INTEGER,reason TEXT DEFAULT '',updated INTEGER DEFAULT 0,hidden INTEGER DEFAULT 0,UNIQUE(poll,visitor))",
  'CREATE TABLE IF NOT EXISTS visits(poll TEXT REFERENCES polls(id), visitor TEXT,PRIMARY KEY(poll,visitor))',
  'CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY,poll TEXT REFERENCES polls(id),subject INTEGER,visitor TEXT,done INTEGER DEFAULT 0,UNIQUE(poll,subject,visitor))',
  'CREATE INDEX IF NOT EXISTS polls_owner_created ON polls(owner,created)'
];

export function statement(sql,...args) {
  return {sql,args};
}

export async function openDatabase(dataDir) {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  const authToken = process.env.TURSO_AUTH_TOKEN?.trim();
  if ((url || process.env.VERCEL) && (!url || !authToken)) {
    throw new Error('Turso production storage is not configured.');
  }

  if (!url) {
    mkdirSync(dataDir,{recursive:true});
    useCatalogCache(new DatabaseSync(join(dataDir,'pickcut.sqlite')));
  }
  const db = createClient({url:url || pathToFileURL(join(dataDir,'pickcut.sqlite')).href,authToken});
  await db.batch([
    ...schema,
    ...series.map(work=>statement('INSERT OR IGNORE INTO works(id,name,name_key) VALUES(?,?,?)',work.id,work.name,keyOf(work.name))),
    ...series.map(work=>statement('UPDATE works SET name=? WHERE id=? AND name<>?',work.name,work.id,work.name)),
    ...anchors.filter(a=>a.local).map(a=>statement(
      'INSERT OR IGNORE INTO catalog_works(catalog_id,work_id) SELECT ?,id FROM works WHERE id=?',a.id,a.local)),
    ...seed.map(([id,work,title,options],index)=>statement(
      'INSERT OR IGNORE INTO polls(id,series,title,options,created) VALUES(?,?,?,?,?)',
      id,work,title,JSON.stringify(options),100-index))
  ],'write');

  // Databases created before catalog IDs can still contain polls saved under a title alias.
  if (!url) {
    for (const anchor of anchors) {
      const keys = [anchor.name,...anchor.aliases].map(keyOf);
      const legacy = await db.execute(statement(
        `SELECT id FROM works WHERE name_key IN (${keys.map(()=>'?').join(',')}) ORDER BY rowid`,...keys));
      const linked = await db.execute(statement('SELECT work_id FROM catalog_works WHERE catalog_id=?',anchor.id));
      const target = linked.rows[0]?.work_id || anchor.local || legacy.rows[0]?.id;
      if (!target) continue;
      await db.batch([
        statement('INSERT OR IGNORE INTO catalog_works(catalog_id,work_id) VALUES(?,?)',anchor.id,target),
        ...(!anchor.local ? [statement('UPDATE works SET name=? WHERE id=?',anchor.name,target)] : []),
        ...legacy.rows.filter(row=>row.id!==target).map(row=>
          statement('UPDATE polls SET series=? WHERE series=?',target,row.id))
      ],'write');
    }
  }
  return db;
}
