import React, {useEffect,useState} from 'react';
import {api,message} from './api.js';
import {ProductForm,type Catalog,type Draft} from './ProductForm.js';
import {Collection} from './Collection.js';
import {AssistedEntry} from './AssistedEntry.js';

type Hit = {url:string;title?:string;name?:string;sku?:string;colour?:string;color?:string;cached?:boolean};
type Source = {id:string;snapshot:{name:string;sku?:string;url:string;price?:unknown;compare_at_price?:unknown;cached?:boolean}};
type Listing = {id:string;sourceId:string;archived:boolean;document:{product:Draft;seo:Record<string,unknown>;internalNotes:string}};

export function Supplier({catalog,destination,onBatch,onOpenBatch,onPreview,onEdit}:{catalog:Catalog;destination:string;onBatch:(p:Draft[],open?:boolean)=>void;onOpenBatch:()=>void;onPreview:(path:string)=>Promise<void>;onEdit:()=>void}) {
  const [supplier,setSupplier] = useState('hechter');
  const [permissions,setPermissions] = useState<{id:string;name:string;approved:boolean}[]>([]);
  const [url,setUrl] = useState('');
  const [query,setQuery] = useState('');
  const [type,setType] = useState('name');
  const [source,setSource] = useState<Source>();
  const sourcePrice = Number(source?.snapshot.price ?? NaN);
  const compareAt = Number(source?.snapshot.compare_at_price ?? NaN);
  const onSale = Number.isFinite(sourcePrice) && compareAt > sourcePrice && Number.isFinite(compareAt);
  const [hits,setHits] = useState<Hit[]>([]);
  const [colours,setColours] = useState<Hit[]>([]);
  const [selected,setSelected] = useState<string[]>([]);
  const [method,setMethod] = useState('');
  const [listing,setListing] = useState<Listing>();
  const [saved,setSaved] = useState<{id:string;name?:string;sku?:string;archived?:number}[]>([]);
  const [showArchived,setShowArchived] = useState(false);
  const [sourceImages,setSourceImages] = useState<string[]>([]);
  const [supplierSizes,setSupplierSizes] = useState<string[]>([]);
  const [imageIndex,setImageIndex] = useState(0);
  const [imagePreset,setImagePreset] = useState('ecommerce');
  const [imageFormat,setImageFormat] = useState('webp');
  const [profile,setProfile] = useState('v2');
  const [error,setError] = useState('');
  const [copied,setCopied] = useState('');
  const [busy,setBusy] = useState(false);
  const [panel,setPanel] = useState<'find'|'collection'|'saved'|'listing'>('find');
  const [notice,setNotice] = useState('');
  const root = '/suppliers/'+supplier;
  const available = permissions.some(p=>p.id===supplier&&p.approved);
  const loadSaved = () => api<typeof saved>('/listings').then(setSaved);
  const archived = listing?.archived ?? false;
  function changeSupplier(value:string) {
    setSupplier(value);setSource(undefined);setColours([]);setHits([]);setSelected([]);setMethod('');
  }
  const productUrl = (value:string) => {
    const parsed = URL.parse(value.trim());
    if (!parsed || parsed.protocol!=='https:' || parsed.port || parsed.username || parsed.password ||
        !/^\/products\/[a-z0-9_-]+\/?$/i.test(parsed.pathname)) return;
    const id = parsed.hostname==='bostonclothing.com.au'?'boston':parsed.hostname==='hechter.com.au'?'hechter':undefined;
    if (id) return {id,url:parsed.origin+parsed.pathname.replace(/\/$/,'')};
  };
  useEffect(()=>{
    setSourceImages([]);setSupplierSizes([]);setImageIndex(0);
    if (!listing?.id) return;
    let current = true;
    api<{images:string[];sizes:string[]}>('/listings/'+listing.id+'/images').then(result=>{
      if(current){setSourceImages(result.images);setSupplierSizes(result.sizes);}
    })
      .catch(e=>{if(current)setError(message(e));});
    return ()=>{current=false;};
  },[listing?.id]);
  useEffect(()=>{
    api<{suppliers:typeof permissions}>('/suppliers').then(result=>setPermissions(result.suppliers)).catch(e=>setError(message(e)));
    loadSaved().catch(e=>setError(message(e)));
  },[]);
  async function action(fn:()=>Promise<unknown>) {
    setError('');setBusy(true);
    try {await fn();} catch(e) {setError(message(e));} finally {setBusy(false);}
  }
  async function extract(value:string,collectionUrl?:string) {return api<Source>(root+'/scrape','POST',{url:value,collectionUrl});}
  async function load(value:string) {
    const product = productUrl(value);
    if (!product) throw Error('Enter a Hechter or Boston product URL, such as /products/product-name.');
    if (!permissions.some(p=>p.id===product.id&&p.approved)) throw Error('Supplier access is disabled.');
    if (product.id!==supplier) changeSupplier(product.id);
    setSource(await api<Source>('/suppliers/'+product.id+'/scrape','POST',{url:product.url}));
    setUrl(product.url);setColours([]);setSelected([]);setListing(undefined);setMethod('');setPanel('find');onEdit();
  }
  async function prepare(id:string) {return api<Listing>('/supplier-products/'+id+'/listing-drafts','POST');}
  async function prepareCollectionProduct(url:string, collectionUrl:string, open:boolean) {
    const record = await extract(url,collectionUrl);
    const draft = await prepare(record.id);
    if(open) {
      setSource(record);setListing(draft);setColours([]);setSelected([]);setMethod('');setPanel('listing');onEdit();
    } else {
      onBatch([draft.document.product],false);
    }
    await loadSaved();
  }
  async function save() {
    if(!listing) return;
    setListing(await api<Listing>('/listings/'+listing.id,'PATCH',listing.document));
    await loadSaved();
    setNotice('Listing saved.');
  }
  async function stageSupplierImages(current:Listing, indexes:number[]) {
    const media = [...(current.document.product.media ?? [])];
    const failures:string[] = [];
    for (const index of indexes) {
      try {
        const image = await api<{id:string}>('/listings/'+current.id+'/images','POST',{
          index,preset:imagePreset,format:imageFormat,
        });
        media.push(image.id);
      } catch (error) {
        failures.push('Image '+(index+1)+': '+message(error));
      }
    }
    if (media.length !== (current.document.product.media?.length ?? 0)) {
      const document = {...current.document,product:{...current.document.product,media}};
      setListing({...current,document});
      onEdit();
      setListing(await api<Listing>('/listings/'+current.id,'PATCH',document));
    }
    if (failures.length) throw new Error(failures.join(' ')+' Open the original and use Choose files if a download keeps failing.');
  }
  function patch(value:Partial<Listing['document']>) {
    if(listing) setListing({...listing,document:{...listing.document,...value}});
    onEdit();
  }
  useEffect(()=>{
    const shortcut = (event:KeyboardEvent)=>{
      if (event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey ||
          (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable="true"]'))) return;
      if (!event.shiftKey || event.altKey || busy) return;
      if (event.code==='KeyF' && listing && !archived) {
        event.preventDefault();void action(save);
      }
      if (event.code==='KeyH' || event.code==='KeyB') {
        event.preventDefault();changeSupplier(event.code==='KeyH'?'hechter':'boston');setPanel('collection');
      }
      if (event.code==='KeyE') {
        const details = document.querySelectorAll<HTMLDetailsElement>(
          '.supplier-workspace [data-result-section]:not([hidden]) .listing-section, '+
          '.supplier-workspace [data-result-section]:not([hidden]) .collection-checklist > details'
        );
        if (details.length) {
          event.preventDefault();
          const open = !Array.from(details).some(detail=>detail.open);
          details.forEach(detail=>detail.open=open);
        }
      }
    };
    window.addEventListener('keydown',shortcut);
    return ()=>window.removeEventListener('keydown',shortcut);
  });
  return <div className="supplier-workspace">
    <div className="supplier-toolbar card">
      <div className="actions"><button disabled={busy} aria-pressed={supplier==='hechter'} onClick={()=>changeSupplier('hechter')}>Hechter Paris</button>
        <button disabled={busy} aria-pressed={supplier==='boston'} onClick={()=>changeSupplier('boston')}>Boston Clothing</button></div>
      <div className="supplier-panels" role="group" aria-label="Supplier workspace">
        {([['find','Find product'],['collection','Collection checklist'],['saved','Saved listings'],['listing','Destination listing']] as const).map(([id,label])=>
          <button key={id} disabled={busy||(id==='listing'&&!listing)} aria-pressed={panel===id} onClick={()=>setPanel(id)}>{label}</button>)}
      </div>
      <small>Outside a text field: Shift+F Save listing · Shift+H Hechter · Shift+B Boston · Shift+E Expand/collapse</small>
      {notice&&<p role="status">{notice}</p>}
      {error&&<p role="alert" className="error">{error}</p>}
    </div>
    {busy && <p role="status" className="notice">Working with supplier data…</p>}
    <div hidden={panel!=='find'} data-result-section><section className="card"><h2>Find supplier products</h2>
      {!available && <p>Supplier access is disabled in the adapter configuration.</p>}
      <label>Product URL<input type="url" value={url} onChange={e=>setUrl(e.target.value)}/></label>
      <button disabled={busy||!url.trim()} onClick={()=>void action(()=>load(url))}>Extract product</button>
      <div className="grid"><label>Search term<input value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <label>Search by<select value={type} onChange={e=>setType(e.target.value)}><option value="name">Name</option><option value="sku">SKU</option></select></label></div>
      <button disabled={busy||!query||!available} onClick={()=>void action(async()=>setHits((await api<{data:{products:Hit[]}}>(root+'/search','POST',{query,type})).data.products))}>Search supplier</button>
      {hits.some(hit=>hit.cached)&&<p>Results from the saved supplier catalog.</p>}
      {hits.length>0 && <ul>{hits.map((hit,i)=><li key={i}><button disabled={busy||!hit.url} onClick={()=>void action(()=>load(hit.url))}>{hit.title ?? hit.name ?? hit.url} {hit.sku}</button></li>)}</ul>}
    </section>
    {source && <section className="card"><h2>{source.snapshot.name}</h2><p>SKU {source.snapshot.sku || 'unavailable'} · {onSale ? <>Supplier regular price {compareAt.toFixed(2)} · Supplier sale price {sourcePrice.toFixed(2)}</> : <>Supplier price {String(source.snapshot.price || 'unavailable')}</>}</p>
      {source.snapshot.cached&&<p>Saved supplier catalog data. Price and availability may have changed.</p>}
      <details><summary>Original supplier data</summary><pre>{JSON.stringify(source.snapshot,null,2)}</pre></details>
      <div className="actions"><button disabled={busy} onClick={()=>void action(async()=>{setListing(await prepare(source.id));await loadSaved();setPanel('listing');onEdit();})}>Prepare listing draft</button>
        <button disabled={busy} onClick={()=>void action(async()=>{
          const result = await api<{data:{siblings:Hit[];method:string}}>('/supplier-products/'+source.id+'/variants/discover','POST');
          setColours([...new Map(result.data.siblings.filter(hit=>hit.url).map(hit=>[hit.url,hit])).values()]);
          setMethod(result.data.method);setSelected([]);
        })}>Discover colours</button></div>
      {method && <p>Discovery method {method.replaceAll('_',' ')} · {colours.length} suggestions</p>}
      {colours.map(hit=><label className="check" key={hit.url}><input type="checkbox" checked={selected.includes(hit.url)} onChange={e=>setSelected(e.target.checked?[...selected,hit.url]:selected.filter(u=>u!==hit.url))}/>{hit.colour ?? hit.color ?? hit.title ?? hit.name ?? hit.url} {hit.sku}</label>)}
      {selected.length>0 && <button disabled={busy} onClick={()=>void action(async()=>{
        const products:Draft[] = [];
        const failed:string[] = [];
        for (const selectedUrl of selected) {
          try {products.push((await prepare((await extract(selectedUrl)).id)).document.product);}
          catch(e) {failed.push(selectedUrl + ' · ' + message(e));}
        }
        await loadSaved();
        if(failed.length) {setError(failed.join('\n'));return;}
        onBatch(products);
      })}>Review selected colours in bulk</button>}
    </section>}
    </div>
    <div hidden={panel!=='collection'} data-result-section><Collection key={supplier+':'+destination} supplier={supplier} destination={destination} enabled={available}
      onOpen={(url,collection)=>prepareCollectionProduct(url,collection,true)} onPrepare={(url,collection)=>prepareCollectionProduct(url,collection,false)} onBatch={onOpenBatch}
      onProductUrl={value=>{setUrl(value);setPanel('find');}}/></div>
    <div hidden={panel!=='saved'} data-result-section>{saved.length>0 && <section className="card"><label className="check"><input type="checkbox" checked={showArchived} onChange={e=>setShowArchived(e.target.checked)}/> Show archived listings</label><label>Review saved supplier listing<select value={listing?.id ?? ''} onChange={e=>{
      const id=e.target.value;if(id)void action(async()=>{setListing(await api<Listing>('/listings/'+id));setPanel('listing');onEdit();});
    }}><option value="">Choose a listing</option>{saved.filter(item=>!!item.archived===showArchived||item.id===listing?.id).map(item=><option key={item.id} value={item.id}>{item.name || 'Untitled listing'}{item.sku ? ' · '+item.sku : ''}{item.archived?' · Archived':''}</option>)}</select></label></section>}
    {!saved.length&&<p>No saved listings yet.</p>}</div>
    <div hidden={panel!=='listing'} data-result-section>{listing && <section className="card"><h2>Destination listing</h2><fieldset disabled={busy} className="editor">
      {sourceImages.length>0&&<details className="listing-section" open><summary>Supplier images</summary>
        <label>Image<select value={imageIndex} onChange={e=>setImageIndex(Number(e.target.value))}>{sourceImages.map((image,index)=><option key={index} value={index}>Image {index+1} · {image.split('/').at(-1)?.split('?')[0]}</option>)}</select></label>
        {sourceImages[imageIndex]?.startsWith('https://cdn.shopify.com/')&&<a href={sourceImages[imageIndex]} target="_blank" rel="noreferrer">Open original image</a>}
        <label>Image preset<select value={imagePreset} onChange={e=>setImagePreset(e.target.value)}><option value="ecommerce">Product · 800 × 1200</option><option value="web">Web square · 1200 × 1200</option><option value="portrait">Social portrait · 1080 × 1350</option><option value="highResolution">High resolution · 1600 × 2400</option><option value="original">Original dimensions</option></select></label>
        <label>Output format<select value={imageFormat} onChange={e=>setImageFormat(e.target.value)}><option value="webp">WebP</option><option value="jpeg">JPEG</option><option value="png">PNG</option></select></label>
        <div className="actions">
          <button disabled={busy||(listing.document.product.media?.length ?? 0)>=20} onClick={()=>void action(()=>stageSupplierImages(listing,[imageIndex]))}>Stage selected image</button>
          <button disabled={busy||sourceImages.length+(listing.document.product.media?.length ?? 0)>20} onClick={()=>void action(()=>stageSupplierImages(listing,sourceImages.map((_,index)=>index)))}>Stage all supplier images</button>
        </div>
        <p>Staged images are saved to this listing. Preview and confirm to send them to WordPress.</p>
      </details>}
      <details className="listing-section" open><summary>Product details, variations and gallery</summary>
      <ProductForm key={listing.id} draft={listing.document.product} catalog={catalog} supplierSizes={supplierSizes} onChange={product=>patch({product})}/></details>
      <details className="listing-section"><summary>SEO and notes</summary>
      <label>SEO profile<select value={profile} onChange={e=>setProfile(e.target.value)}><option value="v2">V2</option><option value="v1">V1</option></select></label>
      <label>Supplier product details<textarea rows={8} placeholder="Paste Composition, Fit, Care and Specifications from the supplier product page" value={String(listing.document.seo.supplier_details ?? '')} onChange={e=>patch({seo:{...listing.document.seo,supplier_details:e.target.value}})}/></label>
      <button disabled={busy} onClick={()=>void action(async()=>{
        const seo=await api<Record<string,unknown>>('/listings/'+listing.id+'/generate-seo','POST',{profile,detailsText:listing.document.seo.supplier_details ?? ''});
        patch({seo:{...seo,supplier_details:listing.document.seo.supplier_details ?? '',generatedAt:new Date().toISOString()},product:{...listing.document.product,name:String(seo.seo_title ?? listing.document.product.name),description:String(seo.seo_description ?? listing.document.product.description ?? '')}});
      })}>Regenerate listing copy and SEO</button>
      <p>Regeneration updates the fields above and below for review. Click Save listing to keep the new copy.</p>
      {['seo_title','meta_title','meta_description','focus_keyphrase'].map(field=><label key={field}>{field.replaceAll('_',' ')}<input value={String(listing.document.seo[field] ?? '')} onChange={e=>patch({seo:{...listing.document.seo,[field]:e.target.value}})}/></label>)}
      <label>Internal notes<textarea value={listing.document.internalNotes} onChange={e=>patch({internalNotes:e.target.value})}/></label>
      </details>
      {!archived&&<details className="listing-section" open><summary>Assisted draft entry</summary><AssistedEntry key={listing.id+JSON.stringify(listing.document.product)} document={listing.document} supplierSizes={supplierSizes}/></details>}
      <details className="listing-section" open><summary>Copy for WordPress</summary>
        <p>Copy the fields you want to paste into the product editor. Download converted images from the gallery above.</p>
        <p>Disabled copy buttons have no value to copy. Enter the value above or use Regenerate listing copy and SEO, then review the result.</p>
        <div className="actions">{([
          ['Product title',listing.document.product.name],
          ['Description HTML',listing.document.product.description],
          ['Short description',listing.document.product.short_description],
          ['SKU',listing.document.product.sku],
          ['Regular price',listing.document.product.regular_price],
          ['Sale price',listing.document.product.sale_price],
          ['Meta title',listing.document.seo.meta_title],
          ['Meta description',listing.document.seo.meta_description],
          ['Focus keyphrase',listing.document.seo.focus_keyphrase],
        ] as const).map(([label,value])=><button key={label} disabled={busy||typeof value!=='string'||!value.trim()} title={typeof value!=='string'||!value.trim()?label+' is empty':undefined} onClick={()=>void action(async()=>{
          setCopied('');
          const bridge = (window as Window & {assistedEntry?:{copyText?:(text:string)=>Promise<void>}}).assistedEntry;
          if (bridge?.copyText) await bridge.copyText(String(value));
          else await navigator.clipboard.writeText(String(value));
          setCopied(label+' copied.');
        })}>Copy {label.toLowerCase()}</button>)}</div>
        {copied&&<p role="status">{copied}</p>}
      </details>
      <details><summary>SEO decision trace</summary><pre>{JSON.stringify(listing.document.seo,null,2)}</pre></details>
      {archived&&<p>This listing is archived. Restore it to save changes or preview it.</p>}
      <div className="actions"><button disabled={busy||archived} onClick={()=>void action(save)}>Save listing</button>
        <button className="primary" disabled={busy||archived} onClick={()=>void action(async()=>{await save();await onPreview('/listings/'+listing.id+'/preview');})}>Save and preview listing</button>
        <button type="button" disabled={busy} onClick={()=>void action(async()=>{
          const result = await api<{archived:boolean}>('/listings/'+listing.id+'/archive','POST',{archived:!archived});
          setListing({...listing,archived:result.archived});
          await loadSaved();onEdit();
        })}>{archived?'Restore listing':'Archive listing'}</button>
      </div>
    </fieldset></section>}</div>
  </div>;
}
