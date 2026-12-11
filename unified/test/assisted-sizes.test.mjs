import assert from 'node:assert/strict';
import test from 'node:test';
import {sizeSelection} from '../desktop/assisted-sizes.mjs';

test('previews exact live terms and applies only reviewed matches on the new-product form',t=>{
  const origin = 'https://fixture.invalid';
  const path = '/wp-admin/post-new.php';
  const options = ['28','30','32'].map((textContent,index)=>({textContent,value:String(index+1),selected:true}));
  let changes = 0;
  const control = {options,dataset:{taxonomy:'pa_sizes'},dispatchEvent:()=>changes++};
  globalThis.location = {origin,pathname:path,search:'?post_type=product'};
  globalThis.document = {querySelectorAll:()=>[control]};
  t.after(()=>{delete globalThis.location;delete globalThis.document;});
  const input = {origin,path,sizes:['28','32']};
  const preview = sizeSelection(input);
  assert.deepEqual(preview.matched,[{size:'28',id:'1'},{size:'32',id:'3'}]);
  assert.deepEqual(sizeSelection({...input,sizes:['8']}).unmatched,['8']);
  assert.equal(changes,0);
  options[2].value = '4';
  assert.match(sizeSelection({...input,confirmed:preview}).error,/changed/);
  options[2].value = '3';
  assert.deepEqual(sizeSelection({...input,confirmed:preview}),preview);
  assert.deepEqual(options.map(option=>option.selected),[true,false,true]);
  assert.equal(changes,1);
  globalThis.location.pathname = '/wp-login.php';
  assert.ok(sizeSelection({...input,confirmed:preview}).error);
  assert.equal(changes,1);
});
