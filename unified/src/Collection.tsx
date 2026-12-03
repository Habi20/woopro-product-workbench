import React,{useEffect,useRef,useState} from 'react';
import {api,message} from './api.js';
import {matchesCollectionSearch} from './collection-search.js';
import {collectionProgress,markCollectionProduct,mergeCollectionProgress,type Progress} from './collection-progress.js';

type ProductLink = {url:string;title:string;handle:string;sku:string;image:string;price:string;availability:string;
  vendor?:string;product_type?:string;tags?:string[];description?:string;imageUrls?:string[];
  variants?:{size:string;sku:string;price:string;compare_at_price:string;available:boolean|null}[]};
type CollectionData = {products:ProductLink[];complete?:boolean;pasted?:boolean;source:string;createdAt?:number;requestCount:number;
  pausedUntil:number;refreshAfter:number;expired:boolean;hasCache:boolean;nextPage?:number;orderMismatch?:boolean;limitReached?:boolean;
  importSource?:string;importWarning?:string;summary?:{products:number;variants:number;inStock:number;outOfStock:number;
    unknown:number;onSale:number;duplicateHandles:string[];duplicateSkus:string[];supplierMismatches:string[]};
  retryable:boolean;diagnostic?:{status:number|string;'Retry-After':string;Server:string}};
const hosts:Record<string,string> = {hechter:'hechter.com.au',boston:'bostonclothing.com.au'};

export function Collection({supplier,destination,enabled,onOpen,onPrepare,onBatch}:{
  supplier:string;destination:string;enabled:boolean;
  onOpen:(url:string)=>Promise<unknown>;onPrepare:(url:string)=>Promise<unknown>;onBatch:()=>void;
}) {
  const [url,setUrl] = useState('https://'+hosts[supplier]+'/collections/new-arrivals?sort_by=manual');
  const [checklist,setChecklist] = useState<CollectionData>();
  const [progress,setProgress] = useState<Record<string,Progress>>({});
  const [key,setKey] = useState('');
  const [query,setQuery] = useState('');
  const [exclude,setExclude] = useState('');
  const [filter,setFilter] = useState('all');
  const [checked,setChecked] = useState<string[]>([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [importText,setImportText] = useState('');
  const [now,setNow] = useState(Date.now()/1000);
  const stopRetry = useRef<()=>void>(()=>{});
  const [retryWaiting,setRetryWaiting] = useState(false);
  const active = useRef(true);
  useEffect(()=>{
    active.current = true;
    const ticker = setInterval(()=>setNow(Date.now()/1000),1000);
    return ()=>{active.current=false;clearInterval(ticker);stopRetry.current();};
  },[]);
  useEffect(()=>{
    if(!enabled) return;
    let current = true;
    const timer = setTimeout(async()=>{
      try {
        const parsed = new URL(url.trim());
        const response = await api<CollectionData>('/suppliers/'+supplier+'/collection','POST',{url:parsed.href,mode:'status'});
        if(!current || (!response.hasCache && !response.pausedUntil && !response.refreshAfter)) return;
        const storageKey = 'wopro-collection:'+destination+':'+parsed.origin+parsed.pathname.replace(/\/$/,'');
        const merged = mergeCollectionProgress(JSON.parse(localStorage.getItem(storageKey) ?? '{}'),response.products);
        setKey(storageKey);setProgress(merged);setChecklist(previous=>previous ?? response);
      } catch { /* Explicit loading reports validation and connection errors. */ }
    },300);
    return ()=>{current=false;clearTimeout(timer);};
  },[url,supplier,destination,enabled]);
  const products = checklist?.products ?? [];
  const status = (product:ProductLink) => collectionProgress(progress,product);
  const filtered = products.filter(product=>matchesCollectionSearch(product,query,exclude)
    && (filter==='all'||status(product)===filter));
  const paused = (checklist?.pausedUntil ?? 0)>now;
  const refreshBlocked = (checklist?.refreshAfter ?? 0)>now;
  const time = (seconds:number) => new Date(seconds*1000).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});

  async function action(run:()=>Promise<unknown>) {
    setBusy(true);setError('');setNotice('');
    try {await run();} catch(error) {setError(message(error));} finally {setBusy(false);}
  }
  function mark(product:ProductLink,value:Progress) {
    markMany([product],value);
  }
  function markMany(items:ProductLink[],value:Progress) {
    setProgress(previous=>{
      const next = items.reduce((result,product)=>markCollectionProduct(result,product,value),previous);
      localStorage.setItem(key,JSON.stringify(next));
      return next;
    });
  }
  async function load(mode:'load'|'resume'|'refresh'|'json'|'links') {
    const parsed = new URL(url.trim());
    const storageKey = 'wopro-collection:'+destination+':'+parsed.origin+parsed.pathname.replace(/\/$/,'');
    const request = (action:string) => api<CollectionData>('/suppliers/'+supplier+'/collection','POST',{
      url:parsed.href,mode:action,...(action==='json'||action==='links'?{text:importText}:{}),
    });
    let data = await request(mode);
    if(!active.current) return;
    let count = data.requestCount;
    const keepProgress = (products:ProductLink[])=>{
      const merged = mergeCollectionProgress(JSON.parse(localStorage.getItem(storageKey) ?? '{}'),products);
      localStorage.setItem(storageKey,JSON.stringify(merged));
      setProgress(merged);
    };
    keepProgress(data.products);
    setKey(storageKey);setChecklist(data);setChecked([]);
    while (active.current && data.source==='Live' && data.retryable && data.diagnostic && data.pausedUntil) {
      const delay = Math.max(0,data.pausedUntil*1000-Date.now());
      if(delay > 2_147_483_647) break;
      setRetryWaiting(true);
      const retry = await new Promise<boolean>(resolve=>{
        const timer = setTimeout(()=>resolve(true),delay);
        stopRetry.current = ()=>{clearTimeout(timer);resolve(false);};
      });
      stopRetry.current = ()=>{};
      setRetryWaiting(false);
      if(!retry) break;
      data = await request('resume');
      if(!active.current) return;
      count += data.requestCount;
      keepProgress(data.products);
      setChecklist({...data,requestCount:count});
    }
  }
  async function prepareSelected() {
    const failed:string[] = [];
    let count = 0;
    for (const product of products.filter(item=>checked.includes(item.url))) {
      try {
        await onPrepare(product.url);
        if(status(product)!=='done') mark(product,'prepared');
        count++;
      } catch(error) {failed.push(product.title+' — '+message(error));}
    }
    setNotice(count+' prepared. Open the batch to review the products before submitting.');
    if(failed.length) throw new Error(failed.join('\n'));
  }
  const doneCount = products.filter(p=>status(p)==='done').length;
  const selection = products.filter(product=>checked.includes(product.url));
  return <section className="card collection-checklist"><h2>Supplier collection checklist</h2>
    <label>Featured collection URL<input type="url" value={url} disabled={busy} onChange={e=>{setUrl(e.target.value);setChecklist(undefined);setChecked([]);}}/></label>
    <div className="actions">
      <button disabled={busy||!enabled||!url.trim()||paused} onClick={()=>void action(()=>load('load'))}>Load collection</button>
      <button disabled={busy||!enabled||!checklist||paused||refreshBlocked} onClick={()=>void action(()=>load('refresh'))}>Refresh from supplier</button>
      {checklist&&!checklist.complete&&!checklist.pasted&&!checklist.orderMismatch&&!checklist.limitReached&&(checklist.nextPage||checklist.diagnostic)&&
        <button disabled={busy||paused||!enabled} onClick={()=>void action(()=>load('resume'))}>Resume</button>}
      {retryWaiting&&<button onClick={()=>stopRetry.current()}>Cancel retry</button>}
    </div>
    <details><summary>Import collection JSON or product links</summary>
      <label>Collection JSON or text file<input type="file" accept=".json,.txt,application/json,text/plain" disabled={busy} onChange={e=>{
        const file=e.target.files?.[0];
        if(file) void action(async()=>{if(file.size>8_000_000)throw new Error('Collection file exceeds 8 MB.');setImportText(await file.text());});
      }}/></label>
      <label>Paste Shopify JSON, or one product URL or handle per line<textarea value={importText} disabled={busy} onChange={e=>setImportText(e.target.value)}/></label>
      <div className="actions">
        <button disabled={busy||!importText.trim()} onClick={()=>void action(()=>load('json'))}>Import collection JSON</button>
        <button disabled={busy||!importText.trim()} onClick={()=>void action(()=>load('links'))}>Import product links</button>
      </div>
    </details>
    {busy&&<p role="status">Working with the supplier collection…</p>}
    {error&&<p role="alert" className="error" style={{whiteSpace:'pre-line'}}>{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {checklist&&<>
      <p>{products.length} loaded · {products.filter(p=>status(p)==='done').length} done · {products.filter(p=>status(p)==='prepared').length} prepared · {products.filter(p=>status(p)==='pending').length} pending</p>
      {products.length>0&&<progress className="collection-progress" aria-label="Products complete" value={doneCount} max={products.length}/>}
      <p>{checklist.source} · {checklist.requestCount} collection requests{checklist.createdAt?' · Saved '+new Date(checklist.createdAt*1000).toLocaleString():''}{checklist.expired?' · Cache older than 12 hours':''}</p>
      {checklist.source==='Cache'&&checklist.importSource&&<p>Imported from {checklist.importSource}.</p>}
      {checklist.importWarning&&<p role="alert" className="error">{checklist.importWarning}</p>}
      {checklist.summary&&<section>
        <p>{checklist.summary.products} unique products · {checklist.summary.variants} variants · {checklist.summary.inStock} in stock · {checklist.summary.outOfStock} out of stock · {checklist.summary.unknown} unknown · {checklist.summary.onSale} on sale</p>
        {checklist.summary.duplicateHandles.length>0&&<p>Duplicate handles: {checklist.summary.duplicateHandles.join(', ')}. The first row for each handle is shown.</p>}
        {checklist.summary.duplicateSkus.length>0&&<p>Duplicate SKUs: {checklist.summary.duplicateSkus.join(', ')}.</p>}
        {checklist.summary.supplierMismatches.length>0&&<p>Check the selected supplier. These handles or vendor names reference the other supplier: {checklist.summary.supplierMismatches.join(', ')}.</p>}
      </section>}
      {paused&&<p role="status">Paused until {time(checklist.pausedUntil)}.</p>}
      {refreshBlocked&&<p>Manual refresh available at {time(checklist.refreshAfter)}.</p>}
      {checklist.diagnostic&&<p>Last supplier failure: {checklist.diagnostic.status} · Retry-After: {checklist.diagnostic['Retry-After']||'absent'} · Server: {checklist.diagnostic.Server||'absent'}</p>}
      {checklist.orderMismatch&&<p>The feed repeated a page or its order differs from the pasted list. Check the storefront order before preparing products.</p>}
      {!checklist.complete&&!checklist.pasted&&products.length>0&&<p>Partial collection. Loaded products are saved.</p>}
      <p>Rows follow the order returned by the supplier’s collection feed. Mark a product Done after checking it in WordPress. Progress is saved in this browser for this collection and destination.</p>
      <label>Search collection<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <label>Exclude words<input type="search" value={exclude} onChange={e=>setExclude(e.target.value)} placeholder="e.g. striped"/></label>
      <p>{filtered.length} matching products</p>
      <label>Progress filter<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All</option><option value="pending">Pending</option><option value="prepared">Prepared</option><option value="done">Done</option></select></label>
      <div className="actions">
        <button disabled={busy||!filtered.length} onClick={()=>setChecked([...new Set([...checked,...filtered.map(item=>item.url)])])}>Select filtered</button>
        <button disabled={busy||!checked.length} onClick={()=>setChecked([])}>Clear selection</button>
        <button disabled={busy||!selection.length} onClick={()=>markMany(selection,'done')}>Mark selected done</button>
        <button disabled={busy||!selection.length} onClick={()=>markMany(selection,'pending')}>Mark selected pending</button>
        <button disabled={busy||!checked.length} onClick={()=>void action(prepareSelected)}>Prepare selected ({checked.length})</button>
        <button disabled={busy} onClick={onBatch}>Open bulk review</button>
      </div>
      <ul className="collection-rows">{filtered.map(product=><li key={product.url} data-done={status(product)==='done'}><div className="actions">
        <label className="check"><input type="checkbox" disabled={busy} checked={checked.includes(product.url)} onChange={e=>setChecked(e.target.checked?[...checked,product.url]:checked.filter(url=>url!==product.url))}/>{product.title}</label>
        <span>{product.handle}{product.sku?' · '+product.sku:''} · {product.price||'Price unknown'} · {product.availability}</span>
        {product.image&&<a href={product.image} target="_blank" rel="noreferrer">View image</a>}
        {product.variants&&<details><summary>Product details</summary>
          <p>{[product.vendor,product.product_type].filter(Boolean).join(' · ')}</p>
          {product.tags?.length ? <p>Tags: {product.tags.join(', ')}</p> : null}
          {product.description&&<p>{product.description}</p>}
          <ul>{product.imageUrls?.map((url,index)=><li key={index}><a href={url} target="_blank" rel="noreferrer">Image {index+1}</a></li>)}</ul>
          <ul>{product.variants.map((variant,index)=><li key={index}>
            {[variant.size,variant.sku,variant.price,variant.compare_at_price&&'Compare at '+variant.compare_at_price,
              variant.available===null?'Availability unknown':variant.available?'In stock':'Out of stock'].filter(Boolean).join(' · ')}
          </li>)}</ul>
        </details>}
        <button disabled={busy} onClick={()=>void action(async()=>{await onOpen(product.url);if(status(product)==='pending')mark(product,'prepared');})}>Open listing</button>
        <label className="check"><input type="checkbox" disabled={busy} checked={status(product)==='done'} onChange={e=>mark(product,e.target.checked?'done':'pending')}/> Done</label>
        <label>Progress<select disabled={busy} value={status(product)} onChange={e=>mark(product,e.target.value as Progress)}><option value="pending">Pending</option><option value="prepared">Prepared</option><option value="done">Done</option></select></label>
      </div></li>)}</ul>
    </>}
  </section>;
}
