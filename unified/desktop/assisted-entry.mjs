import {createHash,randomUUID} from 'node:crypto';
import {join,resolve} from 'node:path';
import {mkdir,realpath,lstat,readFile} from 'node:fs/promises';

export function assistedConfig(env, inspection=false) {
  const enabled = env.ASSISTED_ENTRY_ENABLED || 'false';
  if (!['true','false'].includes(enabled)) throw Error('ASSISTED_ENTRY_ENABLED must be true or false.');
  if (enabled === 'false') return null;
  if (!env.WOPRO_DATA_DIR) throw Error('Set a separate WOPRO_DATA_DIR for assisted entry.');
  const url = new URL(env.DESTINATION_ADMIN_URL ?? '');
  if (url.protocol !== 'https:' || url.username || url.password || url.hash ||
      !url.pathname.endsWith('/wp-admin/post-new.php') || url.search !== '?post_type=product') {
    throw Error('DESTINATION_ADMIN_URL must be an HTTPS WordPress new-product admin URL.');
  }
  if (inspection) return {url,directory:resolve(env.WOPRO_DATA_DIR)};
  let map;
  try {map = JSON.parse(env.ASSISTED_ENTRY_FIELD_MAP || '{}');}
  catch {throw Error('ASSISTED_ENTRY_FIELD_MAP must be valid JSON.');}
  const valid = value => value && typeof value === 'object' && !Array.isArray(value);
  if (!valid(map) || !['classic','gutenberg','wpbakery'].includes(map.editor) ||
      typeof map.marker !== 'string' || !map.marker || !valid(map.fields) ||
      !['title','sku','price','shortDescription'].every(key=>typeof map.fields[key]==='string' && map.fields[key].trim()) ||
      typeof map.saveDraft !== 'string' || !map.saveDraft) throw Error('Configure the verified editor marker, field selectors and Save draft selector.');
  if ((map.fields.descriptionHtml !== undefined && typeof map.fields.descriptionHtml !== 'string') ||
      (map.manualButtons !== undefined && (!Array.isArray(map.manualButtons) || map.manualButtons.some(value=>typeof value!=='string')))) {
    throw Error('Optional assisted-entry selectors must be strings.');
  }
  return {url, map, directory:resolve(env.WOPRO_DATA_DIR)};
}

export async function destinationProfile(directory, origin) {
  const key = createHash('sha256').update(origin).digest('hex').slice(0,24);
  const root = await realpath(directory);
  const folder = join(root,'assisted-browser-profile');
  await mkdir(folder,{recursive:true});
  if ((await lstat(folder)).isSymbolicLink() || await realpath(folder)!==folder) throw Error('Invalid browser profile directory.');
  const marker = join(folder,'.assisted-destination');
  const {writeFile} = await import('node:fs/promises');
  try {await writeFile(marker,origin,{flag:'wx'});}
  catch(error) {if(error.code!=='EEXIST') throw error;}
  if ((await lstat(marker)).isSymbolicLink() || await readFile(marker,'utf8') !== origin) {
    throw Error('This Workbench directory belongs to another destination.');
  }
  const profile = join(folder,'session-'+key);
  await mkdir(profile,{recursive:true});
  if ((await lstat(profile)).isSymbolicLink() || await realpath(profile)!==profile) throw Error('Invalid browser profile path.');
  return profile;
}

// The signed-in session may only be used against the configured staging write store (never the live host).
export function stagingDestination(woo, adminUrl) {
  if (!woo?.canWrite || !woo.base) return false;
  const url = new URL(adminUrl);
  return url.href.startsWith(woo.base + '/wp-admin/') && url.origin===new URL(woo.base).origin;
}

// Read-only check that the signed-in Electron profile can call WooCommerce REST with a WordPress nonce.
// Returns only {ok:true} or {ok:false, step, code}. Cookies, nonce and response bodies never leave this function.
export async function sessionProbe(sessionFetch, adminUrl) {
  const url = new URL(adminUrl);
  const marker = url.pathname.lastIndexOf('/wp-admin/');
  if (url.protocol!=='https:' || marker<0) return {ok:false,step:'config',code:'invalid_admin_url'};
  const install = url.origin + url.pathname.slice(0,marker);
  const get = async target=>{
    const response = await sessionFetch(target,{method:'GET',credentials:'include'});
    if (response.type==='opaqueredirect' || (response.status>=300 && response.status<400) || response.status===0) {
      return {response,redirected:true};
    }
    return {response};
  };
  const failure = (step,code)=>({ok:false,step,code});
  // Only a fixed identifier is reported: a Chromium net error (ERR_…), an Error class name, or 'unknown'.
  const thrown = error=>{
    const net = /net::(ERR_[A-Z0-9_]{1,60})\b/.exec(String(error?.message ?? ''))?.[1];
    const code = typeof error?.code==='string' && /^ERR_[A-Z0-9_]{1,60}$/.test(error.code) ? error.code : undefined;
    const name = ['TypeError','AbortError','TimeoutError','RangeError','SyntaxError','Error'].includes(error?.name) ? error.name : 'unknown';
    return 'network_error:'+(net ?? code ?? name);
  };
  const errorCode = async response=>{
    try {
      const body = JSON.parse((await response.text()).slice(0,4096));
      return typeof body?.code==='string' && /^[a-z0-9_]{1,64}$/.test(body.code) ? body.code : 'http_'+response.status;
    } catch {return 'http_'+response.status;}
  };
  let nonce;
  try {
    const {response,redirected} = await get(install+'/wp-admin/admin-ajax.php?action=rest-nonce');
    if (redirected) return failure('nonce','redirected_not_signed_in');
    const text = response.ok ? (await response.text()).trim() : '';
    if (!response.ok || text==='0' || text==='-1') return failure('nonce',response.ok?'not_signed_in_or_cookies_not_sent':'http_'+response.status);
    if (!/^[0-9a-f]{10}$/i.test(text)) return failure('nonce','unexpected_nonce_format');
    nonce = text;
  } catch (error) {return failure('nonce',thrown(error));}
  try {
    const response = await sessionFetch(install+'/wp-json/wc/v3/products?per_page=1',{method:'GET',credentials:'include',
      headers:{'X-WP-Nonce':nonce}});
    nonce = undefined;
    if (response.type==='opaqueredirect' || (response.status>=300 && response.status<400) || response.status===0) {
      return failure('products','redirected');
    }
    if (!response.ok) return failure('products',await errorCode(response));
    let list;
    try {list = await response.json();} catch {return failure('products','invalid_json');}
    return Array.isArray(list) ? {ok:true} : failure('products','unexpected_response_shape');
  } catch (error) {return failure('products',thrown(error));}
}

export function inspectEditor(origin,path) {
  if (location.origin!==origin || location.pathname!==path || location.search!=='?post_type=product') {
    return {error:'The new-product editor is unavailable.'};
  }
  const single = selector=>document.querySelectorAll(selector).length===1;
  const classic = single('#post') && single('#title');
  const block = single('.block-editor') || single('.editor-styles-wrapper');
  const builder = single('#wpb_wpbakery') || single('#vc_ui-panel-edit-element');
  if ((!classic&&!block) || (classic&&block)) return {error:'The editor type could not be identified.'};
  const candidates = {title:'#title',sku:'#_sku',price:'#_regular_price',shortDescription:'#excerpt',descriptionHtml:'#content'};
  const fields = Object.fromEntries(Object.entries(candidates).filter(([,selector])=>single(selector)));
  return {editor:builder?'wpbakery':classic?'classic':'gutenberg',
    marker:builder?(single('#wpb_wpbakery')?'#wpb_wpbakery':'#vc_ui-panel-edit-element'):
      classic?'#post':single('.block-editor')?'.block-editor':'.editor-styles-wrapper',
    fields,saveDraft:single('#save-post')?'#save-post':undefined};
}

export async function assistedPreview(config, listing, {keepWordPressSizes=false}={}) {
  const product = listing?.product;
  if (!product || typeof product.name !== 'string' || !product.name.trim()) throw Error('The listing needs a product title.');
  const {map,directory} = config;
  const priceForVariations = keepWordPressSizes || product.type==='variable';
  const fields = [
    ['Title','title',product.name], ['SKU','sku',product.sku ?? ''],
    ['Regular price','price',priceForVariations ? '' : product.regular_price ?? ''], ['Short description','shortDescription',product.short_description ?? ''],
  ].filter(([, ,value])=>String(value).trim()).map(([label,key,value])=>({label, selector:map.fields[key],value:String(value),kind:'text'}));
  const add = (name,key,entries)=>{
    for (const id of new Set(entries)) {
      const item = Object.hasOwn(map[key] ?? {},id) ? map[key][id] : null;
      if (!item || typeof item.name!=='string' || !item.name || typeof item.selector!=='string' || !item.selector) {
        throw Error(`Missing destination mapping for ${name} ${id}.`);
      }
      fields.push({label:name+' '+item.name,selector:item.selector,value:item.name,kind:'check'});
    }
  };
  add('Category','categories',product.categories ?? []);
  if (!keepWordPressSizes) {
    add('Attribute','attributes',(product.variations ?? []).flatMap(row=>Object.entries(row.terms).map(([id,term])=>id+':'+term)));
  }
  const description = String(product.description ?? '');
  if (description && map.fields.descriptionHtml) fields.push({label:'Long description HTML',selector:map.fields.descriptionHtml,value:description,kind:'html'});
  if (new Set(fields.map(field=>field.selector)).size!==fields.length) throw Error('Each mapped destination field needs a unique selector.');
  const images = [];
  for (const id of product.media ?? []) {
    if (typeof id!=='string' || !/^[0-9a-f-]{36}$/i.test(id)) throw Error('Invalid staged image ID.');
    const path = join(directory,'media',id);
    const metadata = JSON.parse(await readFile(path+'.json','utf8'));
    images.push({path,name:metadata.filename});
  }
  return {id:randomUUID(),destination:config.url.href,editor:map.editor,fields,images,
    manualDescription:map.fields.descriptionHtml?'':description,
    variationPrice:priceForVariations ? String(product.regular_price ?? '') : ''};
}

// Runs only inside the destination editor's isolated world.
export function editorOperation(input) {
  if (location.origin !== input.origin || location.pathname !== input.path || location.search !== '?post_type=product') {
    return {error:'The expected new-product editor is no longer open.'};
  }
  const single = selector=>{
    const all = document.querySelectorAll(selector);
    return all.length===1 ? all[0] : null;
  };
  const visible = element=>!!element?.getClientRects().length;
  if (!single(input.marker)) return {error:'Editor type could not be verified. Check the destination field map.'};
  const name = element => [element.id,element.getAttribute('name'),element.getAttribute('aria-label'),
    element.getAttribute('title'),element instanceof HTMLInputElement ? element.defaultValue : element.textContent].join(' ');
  const forbidden = element=>/publish|update|move.to.trash|submit.for.review|delete|trash/i.test(name(element));
  const safeDraft = element=>element && element===single(input.saveDraft) &&
    /save[ _-]*draft|save[ _-]*post/i.test(name(element)) && !forbidden(element);
  if (!safeDraft(single(input.saveDraft))) return {error:'Save draft could not be identified safely.'};
  const formControl = 'button,input[type=submit],input[type=button],a,[role=button]';
  const allowedButton = element=>input.manualButtons?.some(selector=>element===single(selector))
    && !element.matches('input[type=submit],button[type=submit]');
  const blocked = element=>element && (forbidden(element) ||
    (!safeDraft(element) && !allowedButton(element) && element.matches('button,input[type=submit],input[type=button],a.button,[role=button]')));
  const targets = [];
  const productType = input.editor==='classic' ? single('#product-type') : null;
  const variableProduct = productType instanceof HTMLSelectElement && productType.value==='variable';
  let variationPrice = '';
  for (const field of input.fields) {
    if (variableProduct && field.label==='Regular price') {
      variationPrice = field.value;
      continue;
    }
    const element = single(field.selector);
    if (field.label==='SKU' && element instanceof HTMLInputElement &&
        element.type==='text' && !element.disabled && !element.readOnly && !visible(element)) {
      return {error:'SKU is hidden. In WordPress, open Product data → Inventory to reveal it.',waitingForSku:true};
    }
    const valid = visible(element) && !element.disabled && !element.readOnly &&
      (field.kind==='check' ? element instanceof HTMLInputElement && element.type==='checkbox' :
        field.kind==='html' ? element instanceof HTMLTextAreaElement :
          element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement && ['text','number','search'].includes(element.type));
    if (!valid) {
      if (field.kind==='html' || field.label==='Short description') continue;
      return {error:'A mapped editor field is missing, hidden or ambiguous: '+field.label};
    }
    targets.push({field,element});
  }
  if (input.inspect) return {editor:input.editor,selectors:targets.map(({field})=>field.selector)};
  const stop = event=>{event.preventDefault();event.stopImmediatePropagation();};
  document.addEventListener('click',event=>{if(blocked(event.target.closest?.(formControl))) stop(event);},true);
  document.addEventListener('submit',event=>{if(!safeDraft(event.submitter)) stop(event);},true);
  document.addEventListener('keydown',event=>{
    const target = event.target.closest?.(formControl);
    if ((event.key==='Enter' || event.key===' ') && blocked(target)) stop(event);
    else if (event.key==='Enter' && event.target instanceof HTMLInputElement && event.target.form) stop(event);
  },true);
  for (const {field,element} of targets) {
    const key = field.kind==='check'?'checked':'value';
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element),key).set.call(element,field.kind==='check'?true:field.value);
    element.dispatchEvent(new Event('input',{bubbles:true}));
    element.dispatchEvent(new Event('change',{bubbles:true}));
  }
  return {message:'Review and click Save draft yourself.',filled:targets.map(({field})=>field.label),variationPrice,
    manualDescription:input.fields.find(field=>field.kind==='html'&&!targets.some(target=>target.field===field))?.value ?? '',
    manualShortDescription:input.fields.find(field=>field.label==='Short description'&&!targets.some(target=>target.field===field))?.value ?? ''};
}
