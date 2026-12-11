import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,readdirSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test,{type TestContext} from 'node:test';
import {createApp} from '../server/app.js';
import {ChecklistProgress} from '../server/checklist-progress.js';
import {Data} from '../server/db.js';
import {Woo} from '../server/woo.js';

const destination = 'https://staging.example.invalid';
const url = 'https://hechter.com.au/collections/new-arrivals?sort_by=manual';
function directory(t:TestContext) {
  const dir = mkdtempSync(join(tmpdir(),'checklist-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test('independent local clients update single products and stale changes are rejected',async t=>{
  const dir = mkdtempSync(join(tmpdir(),'checklist-'));
  writeFileSync(join(dir,'index.html'),'Workbench fixture');
  const reservation = createServer().listen(0,'127.0.0.1');
  await once(reservation,'listening');
  const address = reservation.address();
  assert(address && typeof address!=='string');
  reservation.close();
  await once(reservation,'close');
  const data = new Data(dir);
  const app = createApp(data,new Woo({WOPRO_STORE_URL:destination}),{},dir,address.port).listen(address.port,'127.0.0.1');
  t.after(async()=>{
    await new Promise<void>(resolve=>app.close(()=>resolve()));
    data.db.close();
    rmSync(dir,{recursive:true,force:true});
  });
  await once(app,'listening');
  const origin = 'http://127.0.0.1:'+address.port;
  const endpoint = origin+'/api/v1/suppliers/hechter/collection-progress';
  async function client() {
    const response = await fetch(origin);
    await response.text();
    const cookie = response.headers.get('set-cookie')!.split(';')[0];
    return (method:string,body?:unknown,path='')=>fetch(endpoint+path+(method==='GET'?'?'+new URLSearchParams({url}):''),{
      method,headers:{Cookie:cookie,Origin:origin,'X-Wopro-Request':'1','Content-Type':'application/json'},
      body:body===undefined?undefined:JSON.stringify({url,...body}),
    });
  }
  const [a,b] = await Promise.all([client(),client()]);
  const [first,second] = await Promise.all([
    a('PATCH',{handle:'one',status:'done',expected:null}),
    b('PATCH',{handle:'two',status:'prepared',expected:null}),
  ]);
  assert.equal(first.status,200);
  assert.equal(second.status,200);
  const done = await first.json();
  await second.json();
  const stale = await b('PATCH',{handle:'one',status:'pending',expected:null});
  assert.equal(stale.status,409);
  await stale.json();
  const before = await (await b('GET')).json();
  assert.equal(before.one.status,'done');
  assert.equal(before.two.status,'prepared');
  assert.equal((await (await b('PATCH',{handle:'one',status:'pending',expected:done.updated_at})).json()).status,'pending');
  const marks = {one:'done',two:'prepared',three:'prepared'};
  const preview = await (await a('POST',{marks,apply:false},'/merge')).json();
  assert.deepEqual(preview.preview,{toMarkDone:1,alreadyDone:0,conflicts:1,toMarkPrepared:1});
  assert.equal((await (await b('GET')).json()).one.status,'pending');
  const merged = await (await a('POST',{marks,apply:true},'/merge')).json();
  assert.equal(merged.records.one.status,'done');
  assert.equal(merged.records.three.status,'prepared');
  assert.equal((await (await b('GET')).json()).two.status,'prepared');
  const repeated = await (await a('POST',{marks:{one:'done',two:'done'},apply:false},'/merge')).json();
  assert.equal(repeated.preview.alreadyDone,1);
});

test('atomic progress recovers the previous snapshot and keeps destinations isolated',t=>{
  const dir = directory(t);
  const progress = new ChecklistProgress(dir,destination,'hechter',url);
  const first = progress.set('one','done',null);
  progress.set('two','prepared',null);
  assert.deepEqual(new ChecklistProgress(dir,'https://other.example.invalid','hechter',url).read(),{});
  assert.deepEqual(new ChecklistProgress(directory(t),destination,'hechter',url).read(),{});
  assert.deepEqual(new ChecklistProgress(dir,destination,'hechter',url.replace('new-arrivals','shirts')).read(),{});
  const folder = join(dir,'checklist-progress');
  const paths = readdirSync(folder);
  assert.equal(paths.length,2);
  const main = join(folder,paths.find(path=>path.endsWith('.json'))!);
  const saved = JSON.parse(readFileSync(main,'utf8'));
  assert.equal(saved.history[0].updated_at,first.updated_at);
  writeFileSync(main+'.interrupted.tmp','{');
  assert.equal(progress.read().two.status,'prepared');
  writeFileSync(main,'{');
  assert.deepEqual(progress.read(),{one:first});
  progress.set('three','done',null);
  assert.equal(progress.read().three.status,'done');
  assert.deepEqual(JSON.parse(readFileSync(main+'.bak','utf8')).records,{one:first});
});
