import React,{useEffect,useRef,useState} from 'react';
import {api,message} from './api.js';
import {matchesCollectionSearch} from './collection-search.js';
import {collectionProgress,type Progress} from './collection-progress.js';

type ProductLink = {url:string;title:string;handle:string;sku:string;image:string;price:string;availability:string;
  vendor?:string;product_type?:string;tags?:string[];description?:string;imageUrls?:string[];
  variants?:{size:string;sku:string;price:string;compare_at_price:string;available:boolean|null}[]};
type CollectionData = {products:ProductLink[];complete?:boolean;pasted?:boolean;source:string;createdAt?:number;requestCount:number;
  pausedUntil:number;refreshAfter:number;expired:boolean;hasCache:boolean;nextPage?:number;orderMismatch?:boolean;limitReached?:boolean;
  importSource?:string;importWarning?:string;summary?:{products:number;variants:number;inStock:number;outOfStock:number;
    unknown:number;onSale:number;duplicateHandles:string[];duplicateSkus:string[];supplierMismatches:string[]};
  retryable:boolean;diagnostic?:{status:number|string;'Retry-After':string;Server:string}};
const hosts:Record<string,string> = {hechter:'hechter.com.au',boston:'bostonclothing.com.au'};
type Marks = Record<string,{status:Progress;updated_at:string}>;
type MergeResult = {records:Marks;preview:{toMarkDone:number;alreadyDone:number;conflicts:number;toMarkPrepared:number}};
type Change = {handle:string;title:string;status:Progress;expected:string|null};

export function Collection({supplier,destination,enabled,onOpen,onPrepare,onBatch,onProductUrl}:{
  supplier:string;destination:string;enabled:boolean;
  onOpen:(url:string,collectionUrl:string)=>Promise<unknown>;onPrepare:(url:string,collectionUrl:string)=>Promise<unknown>;onBatch:()=>void;
  onProductUrl:(url:string)=>void;
}) {
  const [url,setUrl] = useState('https://'+hosts[supplier]+'/collections/new-arrivals?sort_by=manual');
  const [checklist,setChecklist] = useState<CollectionData>();
  const [progress,setProgress] = useState<Marks>();
  const [connected,setConnected] = useState(false);
  const [saving,setSaving] = useState(false);
  const [saveMessage,setSaveMessage] = useState('');
  const [failed,setFailed] = useState<Change[]>([]);
  const [merge,setMerge] = useState<{preview:MergeResult['preview'];marks:Record<string,'done'|'prepared'>}>();
  const [query,setQuery] = useState('');
  const [exclude,setExclude] = useState('');
  const [filter,setFilter] = useState('all');
  const [checked,setChecked] = useState<string[]>([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [importText,setImportText] = useState('');
  const [now,setNow] = useState(Date.now()/1000);
  const active = useRef(true);
  const reading = useRef(0);
  const writing = useRef(false);
  const route = '/suppliers/'+supplier+'/collection-progress';
  useEffect(()=>{
    active.current = true;
    const ticker = setInterval(()=>setNow(Date.now()/1000),1000);
    return ()=>{active.current=false;reading.current++;clearInterval(ticker);};
  },[]);
  useEffect(()=>{
    if(!enabled) return;
    let current = true;
    const timer = setTimeout(async()=>{
      try {
        const parsed = new URL(url.trim());
        const response = await api<CollectionData>('/suppliers/'+supplier+'/collection','POST',{url:parsed.href,mode:'status'});
        if(!current || (!response.hasCache && !response.pausedUntil && !response.refreshAfter)) return;
        setChecklist(previous=>previous ?? response);
      } catch { /* Explicit loading reports validation and connection errors. */ }
    },300);
    return ()=>{current=false;clearTimeout(timer);};
  },[url,supplier,destination,enabled]);
  const products = checklist?.products ?? [];
  const hasProducts = products.length>0;
  function browserMarks():Record<string,Progress> {
    try {
      const parsed = new URL(url.trim());
      const key = 'wopro-collection:'+destination+':'+parsed.origin+parsed.pathname.replace(/\/$/,'');
      return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {};
    } catch {return {};}
  }
  async function syncProgress() {
    if (writing.current) return;
    const read = ++reading.current;
    try {
      const marks = await api<Marks>(route+'?'+new URLSearchParams({url:url.trim()}));
      if (read===reading.current) {setProgress(marks);setConnected(true);}
    } catch {
      if (read===reading.current) setConnected(false);
    }
  }
  useEffect(()=>{
    if (!hasProducts) return;
    const refresh = () => {if (!document.hidden) void syncProgress();};
    void syncProgress();
    const timer = setInterval(refresh,15000);
    window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      reading.current++;
      clearInterval(timer);
      window.removeEventListener('focus',refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[hasProducts,route,url]);
  const fallback = progress===undefined && !connected ? browserMarks() : {};
  const status = (product:ProductLink) => progress===undefined
    ? collectionProgress(fallback,product)
    : (Object.hasOwn(progress,product.handle)?progress[product.handle].status:'pending');
  const filtered = products.filter(product=>matchesCollectionSearch(product,query,exclude)
    && (filter==='all'||status(product)===filter));
  const paused = (checklist?.pausedUntil ?? 0)>now;
  const refreshBlocked = (checklist?.refreshAfter ?? 0)>now;
  const time = (seconds:number) => new Date(seconds*1000).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});

  async function action(run:()=>Promise<unknown>) {
    setBusy(true);setError('');setNotice('');
    try {await run();} catch(error) {setError(message(error));} finally {setBusy(false);}
  }
  async function saveChanges(changes:Change[]) {
    if (!changes.length || writing.current) return;
    writing.current=true;reading.current++;setSaving(true);setSaveMessage('Saving…');
    const errors:Change[] = [];
    let detail = '';
    try {
      for (const {title,...change} of changes) {
        try {
          const record = await api<Marks[string]>(route,'PATCH',{url:url.trim(),...change});
          setProgress(previous=>({...previous,[change.handle]:record}));
        } catch(error) {
          errors.push({title,...change});
          detail = message(error);
        }
      }
      setFailed(errors);
      setSaveMessage(errors.length ? "Couldn't save, try again. "+detail : 'Saved');
    } finally {
      writing.current=false;
      await syncProgress();
      setSaving(false);
    }
  }
  function markMany(items:ProductLink[],value:Progress) {
    return saveChanges(items.map(({handle,title})=>({handle,title,status:value,expected:progress?.[handle]?.updated_at ?? null})));
  }
  async function mergeBrowser(apply:boolean) {
    const legacy = browserMarks();
    const marks = merge?.marks ?? Object.fromEntries(products.flatMap(product=>{
      const value = collectionProgress(legacy,product);
      return value==='done'||value==='prepared'?[[product.handle,value]]:[];
    })) as Record<string,'done'|'prepared'>;
    if (apply) {writing.current=true;reading.current++;}
    try {
      const result = await api<MergeResult>(route+'/merge','POST',{url:url.trim(),marks,apply});
      if (apply) {
        setProgress(result.records);setMerge(undefined);setSaveMessage('Saved');
      } else setMerge({preview:result.preview,marks});
    } finally {
      if (apply) {writing.current=false;await syncProgress();}
    }
  }
  async function load(mode:'load'|'resume'|'refresh'|'json'|'links') {
    const parsed = new URL(url.trim());
    const request = (action:string) => api<CollectionData>('/suppliers/'+supplier+'/collection','POST',{
      url:parsed.href,mode:action,...(action==='json'||action==='links'?{text:importText}:{}),
    });
    const data = await request(mode);
    if(!active.current) return;
    setChecklist(data);setChecked([]);setMerge(undefined);
  }
  async function prepareSelected() {
    const failed:string[] = [];
    const prepared:ProductLink[] = [];
    let count = 0;
    for (const product of products.filter(item=>checked.includes(item.url))) {
      try {
        await onPrepare(product.url,url.trim());
        if(status(product)==='pending') prepared.push(product);
        count++;
      } catch(error) {failed.push(product.title+' — '+message(error));}
    }
    await markMany(prepared,'prepared');
    setNotice(count+' prepared. Open the batch to review the products before submitting.');
    if(failed.length) throw new Error(failed.join('\n'));
  }
  const doneCount = products.filter(p=>status(p)==='done').length;
  const selection = products.filter(product=>checked.includes(product.url));
  const marksDisabled = busy||saving||!connected||failed.length>0;
  const countdown = (until:number) => {
    const seconds = Math.max(0, Math.ceil(until-now));
    return Math.floor(seconds/60)+'m '+seconds%60+'s';
  };
  return <section className="card collection-checklist"><h2>Supplier collection checklist</h2>
    <label>Featured collection URL<input type="url" value={url} disabled={busy||saving||failed.length>0} onChange={e=>{
      reading.current++;setUrl(e.target.value);setChecklist(undefined);setChecked([]);setProgress(undefined);
      setConnected(false);setMerge(undefined);setSaveMessage('');
    }}/></label>
    {URL.parse(url.trim())?.pathname.startsWith('/products/')&&<p>This is a single product link. <button type="button" onClick={()=>onProductUrl(url.trim())}>Open in Find product</button></p>}
    <div className="actions">
      <button disabled={busy||!enabled||!url.trim()||paused||URL.parse(url.trim())?.pathname.startsWith('/products/')} onClick={()=>void action(()=>load('load'))}>Load collection</button>
      <button disabled={busy||!enabled||!checklist||paused||refreshBlocked} onClick={()=>void action(()=>load('refresh'))}>Refresh from supplier</button>
      {checklist&&!checklist.complete&&!checklist.pasted&&!checklist.orderMismatch&&!checklist.limitReached&&(checklist.nextPage||checklist.diagnostic)&&
        <button disabled={busy||paused||!enabled} onClick={()=>void action(()=>load('resume'))}>Resume</button>}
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
      {paused&&<p>Paused until {time(checklist.pausedUntil)} ({countdown(checklist.pausedUntil)}). Retry manually.</p>}
      {refreshBlocked&&<p>Manual refresh available at {time(checklist.refreshAfter)} ({countdown(checklist.refreshAfter)}).</p>}
      {checklist.diagnostic&&<p>Last supplier failure: {checklist.diagnostic.status} · Retry-After: {checklist.diagnostic['Retry-After']||'absent'} · Server: {checklist.diagnostic.Server||'absent'}</p>}
      {checklist.orderMismatch&&<p>The feed repeated a page or its order differs from the pasted list. Check the storefront order before preparing products.</p>}
      {!checklist.complete&&!checklist.pasted&&products.length>0&&<p>Partial collection. Loaded products are saved.</p>}
      <p>Mark a product Done after checking it in WordPress. Progress is shared by windows connected to this Workbench.</p>
      {!connected&&hasProducts&&<p role="status">Progress server unavailable. {progress===undefined?'Showing this browser’s old marks read-only.':'Showing the last shared marks read-only.'}</p>}
      {saveMessage&&<p role="status">{saveMessage}</p>}
      {failed.length>0&&<div className="actions">
        <p>Unsaved: {failed.map(change=>change.title+' ('+change.status+')').join(', ')}</p>
        <button disabled={!connected||busy||saving} onClick={()=>void saveChanges(failed.map(change=>({
          ...change,expected:progress?.[change.handle]?.updated_at ?? null,
        })))}>Retry these changes</button>
        <button disabled={saving} onClick={()=>{setFailed([]);setSaveMessage('Unsaved changes discarded.');}}>Discard unsaved changes</button>
      </div>}
      <button disabled={marksDisabled||!hasProducts} onClick={()=>void action(()=>mergeBrowser(false))}>Merge saved checkmarks from this browser</button>
      {merge&&<div className="actions">
        <p>{merge.preview.toMarkDone} to mark Done · {merge.preview.alreadyDone} already Done · {merge.preview.conflicts} conflicts · {merge.preview.toMarkPrepared} to mark Prepared. Done takes priority in the merge.</p>
        <button disabled={marksDisabled} onClick={()=>void action(()=>mergeBrowser(true))}>Confirm merge</button>
        <button disabled={busy} onClick={()=>setMerge(undefined)}>Cancel merge</button>
      </div>}
      <label>Search collection<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <label>Exclude words<input type="search" value={exclude} onChange={e=>setExclude(e.target.value)} placeholder="e.g. striped"/></label>
      <label>Progress filter<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All</option><option value="pending">Pending</option><option value="prepared">Prepared</option><option value="done">Done</option></select></label>
      <details open><summary>{filtered.length} matching {filtered.length===1?'product':'products'}</summary>
      <div className="actions">
        <button disabled={busy||!filtered.length} onClick={()=>setChecked([...new Set([...checked,...filtered.map(item=>item.url)])])}>Select filtered</button>
        <button disabled={busy||!checked.length} onClick={()=>setChecked([])}>Clear selection</button>
        <button disabled={marksDisabled||!selection.length} onClick={()=>void markMany(selection,'done')}>Mark selected done</button>
        <button disabled={marksDisabled||!selection.length} onClick={()=>void markMany(selection,'pending')}>Mark selected pending</button>
        <button disabled={marksDisabled||!checked.length} onClick={()=>void action(prepareSelected)}>Prepare selected ({checked.length})</button>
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
        <button disabled={marksDisabled} onClick={()=>void action(async()=>{await onOpen(product.url,url.trim());if(status(product)==='pending')await markMany([product],'prepared');})}>Open listing</button>
        <label className="check"><input type="checkbox" disabled={marksDisabled} checked={status(product)==='done'} onChange={e=>void markMany([product],e.target.checked?'done':'pending')}/> Done</label>
        <label>Progress<select disabled={marksDisabled} value={status(product)} onChange={e=>void markMany([product],e.target.value as Progress)}><option value="pending">Pending</option><option value="prepared">Prepared</option><option value="done">Done</option></select></label>
      </div></li>)}</ul>
      </details>
    </>}
  </section>;
}
