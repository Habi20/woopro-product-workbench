import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Failure } from './woo.js';

export type Item = {operation: string; job: string; position: number; store: string; payload: string; state: string; result: string | null; error: string | null; code: string | null};
export class Data {
  readonly db: DatabaseSync;
  constructor(public dir: string) {
    mkdirSync(dir, {recursive: true});
    this.db = new DatabaseSync(join(dir, 'workspace.sqlite'));
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS sources (id TEXT PRIMARY KEY, identity TEXT, snapshot TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE IF NOT EXISTS listings (id TEXT PRIMARY KEY, source TEXT REFERENCES sources(id), document TEXT, updated TEXT DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE IF NOT EXISTS archived_listings (id TEXT PRIMARY KEY REFERENCES listings(id));
      CREATE TABLE IF NOT EXISTS previews (id TEXT PRIMARY KEY, store TEXT, kind TEXT, document TEXT, expires INTEGER);
      CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, store TEXT, kind TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE IF NOT EXISTS items (operation TEXT, job TEXT REFERENCES jobs(id), position INTEGER, store TEXT, payload TEXT, state TEXT, result TEXT, error TEXT, code TEXT, PRIMARY KEY(job,position));
      CREATE INDEX IF NOT EXISTS items_operation ON items(store, operation);
      CREATE TABLE IF NOT EXISTS steps (store TEXT, operation TEXT, step TEXT, state TEXT, result TEXT, PRIMARY KEY(store,operation,step));
      PRAGMA user_version=1;
    `);
  }
  preview(store: string, kind: string, document: unknown) {
    const id = randomUUID();
    this.db.prepare('DELETE FROM previews WHERE expires < ?').run(Date.now());
    this.db.prepare('INSERT INTO previews VALUES (?,?,?,?,?)').run(id,store,kind,JSON.stringify(document),Date.now()+30*60*1000);
    return id;
  }
  backup(filename: string) {
    this.db.prepare('VACUUM INTO ?').run(filename);
  }
  confirm(id: string, store: string, publish: boolean) {
    const row = this.db.prepare('SELECT * FROM previews WHERE id=? AND store=? AND expires>?').get(id,store,Date.now());
    if (!row) throw new Failure('Preview expired or belongs to a different store.',409);
    const items = JSON.parse(String(row.document)) as {operation: string; position?: number; payload: {status?: string}}[];
    if (items.some(item => item.payload.status === 'publish') && !publish) throw new Failure('Confirm publication explicitly.');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.db.prepare('SELECT id FROM jobs WHERE id=?').get(id);
      if (!existing) {
        this.db.prepare('INSERT INTO jobs (id,store,kind) VALUES (?,?,?)').run(id,store,String(row.kind));
        const insert = this.db.prepare("INSERT INTO items (operation,job,position,store,payload,state) VALUES (?,?,?,?,?,'queued')");
        items.forEach((item,index) => insert.run(item.operation,id,item.position ?? index+1,store,JSON.stringify(item.payload)));
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return id;
  }
  item(store: string) {
    return this.db.prepare("UPDATE items SET state='working' WHERE rowid=(SELECT rowid FROM items WHERE store=? AND state='queued' ORDER BY rowid LIMIT 1) RETURNING *").get(store) as Item | undefined;
  }
  job(id: string, store: string) {
    const row = this.db.prepare('SELECT * FROM jobs WHERE id=? AND store=?').get(id,store);
    if (!row) throw new Failure('Job not found.',404);
    const items = this.db.prepare('SELECT position,payload,state,result,error,code FROM items WHERE job=? ORDER BY position')
      .all(id) as Pick<Item,'position'|'payload'|'state'|'result'|'error'|'code'>[];
    return {...row, items: items.map(item => ({...item, payload: JSON.parse(String(item.payload)), result: item.result ? JSON.parse(String(item.result)) : null}))};
  }
  retry(id: string, store: string) {
    this.job(id,store);
    return this.db.prepare("UPDATE items SET state='queued', error=NULL, code=NULL WHERE job=? AND state='failed' AND code IN ('temporary','rate_limited','permission','write_disabled','configuration','interrupted')").run(id).changes;
  }
  async step<T>(item: Item, name: string, execute: () => Promise<T>, recover?: () => Promise<T | undefined>) {
    const args = [item.store,item.operation,name] as const;
    const old = this.db.prepare('SELECT state,result FROM steps WHERE store=? AND operation=? AND step=?').get(...args);
    if (old?.state === 'done') return JSON.parse(String(old.result)) as T;
    let result: T;
    if (old) {
      const found = await recover?.();
      if (found === undefined) throw new Failure('A previous write has an uncertain outcome. Check the staging store before proceeding.',409,'review');
      result = found;
    } else {
      this.db.prepare("INSERT INTO steps (store,operation,step,state) VALUES (?,?,?,'started')").run(...args);
      try { result = await execute(); }
      catch (error) {
        if (error instanceof Failure && error.code !== 'temporary') this.db.prepare('DELETE FROM steps WHERE store=? AND operation=? AND step=?').run(...args);
        throw error;
      }
    }
    this.db.prepare("UPDATE steps SET state='done',result=? WHERE store=? AND operation=? AND step=?").run(JSON.stringify(result),...args);
    return result;
  }
}
