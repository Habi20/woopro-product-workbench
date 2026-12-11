import assert from 'node:assert/strict';
import test from 'node:test';
import {Woo,requestErrorCode,storeRoute} from '../server/woo.js';

test('loopback stores connect directly even when proxies are configured; remote stores use STORE_PROXY_URL',()=>{
  const proxies = {HTTPS_PROXY:'http://proxy.example:8080',STORE_PROXY_URL:'http://proxy.example:8080'};
  assert.equal(storeRoute('https://127.0.0.1:8448',proxies).route,'direct');
  assert.equal(storeRoute('https://localhost:8443',proxies).route,'direct');
  assert.equal(storeRoute('https://staging.example',{HTTPS_PROXY:'http://proxy.example:8080'}).route,'direct');
  assert.deepEqual(storeRoute('https://staging.example',proxies),{route:'proxy',proxy:'http://proxy.example:8080'});
  assert.equal(new Woo({WOPRO_STORE_URL:'https://127.0.0.1:8448',...proxies}).route,'direct');
});

test('store request failures show only route and a redacted error code',async()=>{
  assert.equal(requestErrorCode(Object.assign(new TypeError('fetch failed'),{cause:{code:'ECONNREFUSED'}})),'ECONNREFUSED');
  assert.equal(requestErrorCode(Object.assign(new TypeError('fetch failed'),{cause:{code:'UNABLE_TO_VERIFY_LEAF_SIGNATURE'}})),'UNABLE_TO_VERIFY_LEAF_SIGNATURE');
  assert.equal(requestErrorCode(new DOMException('timed out','TimeoutError')),'TIMEOUT');
  assert.equal(requestErrorCode({cause:{code:'secret token=abc'}}),'UNKNOWN');
  const env = {WOPRO_STORE_URL:'https://127.0.0.1:8448',WOPRO_WC_KEY:'ck_x',WOPRO_WC_SECRET:'cs_secret'};
  const failing = (async()=>{throw Object.assign(new TypeError('fetch failed for https://user:pw@127.0.0.1'),{cause:{code:'ECONNREFUSED'}});}) as unknown as typeof fetch;
  await assert.rejects(new Woo(env,failing).test(),(error:Error)=>{
    assert.equal(error.message,'Store request failed (direct, ECONNREFUSED). Check HTTPS and connectivity.');
    assert.doesNotMatch(error.message,/cs_secret|pw@|user/);
    return true;
  });
});
