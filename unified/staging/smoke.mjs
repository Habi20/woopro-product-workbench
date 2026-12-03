// Run against a disposable loopback store. This creates synthetic data.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createApp} from '../dist/server/app.js';
import {Data} from '../dist/server/db.js';
import {Woo} from '../dist/server/woo.js';
import sharp from 'sharp';

if (process.env.WOPRO_CONFIG_FILE) process.loadEnvFile(process.env.WOPRO_CONFIG_FILE);
const allowed = ['https://127.0.0.1:8443','https://127.0.0.1:8448'];
if (!allowed.includes(process.env.WOPRO_STORE_URL) || process.env.WOPRO_STORE_URL !== process.env.WOPRO_WRITE_URL) {
  throw new Error('The smoke test requires an explicitly enabled disposable loopback WooCommerce URL.');
}
const woo = new Woo(process.env);
await woo.test();
const suffix = Date.now().toString(36);
const nonce = 'smoke-' + suffix;
const create = async (resource,payload) => (await woo.call(resource,{},'POST',payload)).data;
const category = await create('products/categories',{name:nonce});
const attribute = await create('products/attributes',{name:'Size ' + suffix,slug:'size-' + suffix,type:'select'});
const sizePath = 'products/attributes/' + attribute.id + '/terms';
const small = await create(sizePath,{name:'Small'});
const medium = await create(sizePath,{name:'Medium'});

const folder = mkdtempSync(join(tmpdir(),'wopro-store-smoke-'));
const data = new Data(folder);
const port = 4179;
const app = createApp(data,woo,process.env,resolve('dist/client'),port).listen(port,'127.0.0.1');
await once(app,'listening');
try {
  const origin = 'http://127.0.0.1:' + port;
  const root = await fetch(origin);
  assert.match(await root.text(),/Product Workbench/);
  const cookie = root.headers.get('set-cookie').split(';')[0];
  async function api(path,value,method=value===undefined?'GET':'POST') {
    const raw = Buffer.isBuffer(value);
    const response = await fetch(origin+'/api/v1'+path,{method,headers:{Cookie:cookie,Origin:origin,
      'X-Wopro-Request':'1',...(value===undefined?{}:{'Content-Type':raw?'application/octet-stream':'application/json'})},
      body:value===undefined?undefined:raw?new Uint8Array(value):JSON.stringify(value)});
    const result=await response.json();
    assert.ok(response.ok,JSON.stringify(result));
    return result;
  }
  async function result(id) {
    for(let i=0;i<90;i++) {
      const job=await api('/jobs/'+id);
      if(job.items.every(item=>!['queued','working'].includes(item.state))) {
        assert.ok(job.items.every(item=>item.state==='complete'),JSON.stringify(job.items));
        return job.items;
      }
      await new Promise(resolve=>setTimeout(resolve,500));
    }
    throw new Error('Staging job timed out.');
  }
  await api('/woocommerce/test-connection',undefined,'POST');
  assert.ok((await api('/woocommerce/categories')).some(c=>c.id===category.id));
  assert.ok((await api('/woocommerce/attributes/'+attribute.id+'/terms')).some(c=>c.id===small.id));
  const picture = await sharp({create:{width:64,height:64,channels:3,background:'#2f644b'}}).png().toBuffer();
  const a = await api('/media?filename='+nonce+'-featured.png',picture);
  const b = await api('/media?filename='+nonce+'-gallery.png',picture);
  const simple = {name:nonce+' simple',sku:nonce+'-simple',regular_price:'39.00',status:'draft',media:[a.id,b.id],categories:[category.id]};
  const variable = {name:nonce+' variable',sku:nonce+'-variable',type:'variable',status:'publish',regular_price:'79.00',
    categories:[category.id],variations:[{terms:{[attribute.id]:small.id},sku:nonce+'-small'},{terms:{[attribute.id]:medium.id},regular_price:'89.00',sku:nonce+'-medium'}]};
  const preview=await api('/products/bulk/preview',[simple,{name:'Invalid'},variable]);
  assert.equal(preview.valid,2,JSON.stringify(preview));
  const job=await api('/jobs',{previewId:preview.previewId,publish:true});
  const [draft,published]=await result(job.id);
  assert.deepEqual([draft.position,published.position],[1,3]);
  assert.deepEqual([draft.result.status,published.result.status],['draft','publish']);
  const loaded=await api('/products/'+draft.result.id);
  assert.equal(loaded.images.length,2);
  assert.match(loaded.images[0].name,/-featured\.png$/);
  assert.match(loaded.images[1].name,/-gallery\.png$/);
  const variants=await woo.all('products/'+published.result.id+'/variations');
  assert.deepEqual(variants.map(v=>[v.attributes[0].option,Number(v.regular_price)]).sort(),[['Medium',89],['Small',79]]);
  const duplicate=await api('/products/validate',{...simple,name:'Duplicate attempt'});
  assert.equal(duplicate.valid,0);
  const edit=await api('/products/'+draft.result.id+'/preview',{description:'Reviewed staging copy'});
  assert.equal(edit.diff[0].after,'Reviewed staging copy');
  const updated=await api('/jobs',{previewId:edit.previewId});
  await result(updated.id);
  assert.match((await api('/products/'+draft.result.id)).description,/Reviewed staging copy/);
  const report=await fetch(origin+'/api/v1/jobs/'+job.id+'/report.csv',{headers:{Cookie:cookie}});
  assert.match(await report.text(),new RegExp(nonce+'-variable'));
  console.log('WooCommerce staging passed: connection, taxonomy, gallery, mixed batch, pricing, duplicate SKU, edit diff and report.');
} finally {
  await new Promise(resolve=>app.close(resolve));
  data.db.close();
  rmSync(folder,{recursive:true,force:true});
}
