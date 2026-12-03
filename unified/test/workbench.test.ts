import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import test, {type TestContext} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {createApp} from '../server/app.js';
import {Data} from '../server/db.js';
import {product} from '../server/model.js';
import {parseImport,template} from '../server/spreadsheets.js';
import {Woo} from '../server/woo.js';
import {Workflow} from '../server/workflow.js';

const base = 'https://staging.example.invalid';
const env = {WOPRO_STORE_URL:base,WOPRO_WRITE_URL:base,WOPRO_WC_KEY:'test-key',WOPRO_WC_SECRET:'test-secret',
  WOPRO_WP_USER:'test-user',WOPRO_WP_APP_PASSWORD:'test-password'};
const simple = {name:'Sample shirt',sku:'TEST-1',regular_price:'49.00'};
const variable = {name:'Variable shirt',sku:'TEST-2',type:'variable',status:'publish',regular_price:'69.50',categories:[3],
  variations:[{sku:'TEST-2-S',terms:{5:11}},{sku:'TEST-2-M',terms:{5:12},regular_price:'75.00'}]};

function fixture() {
  const posts: Record<string,unknown>[] = [];
  const products: Record<string,unknown>[] = [];
  const variations: Record<string,unknown>[] = [];
  let loseVariationResponse = false;
  let loseParentResponse = false;
  let temporary = false;
  let nextId = 20;
  const response = (value:unknown,status=200) => new Response(JSON.stringify(value),{status,headers:{'X-WP-TotalPages':'1'}});
  const mock: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin,base);
    assert.equal(init?.redirect,'error');
    assert.ok((init?.headers as Headers).get('Authorization')?.startsWith('Basic '));
    const resource = url.pathname.replace(/^\/wp-json\/(wc\/v3|wp\/v2)\//,'');
    const method = init?.method ?? 'GET';
    if (method==='GET') {
      if (resource==='products/categories') return response([{id:3,name:'Shirts'}]);
      if (resource==='products/attributes') return response([{id:5,name:'Size'}]);
      if (resource==='products/attributes/5/terms') return response([{id:11,name:'Small'},{id:12,name:'Medium'}]);
      if (resource==='products/brands') return response({},404);
      if (resource==='products') {
        const sku = url.searchParams.get('sku');
        return response(sku ? [...products,...variations].filter(p=>String(p.sku).toLowerCase()===sku.toLowerCase()) : products);
      }
      const id = Number(resource.split('/')[1]);
      if (resource.endsWith('/variations')) return response(variations.filter(v=>v.parent_id===id));
      const current = products.find(p=>p.id===id);
      return current ? response({...current,variations:variations.filter(v=>v.parent_id===id).map(v=>v.id)}) : response({},404);
    }
    if (resource==='media') {posts.push({resource});return response({id:nextId++},201);}
    const data = JSON.parse(String(init?.body));
    posts.push({resource,method,data});
    if (resource==='products') {
      const p = {...data,id:nextId++,permalink:base+'/product/'+data.sku};
      products.push(p);
      if(loseParentResponse) {loseParentResponse=false;throw new Error('lost response');}
      return response(p,201);
    }
    const id = Number(resource.split('/')[1]);
    if (resource.endsWith('/variations')) {
      if(temporary) {temporary=false;return response({},429);}
      const v = {...data,id:nextId++,parent_id:id};
      variations.push(v);
      if(loseVariationResponse) {loseVariationResponse=false;throw new Error('lost response');}
      return response(v,201);
    }
    const current = products.find(p=>p.id===id);
    return current ? response(Object.assign(current,data)) : response({},404);
  };
  return {mock,posts,products,variations,loseVariation:()=>{loseVariationResponse=true;},loseParent:()=>{loseParentResponse=true;},rateLimit:()=>{temporary=true;}};
}

function workspace(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(),'wopro-test-'));
  const data = new Data(folder);
  t.after(()=>{data.db.close();rmSync(folder,{recursive:true,force:true});});
  const remote = fixture();
  const woo = new Woo(env,remote.mock);
  return {data,remote,woo,flow:new Workflow(data,woo)};
}

test('schema rejects duplicates, invalid sales and incompatible terms',()=>{
  assert.equal(product.parse(simple).status,'draft');
  assert.equal(product.safeParse({...simple,sale_price:'50'}).success,false);
  assert.equal(product.safeParse({...variable,variations:[variable.variations[0],variable.variations[0]]}).success,false);
  assert.equal(product.safeParse({...variable,variations:[{terms:{}}]}).success,false);
});

test('Woo rejects live writes and requires a staging read test',async()=>{
  const remote = fixture();
  const woo = new Woo(env,remote.mock);
  await assert.rejects(woo.call('products',{},'POST',simple),/connection test/);
  for(const domain of ['menswearwarehouse.com.au','www.menswearwarehouse.com.au','menswearwarehouse.com.au.']){
    const target='https://'+domain;
    const live=new Woo({...env,WOPRO_STORE_URL:target,WOPRO_WRITE_URL:target},remote.mock);
    assert.equal(live.canWrite,false);
    await assert.rejects(live.call('products',{},'POST',simple),/staging/);
  }
  assert.throws(()=>new Woo({...env,WOPRO_STORE_URL:'http://localhost'}),/HTTPS/);
  assert.equal(remote.posts.length,0);
});

test('mixed batch confirms publish, keeps row numbers and verifies variation pricing',async t=>{
  const {data,remote,woo,flow}=workspace(t);
  await woo.test();
  const preview=await flow.preview([simple,{name:'Broken'},variable]);
  assert.equal(preview.valid,2);
  assert.throws(()=>data.confirm(preview.previewId!,base,false),/publication/);
  assert.equal(remote.posts.length,0);
  const job=data.confirm(preview.previewId!,base,true);
  assert.equal(data.confirm(preview.previewId!,base,true),job);
  await flow.run();
  const result=data.job(job,base);
  assert.deepEqual(result.items.map(i=>[i.position,i.state,i.result.status]),[[1,'complete','draft'],[3,'complete','publish']]);
  assert.deepEqual(remote.variations.map(row=>row.regular_price),['69.50','75.00']);
  assert.deepEqual(remote.variations.map(row=>row.attributes),[[{id:5,option:'Small'}],[{id:5,option:'Medium'}]]);
  assert.equal(remote.posts.at(-1)?.method,'PUT');
  const duplicate=await flow.preview([{...simple,name:'New title',sku:'test-1'}]);
  assert.equal(duplicate.valid,0);
  const exact=await flow.preview([simple]);
  const again=data.confirm(exact.previewId!,base,false);
  await flow.run();
  assert.equal(data.job(again,base).items[0].state,'skipped');
  assert.equal(remote.products.length,2);
});

test('restart reconciles a parent and a variation after remote commits with lost responses',async t=>{
  const {data,remote,woo,flow}=workspace(t);
  await woo.test();
  const preview=await flow.preview([variable]);
  const job=data.confirm(preview.previewId!,base,true);
  remote.loseParent();
  await flow.run();
  assert.equal(data.job(job,base).items[0].state,'failed');
  assert.equal(remote.products[0].status,'draft');
  remote.loseVariation();
  assert.equal(data.retry(job,base),1);
  await new Workflow(data,woo).run();
  assert.equal(remote.variations.length,1);
  assert.equal(remote.products[0].status,'draft');
  assert.equal(data.retry(job,base),1);
  await new Workflow(data,woo).run();
  assert.equal(data.job(job,base).items[0].state,'complete');
  assert.equal(remote.products.length,1);
  assert.equal(remote.variations.length,2);
});

test('rate-limited variation is retryable and stays draft until verified',async t=>{
  const {data,remote,woo,flow}=workspace(t);
  await woo.test();
  const result=await flow.preview([variable]);
  const job=data.confirm(result.previewId!,base,true);
  remote.rateLimit();
  await flow.run();
  assert.equal(remote.products[0].status,'draft');
  assert.equal(data.retry(job,base),1);
  await flow.run();
  assert.equal(data.job(job,base).items[0].state,'complete');
});

test('edit preview detects changed data and applies only confirmed fields',async t=>{
  const {data,remote,woo,flow}=workspace(t);
  await woo.test();
  const p=await flow.preview([simple]);
  await flow.run();
  const create=data.confirm(p.previewId!,base,false);
  await flow.run();
  const id=data.job(create,base).items[0].result.id as number;
  const stale=await flow.editPreview(id,{name:'Edited'});
  remote.products[0].description='Changed in store';
  const staleJob=data.confirm(stale.previewId,base,false);
  await flow.run();
  assert.equal(data.job(staleJob,base).items[0].code,'review');
  const current=await flow.editPreview(id,{name:'Approved'});
  assert.deepEqual(current.diff,[{field:'name',before:'Sample shirt',after:'Approved'}]);
  data.confirm(current.previewId,base,false);
  await flow.run();
  assert.equal(remote.products[0].name,'Approved');
  assert.equal(remote.products[0].description,'Changed in store');
});

test('CSV and XLSX templates round-trip and malformed variation blocks its parent',async()=>{
  for(const format of ['csv','xlsx']) {
    const parsed=await parseImport(await template(format),format,{});
    assert.equal(product.parse(parsed.rows[0].input).sku,'SAMPLE-001');
  }
  const parsed=await parseImport(Buffer.from('group,type,Title,sku,regular_price,terms\n1,variable,Coat,0001,89,\n1,variation,,0002,,invalid\n2,simple,Shirt,0003,49,\n'),'csv',{name:'Title'});
  assert.match(parsed.rows[0].error!,/product group/);
  assert.equal(product.parse(parsed.rows[2].input).sku,'0003');
});

test('supplier identity detects the same supplier SKU across different canonical URLs',async t=>{
  const {data,woo,flow}=workspace(t);
  await woo.test();
  const first=randomUUID();
  const second=randomUUID();
  const insert=data.db.prepare('INSERT INTO sources (id,identity,snapshot) VALUES (?,?,?)');
  insert.run(first,'first-url',JSON.stringify({supplier:'hechter',sku:'Source-123'}));
  insert.run(second,'second-url',JSON.stringify({supplier:'hechter',sku:'source-123'}));
  const preview=await flow.preview([{...simple,sourceId:first},{...simple,sku:'TEST-3',sourceId:second}]);
  assert.equal(preview.valid,1);
  data.confirm(preview.previewId!,base,false);
  await flow.run();
  const duplicate=await flow.preview([{...simple,sku:'TEST-3',sourceId:second}]);
  assert.equal(duplicate.valid,0);
  assert.match(duplicate.rows[0].error ?? '',/supplier source/);
});

test('localhost session blocks absent and cross-origin credentials; database backup restores',async t=>{
  const {data,woo}=workspace(t);
  const reserve=createServer().listen(0,'127.0.0.1');
  await once(reserve,'listening');
  const port=(reserve.address() as {port:number}).port;
  await new Promise<void>((resolve,reject)=>reserve.close(error=>error?reject(error):resolve()));
  const staticDir=join(data.dir,'client');
  mkdirSync(staticDir);writeFileSync(join(staticDir,'index.html'),'Workbench');
  const app=createApp(data,woo,env,staticDir,port).listen(port,'127.0.0.1');
  await once(app,'listening');
  t.after(()=>new Promise<void>(resolve=>app.close(()=>resolve())));
  const origin='http://127.0.0.1:'+port;
  assert.equal((await fetch(origin+'/api/v1/health')).status,403);
  const html=await fetch(origin);
  assert.equal(await html.text(),'Workbench');
  const cookie=html.headers.get('set-cookie')!.split(';')[0];
  assert.equal((await fetch(origin+'/api/v1/health',{headers:{Cookie:cookie}})).status,200);
  const testUrl=origin+'/api/v1/woocommerce/test-connection';
  assert.equal((await fetch(testUrl,{method:'POST',headers:{Cookie:cookie,Origin:'https://foreign.example','X-Wopro-Request':'1'}})).status,403);
  assert.equal((await fetch(testUrl,{method:'POST',headers:{Cookie:cookie,Origin:origin}})).status,403);
  assert.equal((await fetch(testUrl,{method:'POST',headers:{Cookie:cookie,Origin:origin,'X-Wopro-Request':'1'}})).status,200);
  const copy=join(data.dir,'snapshot.sqlite');
  data.backup(copy);
  const restored=new DatabaseSync(copy);
  assert.equal(restored.prepare('PRAGMA user_version').get()?.user_version,1);
  restored.close();
});
