import type Database from 'better-sqlite3';

// Local full-text indexes: maintain the canonical SQLite rows, not a second source of truth.
const indexes = [
  { name: 'catalog_fts', table: 'publications', columns: ['title','author_name','promoter_name','faculty','department','domain','abstract','academic_year','work_type'] },
  { name: 'pages_fts', table: 'publication_pages', columns: ['section_label','content'] },
] as const;

export function initCatalogSearch(db: Database.Database): void {
  db.transaction(() => {
    for (const {name,table,columns} of indexes) {
      const fresh = !db.prepare('SELECT name FROM sqlite_master WHERE name = ?').get(name);
      const cols = columns.join(', ');
      const oldCols = columns.map(c => 'old.'+c).join(', ');
      const newCols = columns.map(c => 'new.'+c).join(', ');
      // The interpolated identifiers are all fixed definitions above. User inputs never enter SQL.
      db.exec(`
        CREATE VIRTUAL TABLE IF NOT EXISTS ${name} USING fts5(${cols}, content='${table}', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2', prefix='2 3 4');
        CREATE TRIGGER IF NOT EXISTS ${name}_insert AFTER INSERT ON ${table} BEGIN
          INSERT INTO ${name}(rowid,${cols}) VALUES(new.rowid,${newCols});
        END;
        CREATE TRIGGER IF NOT EXISTS ${name}_delete AFTER DELETE ON ${table} BEGIN
          INSERT INTO ${name}(${name},rowid,${cols}) VALUES('delete',old.rowid,${oldCols});
        END;
        CREATE TRIGGER IF NOT EXISTS ${name}_update AFTER UPDATE OF ${cols} ON ${table} BEGIN
          INSERT INTO ${name}(${name},rowid,${cols}) VALUES('delete',old.rowid,${oldCols});
          INSERT INTO ${name}(rowid,${cols}) VALUES(new.rowid,${newCols});
        END;
      `);
      if (fresh) db.exec(`INSERT INTO ${name}(${name}) VALUES('rebuild')`);
    }
  })();
}

const commonWords = new Set(['le','la','les','un','une','de','du','des','dans','sur','pour','avec','et','ou','est','que','qui','quoi','quel','quelle','quels','quelles','peut','peux','faire','comment','pourquoi','donne','dis','explique','moi','vous','nous','ce','cet','cette','ces','document','documents','travail','galileo','a','au','aux','en','il','elle','sont','à','d','l']);
function queryTerms(query: string, ignoreCommon: boolean): string[] {
  const words = query.normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(words.filter(w => !ignoreCommon || (w.length >= 2 && !commonWords.has(w))))].slice(0, 16).map(w => w.slice(0,80));
}

// Quote every token and use prefix search; FTS operators in untrusted input are never evaluated.
function matchExpression(query: string, operator: 'AND'|'OR', ignoreCommon = false): string {
  return queryTerms(query,ignoreCommon).map(w=>`"${w}"*`).join(` ${operator} `);
}

interface SearchParams {
  q?: unknown; workType?: unknown; faculty?: unknown; department?: unknown; year?: unknown; domain?: unknown; sort?: unknown;
  limit?: unknown; page?: unknown;
}

export function searchPublishedCatalog(db: Database.Database, params: SearchParams) {
  const q = typeof params.q === 'string' ? params.q.trim() : '';
  const match = matchExpression(q,'AND');
  // Explicit pagination remains optional for old clients, with bounded new requests.
  const limitRequested = params.limit !== undefined || params.page !== undefined;
  const limit = Math.max(1,Math.min(100, Number.isSafeInteger(Number(params.limit)) ? Number(params.limit) : 24));
  const parsedPage = Number(params.page);
  const requestedPage = Number.isSafeInteger(parsedPage) ? Math.min(1_000_000,Math.max(1,parsedPage)) : 1;
  const args: (string|number)[] = [];
  let from = ' FROM publications p';
  if (q && match) from += ' JOIN catalog_fts ON catalog_fts.rowid=p.rowid';
  let where = " WHERE p.status='publié'";
  if (q && match) { where += ' AND catalog_fts MATCH ?'; args.push(match); }
  else if (q) where += ' AND 0'; // punctuation alone does not broaden a search
  for (const [key,col] of [['workType','work_type'],['faculty','faculty'],['department','department'],['year','academic_year'],['domain','domain']] as const) {
    const val=params[key];
    if (typeof val==='string' && val && val!=='ALL') { where += ` AND p.${col}=?`; args.push(val); }
  }
  const order =
    params.sort==='title' ? 'p.title ASC,p.id ASC' :
    params.sort==='oldest' ? 'p.created_at ASC,p.id ASC' :
    q && match && params.sort!=='recent' ? 'bm25(catalog_fts,8,5,2,2,3,3,1,2,1),p.created_at DESC,p.id ASC' :
    'p.created_at DESC,p.id ASC';
  const countSelect = 'SELECT COUNT(*) n' + from + where;
  const select = "SELECT p.*, (SELECT COALESCE(MAX(pp.page_number),0) FROM publication_pages pp WHERE pp.publication_id=p.id) as page_count" + from + where + ' ORDER BY '+order;
  if (!limitRequested) {
    const items=db.prepare(select).all(...args);
    return {items,total:items.length};
  }
  const total=(db.prepare(countSelect).get(...args) as {n:number}).n;
  const pages=Math.max(1,Math.ceil(total/limit));
  const page=Math.min(requestedPage,pages);
  const items=db.prepare(select+' LIMIT ? OFFSET ?').all(...args,limit,(page-1)*limit);
  return {items,total,limit,page,pages};
}

/** Broad recall over metadata, limited output to the provider. */
export function shortlistCatalogIds(db: Database.Database, query: string, limit=20): string[] {
  const match=matchExpression(query,'OR',true);
  if (!match) return [];
  return (db.prepare(`SELECT p.id FROM catalog_fts JOIN publications p ON p.rowid=catalog_fts.rowid
    WHERE catalog_fts MATCH ? AND p.status='publié'
    ORDER BY bm25(catalog_fts,8,5,2,2,3,3,1,2,1),p.id LIMIT ?`).all(match,Math.max(1,Math.min(limit,80))) as {id:string}[]).map(r=>r.id);
}

type RelevantPage = { publication_id:string; page_number:number; section_label:string|null; content:string; title:string; work_type:string; author_name:string|null; promoter_name:string|null; domain:string|null; faculty:string|null; department:string|null; academic_year:string|null; abstract:string|null };
export function shortlistPublishedPages(db: Database.Database, query: string, excludeIds: string[] = []): RelevantPage[] {
  const match=matchExpression(query,'OR',true);
  const filters=excludeIds.length ? ' AND p.id NOT IN ('+excludeIds.map(()=>'?').join(',')+')' : '';
  const columns='pp.publication_id, pp.page_number, pp.section_label, pp.content, p.title, p.work_type, p.author_name, p.promoter_name, p.domain, p.faculty, p.department, p.academic_year, p.abstract';
  const valid="p.status='publié' AND trim(pp.content)<>'' AND COALESCE(pp.section_label,'')<>'Métadonnées déposées'" + filters;
  const matches=match ? db.prepare(`SELECT ${columns} FROM pages_fts JOIN publication_pages pp ON pp.rowid=pages_fts.rowid
    JOIN publications p ON p.id=pp.publication_id WHERE pages_fts MATCH ? AND ${valid} ORDER BY bm25(pages_fts,3,1),p.id,pp.page_number LIMIT 48`).all(match,...excludeIds) as RelevantPage[] : [];
  // Titles/authors are searched over the full catalog. For named works with no text hits,
  // take their first actual excerpt plus the next two, keeping a bounded candidate set.
  const metadataIds=shortlistCatalogIds(db,query,12).filter(id=>!excludeIds.includes(id));
  const firstPages=db.prepare(`SELECT ${columns} FROM publication_pages pp JOIN publications p ON p.id=pp.publication_id
    WHERE ${valid} AND p.id=? ORDER BY pp.page_number LIMIT 3`);
  const byPage=new Map<string,RelevantPage>();
  for (const pg of [...matches,...metadataIds.flatMap(id=>firstPages.all(...excludeIds,id) as RelevantPage[])]) {
    byPage.set(pg.publication_id+':'+pg.page_number,pg);
  }
  return [...byPage.values()];
}
