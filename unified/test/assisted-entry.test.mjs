import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {assistedConfig,assistedPreview,destinationProfile} from '../desktop/assisted-entry.mjs';

const url='https://shop.example/wp-admin/post-new.php?post_type=product';
const map={editor:'classic',marker:'#post',saveDraft:'#save-post',
  fields:{title:'#title',sku:'#sku',price:'#price',shortDescription:'#excerpt'},
  categories:{1:{name:'Shirts',selector:'#shirts'}},
  attributes:{'4:8':{name:'Size M',selector:'#size-m'}}};
const env={DESTINATION_ADMIN_URL:url,ASSISTED_ENTRY_ENABLED:'true',
  WOPRO_DATA_DIR:'.',ASSISTED_ENTRY_FIELD_MAP:JSON.stringify(map)};

test('assisted configuration is off by default and rejects invalid destination or editor',()=>{
  assert.equal(assistedConfig({}),null);
  for(const destination of ['http://shop.example/wp-admin/post-new.php?post_type=product','https://shop.example/wp-login.php']) {
    assert.throws(()=>assistedConfig({...env,DESTINATION_ADMIN_URL:destination}));
  }
  assert.throws(()=>assistedConfig({...env,ASSISTED_ENTRY_FIELD_MAP:'{}'}));
  assert.equal(assistedConfig(env).url.href,url);
});

test('assisted preview maps names and every value, exposes manual HTML and rejects missing mappings',async()=>{
  const config=assistedConfig(env);
  const product={name:'Fixture',sku:'SKU',regular_price:'59.00',short_description:'Short',description:'<p>Long</p>',
    categories:[1],variations:[{terms:{4:8}}]};
  const preview=await assistedPreview(config,{product});
  assert.deepEqual(preview.fields.map(field=>field.value),['Fixture','SKU','59.00','Short','Shirts','Size M']);
  assert.equal(preview.manualDescription,'<p>Long</p>');
  await assert.rejects(assistedPreview(config,{product:{...product,categories:[2]}}),/category 2/i);
  await assert.rejects(assistedPreview(config,{product:{...product,variations:[{terms:{4:9}}]}}),/attribute 4:9/i);
});

test('a destination cannot open another destination profile from the same data directory',async()=>{
  const root=await mkdtemp(join(tmpdir(),'wopro-profile-test-'));
  try {
    const first=await destinationProfile(root,'https://first.example');
    assert.equal(await destinationProfile(root,'https://first.example'),first);
    await assert.rejects(destinationProfile(root,'https://second.example'),/another destination/);
  } finally {await rm(root,{recursive:true,force:true});}
});
