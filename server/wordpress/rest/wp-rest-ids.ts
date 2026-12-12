import type {DB,Site,Entry} from '../../types.ts'
import {termsFor} from '../../../public/content/taxonomies.ts'
import {publishable} from '../../../public/site/content.ts'

// Public requests only look up IDs. Reserve them inside the publication
// transaction, including scheduled entries whose release becomes visible later.
export function readerIDs(db:DB,live:Site|null,draft:Site) {
  const first=!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='wordpress_public_terms'").get()
  function prepare(release:Site,pageId?:string,updateTerms=true,prior?:Site|null,initialDraft?:Site) {
    const pages=pageId?[release.pages.find(p=>p.id===pageId)]:release.pages
    const ids=db.prepare('INSERT OR IGNORE INTO wordpress_ids(kind,local) VALUES(?,?)')
    const visible=(p:Entry)=>publishable(p) && (!p.visibility || p.visibility==='public')
    // Only a committed release guarantees that those IDs survived rollback.
    const known=new Set()
    if(!pageId && prior) for(const p of prior.pages) if(visible(p)) known.add(p.id)
    const authors=new Set<string>()
    for(const p of pages) if(p && visible(p)) {
      if(!known.has(p.id)) ids.run('post',p.id)
      authors.add(p.authorId||'local')
    }
    for(const author of authors) ids.run('user',author)
    if(!updateTerms) return
    // A draft rename moves the XML-RPC ID immediately. Keep the old slug on
    // the public side until a release actually publishes the term library.
    db.exec('DELETE FROM wordpress_public_terms')
    const save=db.prepare('INSERT INTO wordpress_public_terms(kind,slug,external) SELECT ?,?,external FROM wordpress_ids WHERE kind=? AND local=?')
    for(const key of ['categories','tags',...(release.taxonomies||[]).map(t=>t.slug)]) {
      const kind='term:'+(key==='categories'?'category':key==='tags'?'post_tag':key)
      const working=initialDraft && new Set(termsFor(initialDraft,key).map(t=>t.slug))
      for(const {slug} of termsFor(release,key)) {
        // On upgrade, a removed term may exist only in the last release.
        const source=working && !working.has(slug)?'archived:'+kind:kind
        ids.run(source,slug)
        save.run(kind,slug,source,slug)
      }
    }
  }
  if(first) {
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec('CREATE TABLE wordpress_public_terms(kind TEXT,slug TEXT,external INTEGER,PRIMARY KEY(kind,slug))')
      if(live) prepare(live,undefined,true,null,draft)
      db.exec('COMMIT')
    } catch(error) {db.exec('ROLLBACK');throw error}
  }
  return prepare
}

export function commentIDs(db:DB) {
  if(db.prepare("SELECT 1 FROM sqlite_schema WHERE type='trigger' AND name='wordpress_comment_approved'").get()) return
  db.exec(`BEGIN IMMEDIATE;
    INSERT OR IGNORE INTO wordpress_ids(kind,local) SELECT 'comment',id FROM comments WHERE status='approved';
    CREATE TRIGGER wordpress_comment_created AFTER INSERT ON comments WHEN NEW.status='approved'
    BEGIN INSERT OR IGNORE INTO wordpress_ids(kind,local) VALUES ('comment',NEW.id); END;
    CREATE TRIGGER wordpress_comment_approved AFTER UPDATE OF status ON comments WHEN NEW.status='approved'
    BEGIN INSERT OR IGNORE INTO wordpress_ids(kind,local) VALUES ('comment',NEW.id); END;
    COMMIT;`)
}
