import React, {useEffect,useState} from 'react';
import type {Product} from '../server/model.js';
import {api,message,prefix} from './api.js';

export type Tax = {id:number;name:string;slug?:string;parent?:number};
export type Catalog = {categories:Tax[];attributes:Tax[];brands:Tax[];tags:Tax[]};
export type Draft = Partial<Product>;
export const blank = ():Draft => ({name:'',sku:'',type:'simple',status:'draft',variations:[],media:[]});
const fields = ['name','sku','regular_price','sale_price','slug','stock_quantity','short_description','description'] as const;
const labels = ['Product title','Destination SKU','Regular price','Sale price','Slug','Stock quantity','Short description','Description'];

function sizeKey(size:string) {
  const key = size.trim().toLowerCase();
  return ({small:'s',medium:'m',large:'l',xl:'xl','extra large':'xl',xxl:'2xl',xxxl:'3xl'} as Record<string,string>)[key] ?? key;
}

export function ProductForm({draft,onChange,catalog,supplierSizes=[]}:{draft:Draft;onChange:(draft:Draft)=>void;catalog:Catalog;supplierSizes?:string[]}) {
  const [selectedAttribute,setAttr] = useState<string>();
  const sizeAttributes = catalog.attributes.filter(attribute =>
    [attribute.name,attribute.slug].some(value=>/^(?:pa_)?sizes?$/i.test(value?.trim() ?? '')));
  const suggestedAttribute = supplierSizes.length && sizeAttributes.length===1 ? String(sizeAttributes[0].id) : '';
  const attr = Object.keys(draft.variations?.[0]?.terms ?? {})[0] ?? selectedAttribute ?? suggestedAttribute;
  const [loadedAttribute,setLoadedAttribute] = useState('');
  const [attributeTerms,setTerms] = useState<Tax[]>([]);
  const terms = loadedAttribute===attr ? attributeTerms : [];
  const [termQuery,setTermQuery] = useState('');
  const [extraQuery,setExtraQuery] = useState('');
  const [extra,setExtra] = useState('');
  const [extraTerms,setExtraTerms] = useState<Tax[]>([]);
  const [selectedExtra,setSelectedExtra] = useState<number[]>([]);
  const [preset,setPreset] = useState(false);
  const [outputFormat,setOutputFormat] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const variations = draft.variations ?? [];
  const termSearches = termQuery.toLowerCase().split(',').map(value=>value.trim()).filter(Boolean);
  const media = draft.media ?? [];
  const downloadName = draft.sku?.trim() || draft.name?.trim() || 'product';
  const patch = (value:Draft) => onChange({...draft,...value});
  useEffect(() => {
    if (!attr) return;
    let active = true;
    api<Tax[]>('/woocommerce/attributes/' + attr + '/terms').then(value => {
      if(active) {setTerms(value);setLoadedAttribute(attr);}
    })
      .catch(error => {if(active) setError(message(error));});
    return () => {active = false;};
  },[attr,catalog.attributes]);
  useEffect(() => {
    if (!extra) return;
    let active = true;
    api<Tax[]>('/woocommerce/attributes/' + extra + '/terms').then(value=>{if(active)setExtraTerms(value);})
      .catch(error=>{if(active)setError(message(error));});
    return ()=>{active=false;};
  },[extra]);
  async function addImages(files:FileList|null) {
    if (!files?.length) return;
    setBusy(true);setError('');
    const next = [...media];
    try {
      for (const file of Array.from(files)) {
        if (next.length >= 20) throw new Error('A product can have up to 20 images.');
        const options = new URLSearchParams({filename:file.name,preset:preset?'ecommerce':'original'});
        if (outputFormat) options.set('format',outputFormat);
        const image = await api<{id:string}>('/media?' + options,'POST',file);
        next.push(image.id);
      }
    } catch(error) {setError(message(error));}
    finally {patch({media:next});setBusy(false);}
  }
  function move(index:number, offset:number) {
    const items = [...media];
    [items[index],items[index+offset]] = [items[index+offset],items[index]];
    patch({media:items});
  }
  return <fieldset disabled={busy} className="editor">
    <div className="grid">
      {fields.map((field,i)=><label key={field}>{labels[i]}{field.endsWith('description') ?
        <textarea rows={field==='description'?4:2} value={draft[field] ?? ''} onChange={e=>patch({[field]:e.target.value})}/> :
        <input value={draft[field] ?? ''} onChange={e=>patch({[field]:e.target.value ? field==='stock_quantity' ? Number(e.target.value) : e.target.value : undefined})}/>}</label>)}
      <label>Product type<select value={draft.type ?? 'simple'} onChange={e=>patch({type:e.target.value as Product['type'],variations:[]})}><option value="simple">Simple</option><option value="variable">Variable</option></select></label>
      <label>Status<select value={draft.status ?? 'draft'} onChange={e=>patch({status:e.target.value as Product['status']})}><option value="draft">Draft</option><option value="publish">Publish</option></select></label>
      <label>Stock status<select value={draft.stock_status ?? ''} onChange={e=>patch({stock_status:(e.target.value || undefined) as Product['stock_status']})}><option value="">Store default</option><option value="instock">In stock</option><option value="outofstock">Out of stock</option><option value="onbackorder">On backorder</option></select></label>
      <label>Manage stock<select value={draft.manage_stock===undefined ? '' : String(draft.manage_stock)} onChange={e=>patch({manage_stock:e.target.value==='' ? undefined : e.target.value==='true',...(e.target.value==='false'?{stock_quantity:undefined}:{})})}><option value="">Store default</option><option value="true">Yes</option><option value="false">No</option></select></label>
      {(['categories','brands'] as const).filter(field=>catalog[field].length).map(field=><label key={field}>{field==='categories'?'Categories':'Brands'}<select multiple value={(draft[field] ?? []).map(String)} onChange={e=>patch({[field]:Array.from(e.currentTarget.selectedOptions,o=>Number(o.value))})}>{catalog[field].map(t=><option key={t.id} value={t.id}>{field==='categories'&&t.parent ? (catalog.categories.find(parent=>parent.id===t.parent)?.name ?? '')+' / ' : ''}{t.name}</option>)}</select></label>)}
    </div>
    <section><h3>Product tags</h3>
      {!catalog.tags.length&&<p>Connect to a store with product tags to select them here.</p>}
      <div className="actions">{catalog.tags.map(tag=><label className="check" key={tag.id}>
        <input type="checkbox" checked={(draft.tags ?? []).includes(tag.id)} onChange={e=>patch({tags:e.target.checked?[...(draft.tags ?? []),tag.id]:(draft.tags ?? []).filter(id=>id!==tag.id)})}/>{tag.name}
      </label>)}</div>
    </section>
    {draft.type === 'variable' && <section><h3>Variations</h3>
      {!catalog.attributes.length&&<p>Attribute options come from WooCommerce. Use Test store connection to reload them. If the store has no global attributes, add Size under Products → Attributes in WordPress first.</p>}
      <label>Global attribute<select value={attr} disabled={variations.length>0} onChange={e=>setAttr(e.target.value)}><option value="">Choose an attribute</option>{catalog.attributes.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      {terms.length>0&&<label>Search attribute terms<input type="search" value={termQuery} onChange={e=>setTermQuery(e.target.value)} placeholder="Search terms, e.g. 28, 30, 32"/></label>}
      {supplierSizes.length>0&&Object.keys(variations[0]?.terms ?? {}).length<=1&&<>
        <p>Available supplier sizes: {supplierSizes.join(', ')}</p>
        {!attr&&catalog.attributes.length>0&&<p>Choose the store’s size attribute to match these supplier sizes.</p>}
        {attr&&loadedAttribute===attr&&supplierSizes.some(size=>!terms.some(term=>sizeKey(term.name)===sizeKey(size)))&&
          <p>Missing from this attribute: {supplierSizes.filter(size=>!terms.some(term=>sizeKey(term.name)===sizeKey(size))).join(', ')}. Choose a different size attribute or add these terms in WordPress under Products → Attributes → Configure terms, then test the store connection again.</p>}
        <button type="button" disabled={!attr||loadedAttribute!==attr||!terms.some(term=>supplierSizes.some(size=>sizeKey(term.name)===sizeKey(size)))} onClick={()=>{
          const matches = terms.filter(term=>supplierSizes.some(size=>sizeKey(term.name)===sizeKey(size)));
          const additions = matches.filter(term=>!variations.some(row=>row.terms[attr]===term.id))
            .slice(0,100-variations.length).map(term=>({terms:{[attr]:term.id}}));
          patch({variations:[...variations,...additions]});
        }}>Load supplier sizes</button>
      </>}
      {Object.keys(variations[0]?.terms ?? {}).length<=1&&<div className="actions">{terms.filter(t=>!termSearches.length || termSearches.some(query=>t.name.toLowerCase().includes(query))).map(t=><label className="check" key={t.id}><input type="checkbox" disabled={variations.length>=100&&!variations.some(v=>v.terms[attr]===t.id)} checked={variations.some(v=>v.terms[attr]===t.id)} onChange={e=>patch({variations:e.target.checked?[...variations,{terms:{[attr]:t.id}}]:variations.filter(v=>v.terms[attr]!==t.id)})}/>{t.name}</label>)}</div>}
      {variations.length>0&&catalog.attributes.some(t=>!(t.id in variations[0].terms))&&<details><summary>Add another global attribute</summary>
        <label>Attribute<select value={extra} onChange={e=>{setExtra(e.target.value);setExtraTerms([]);setSelectedExtra([]);}}><option value="">Choose an attribute</option>{catalog.attributes.filter(t=>!(t.id in variations[0].terms)).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        {extraTerms.length>0&&<label>Search additional terms<input type="search" value={extraQuery} onChange={e=>setExtraQuery(e.target.value)}/></label>}
        <div className="actions">{extraTerms.filter(t=>t.name.toLowerCase().includes(extraQuery.trim().toLowerCase())).map(t=><label className="check" key={t.id}><input type="checkbox" checked={selectedExtra.includes(t.id)} onChange={e=>setSelectedExtra(e.target.checked?[...selectedExtra,t.id]:selectedExtra.filter(id=>id!==t.id))}/>{t.name}</label>)}</div>
        <button disabled={!selectedExtra.length||variations.length*selectedExtra.length>100} onClick={()=>{
          patch({variations:variations.flatMap(row=>selectedExtra.map((id,i)=>({...row,sku:i===0?row.sku:undefined,terms:{...row.terms,[extra]:id}})))});
          setExtra('');setExtraTerms([]);setSelectedExtra([]);
        }}>Build {variations.length*selectedExtra.length} combinations</button>
        {variations.length*selectedExtra.length>100&&<p>Select fewer terms. Each product supports up to 100 variations.</p>}
      </details>}
      {variations.length > 0 && <p>Blank prices use the product prices.</p>}
      {variations.map((v,index)=><div className="variation" key={JSON.stringify(v.terms)}>
        <strong>{Object.entries(v.terms).map(([attribute,term])=>attribute===attr ? terms.find(t=>t.id===term)?.name ?? term : (catalog.attributes.find(a=>String(a.id)===attribute)?.name ?? attribute)+' '+term).join(' / ')}</strong>
        {(['sku','regular_price','sale_price','stock_quantity'] as const).map(field=><label key={field}>{field.replaceAll('_',' ')}<input value={v[field] ?? ''} onChange={e=>patch({variations:variations.map((row,i)=>i===index ? {...row,[field]:e.target.value ? field==='stock_quantity' ? Number(e.target.value) : e.target.value : undefined} : row)})}/></label>)}
        <label>Stock status<select value={v.stock_status ?? ''} onChange={e=>patch({variations:variations.map((row,i)=>i===index ? {...row,stock_status:(e.target.value || undefined) as Product['stock_status']} : row)})}><option value="">Store default</option><option value="instock">In stock</option><option value="outofstock">Out of stock</option><option value="onbackorder">On backorder</option></select></label>
        {media.length>0&&<label>Variation image<select value={v.image ?? ''} onChange={e=>patch({variations:variations.map((row,i)=>i===index?{...row,image:e.target.value || undefined}:row)})}><option value="">Use product image</option>{media.map((id,i)=><option key={id} value={id}>Image {i+1}</option>)}</select></label>}
        <button onClick={()=>patch({variations:variations.filter((_,i)=>i!==index)})}>Remove</button>
      </div>)}
    </section>}
    <section><h3>Images staged for WordPress</h3><p>For a new product, the first image becomes the WordPress Product image. Additional images go into the Product gallery in this order. Image updates to existing drafts keep their current featured image and append new images.</p>
      <label className="check"><input type="checkbox" checked={preset} onChange={e=>setPreset(e.target.checked)}/> Apply 800 × 1200 e-commerce preset</label>
      <label>Local image format<select value={outputFormat} onChange={e=>setOutputFormat(e.target.value)}><option value="">Auto · {preset?'JPEG for e-commerce preset':'detect file format'}</option><option value="webp">WebP</option><option value="jpeg">JPEG</option><option value="png">PNG</option></select></label>
      <label>Stage JPEG, PNG or WebP images<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>void addImages(e.target.files)}/></label>
      <div className="gallery">{media.map((id,index)=><div key={id}><img src={prefix+'/media/'+id} alt={index===0?'Featured image':'Gallery image'}/>
        <strong>{index===0?'Product image for new drafts':'Gallery image '+index}</strong>
        <div className="actions"><a href={prefix+'/media/'+id+'?'+new URLSearchParams({download:'1',name:downloadName+'-image-'+(index+1)})} download>Download image {index+1}</a>{index>0&&<button onClick={()=>patch({media:[id,...media.filter(value=>value!==id)]})}>Move to first</button>}<button aria-label="Move earlier" disabled={index===0} onClick={()=>move(index,-1)}>←</button><button aria-label="Move later" disabled={index===media.length-1} onClick={()=>move(index,1)}>→</button><button onClick={()=>patch({media:media.filter(value=>value!==id),variations:variations.map(row=>row.image===id?{...row,image:undefined}:row)})}>Remove</button></div></div>)}</div>
      {busy && <p role="status">Staging images…</p>}{error && <p role="alert">{error}</p>}
    </section>
  </fieldset>;
}
