import assert from 'node:assert/strict';
import test from 'node:test';
import {sessionProbe} from '../desktop/assisted-entry.mjs';

const admin = 'https://staging.example/shop/wp-admin/post-new.php?post_type=product';
const NONCE = 'a1b2c3d4e5';
const SECRET_BODY = '[{"id":7,"name":"Private product","billing_email":"person@example.com"}]';

function mock({nonce={status:200,body:NONCE},products={status:200,body:SECRET_BODY}}={}) {
  const calls = [];
  const fetch = async (url,init) => {
    calls.push({url:String(url),init});
    const spec = String(url).includes('admin-ajax.php') ? nonce : products;
    if (spec.throws) throw spec.throws===true ? Error('socket hang up with cookie=wordpress_logged_in_secret') : spec.throws;
    return new Response(spec.status>=300&&spec.status<400 ? null : spec.body,{status:spec.status});
  };
  return {fetch,calls};
}

test('session probe succeeds with nonce then a single read-only products request and leaks nothing',async()=>{
  const {fetch,calls} = mock();
  const result = await sessionProbe(fetch,admin);
  assert.deepEqual(result,{ok:true});
  assert.deepEqual(calls.map(call=>call.url),[
    'https://staging.example/shop/wp-admin/admin-ajax.php?action=rest-nonce',
    'https://staging.example/shop/wp-json/wc/v3/products?per_page=1']);
  assert.ok(calls.every(call=>call.init.method==='GET' && call.init.body===undefined &&
    call.init.redirect===undefined && call.init.cache===undefined));
  assert.equal(calls[1].init.headers['X-WP-Nonce'],NONCE);
  assert.doesNotMatch(JSON.stringify(result),/a1b2c3d4e5|Private|person@/);
});

test('session probe reports only redacted step and code on failure',async()=>{
  const cases = [
    [{nonce:{status:200,body:'0'}},'nonce','not_signed_in_or_cookies_not_sent'],
    [{nonce:{status:400,body:'0'}},'nonce','http_400'],
    [{nonce:{status:302}},'nonce','redirected_not_signed_in'],
    [{nonce:{status:200,body:'<html>login</html>'}},'nonce','unexpected_nonce_format'],
    [{nonce:{throws:true}},'nonce','network_error:Error'],
    [{nonce:{throws:Object.assign(new Error('net::ERR_CERT_AUTHORITY_INVALID at https://127.0.0.1 cookie=secret'))}},'nonce','network_error:ERR_CERT_AUTHORITY_INVALID'],
    [{nonce:{throws:Object.assign(new Error('blocked'),{code:'ERR_BLOCKED_BY_WORKBENCH'})}},'nonce','network_error:ERR_BLOCKED_BY_WORKBENCH'],
    [{nonce:{throws:new TypeError('Invalid redirect mode secret')}},'nonce','network_error:TypeError'],
    [{nonce:{throws:Object.assign(new Error('x'),{name:'person@example.com'})}},'nonce','network_error:unknown'],
    [{nonce:{status:200,body:'<html>wp-login</html>'}},'nonce','unexpected_nonce_format'],
    [{products:{status:200,body:'<html>wp-login</html>'}},'products','invalid_json'],
    [{products:{status:403,body:'{"code":"rest_cookie_invalid_nonce","message":"Cookie check failed for person@example.com"}'}},'products','rest_cookie_invalid_nonce'],
    [{products:{status:401,body:'{"code":"woocommerce_rest_cannot_view","data":{"user":"secret"}}'}},'products','woocommerce_rest_cannot_view'],
    [{products:{status:500,body:'Fatal error in /var/www/secret.php'}},'products','http_500'],
    [{products:{status:404,body:'{"code":"<script>","message":"x"}'}},'products','http_404'],
    [{products:{status:301}},'products','redirected'],
    [{products:{status:200,body:'{"id":1}'}},'products','unexpected_response_shape'],
    [{products:{status:200,body:'not json'}},'products','invalid_json'],
    [{products:{throws:true}},'products','network_error:Error'],
  ];
  for (const [options,step,code] of cases) {
    const result = await sessionProbe(mock(options).fetch,admin);
    assert.deepEqual(result,{ok:false,step,code},JSON.stringify(options));
    assert.doesNotMatch(JSON.stringify(result),/a1b2c3d4e5|person@|secret|cookie=|Fatal/);
  }
});

test('session probe rejects non-HTTPS or non-admin destinations without any request',async()=>{
  for (const url of ['http://staging.example/wp-admin/post-new.php?post_type=product','https://staging.example/shop/']) {
    const {fetch,calls} = mock();
    assert.deepEqual(await sessionProbe(fetch,url),{ok:false,step:'config',code:'invalid_admin_url'});
    assert.equal(calls.length,0);
  }
});

test('signed-in session is limited to the configured staging write store and never the live host',async()=>{
  const {stagingDestination} = await import('../desktop/assisted-entry.mjs');
  const staging = {canWrite:true,base:'https://127.0.0.1:8448'};
  assert.equal(stagingDestination(staging,'https://127.0.0.1:8448/wp-admin/post-new.php?post_type=product'),true);
  assert.equal(stagingDestination(staging,'https://menswearwarehouse.com.au/wp-admin/post-new.php?post_type=product'),false);
  assert.equal(stagingDestination(staging,'https://127.0.0.1:8443/wp-admin/post-new.php?post_type=product'),false);
  assert.equal(stagingDestination({canWrite:true,base:'https://127.0.0.1:8448/shop'},'https://127.0.0.1:8448/wp-admin/post-new.php?post_type=product'),false);
  assert.equal(stagingDestination({canWrite:false,base:'https://127.0.0.1:8448'},'https://127.0.0.1:8448/wp-admin/post-new.php?post_type=product'),false);
});
