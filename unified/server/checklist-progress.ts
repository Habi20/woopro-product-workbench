import {createHash,randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {z} from 'zod';
import {Failure} from './woo.js';

export const progressStatus = z.enum(['pending','prepared','done']);
export const productHandle = z.string().regex(/^[a-z0-9_-]{1,255}$/i).refine(handle=>handle!=='__proto__');
const mark = z.object({status:progressStatus,updated_at:z.iso.datetime()});
const change = mark.extend({handle:productHandle});
const snapshot = z.object({records:z.record(productHandle,mark),history:z.array(change)});
type Snapshot = z.infer<typeof snapshot>;
type Status = z.infer<typeof progressStatus>;

function atomicWrite(path:string,data:Snapshot) {
  const temp = path+'.'+randomUUID()+'.tmp';
  try {
    writeFileSync(temp,JSON.stringify(data),{flag:'wx',flush:true});
    renameSync(temp,path);
  } finally {
    rmSync(temp,{force:true});
  }
}

export class ChecklistProgress {
  private readonly path:string;
  constructor(dir:string,destination:string,supplier:'hechter'|'boston',collection:string) {
    const host = supplier==='hechter'?'hechter.com.au':'bostonclothing.com.au';
    const url = URL.parse(collection);
    if (!url || url.origin!=='https://'+host || url.username || url.password ||
        !/^\/collections\/[a-z0-9_-]+\/*$/i.test(url.pathname) ||
        !['','?sort_by=manual'].includes(url.search)) {
      throw new Failure('Enter a collection URL for the selected supplier.',400);
    }
    const key = createHash('sha256').update(JSON.stringify([destination,supplier,url.origin+url.pathname.replace(/\/+$/,'')])).digest('hex');
    const folder = join(dir,'checklist-progress');
    mkdirSync(folder,{recursive:true});
    this.path = join(folder,key+'.json');
  }

  private load() {
    let missing = 0;
    for (const path of [this.path,this.path+'.bak']) {
      try {
        return {state:snapshot.parse(JSON.parse(readFileSync(path,'utf8'))),primary:path===this.path};
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code==='ENOENT') missing++;
      }
    }
    if (missing===2) return {state:{records:{},history:[]} as Snapshot,primary:false};
    throw new Failure('Checklist progress could not be recovered from disk.',503);
  }

  read() {return this.load().state.records;}

  private save(previous:ReturnType<ChecklistProgress['load']>,changes:{handle:string;status:Status}[]) {
    if (!changes.length) return previous.state.records;
    const records = {...previous.state.records};
    const history = [...previous.state.history];
    const latest = history.at(-1);
    let time = latest ? Math.max(Date.now(),Date.parse(latest.updated_at)+1) : Date.now();
    for (const {handle,status} of changes) {
      const updated_at = new Date(time++).toISOString();
      records[handle] = {status,updated_at};
      history.push({handle,status,updated_at});
    }
    if (previous.primary) atomicWrite(this.path+'.bak',previous.state);
    atomicWrite(this.path,{records,history});
    return records;
  }

  set(handle:string,status:Status,expected:string|null) {
    const previous = this.load();
    const record = Object.hasOwn(previous.state.records,handle)?previous.state.records[handle]:undefined;
    if ((record?.updated_at ?? null)!==expected) {
      throw new Failure('This product changed in another window. Review its current mark before retrying.',409);
    }
    return this.save(previous,[{handle,status}])[handle];
  }

  merge(marks:Record<string,'done'|'prepared'>,apply:boolean) {
    const previous = this.load();
    const preview = {toMarkDone:0,alreadyDone:0,conflicts:0,toMarkPrepared:0};
    const changes:{handle:string;status:Status}[] = [];
    for (const [handle,status] of Object.entries(marks)) {
      const current = Object.hasOwn(previous.state.records,handle)?previous.state.records[handle].status:undefined;
      if (current && current!==status) preview.conflicts++;
      if (status==='done' && current==='done') preview.alreadyDone++;
      if (status==='done' && current!=='done') {
        preview.toMarkDone++;
        changes.push({handle,status});
      }
      if (status==='prepared' && !current) {
        preview.toMarkPrepared++;
        changes.push({handle,status});
      }
    }
    return {preview,records:apply?this.save(previous,changes):previous.state.records};
  }
}
