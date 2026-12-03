import React, {useState} from 'react';
import {api,message} from './api.js';
import type {Catalog} from './ProductForm.js';

type Remote = {id:number;name:string;sku:string;status:string;type:string;permalink:string;description?:string;short_description?:string;regular_price?:string;sale_price?:string;stock_quantity?:number;stock_status?:string;categories?:{id:number}[];tags?:{id:number}[]};
const textFields = ['name','short_description','description','regular_price','sale_price'] as const;

export function StoreProducts({catalog,onPreview,onEdit}:{catalog:Catalog;onPreview:(path:string,fields:unknown)=>Promise<void>;onEdit:()=>void}) {
  const [lookup,setLookup] = useState({search:'',sku:'',id:'',status:'',category:'',type:''});
  const [page,setPage] = useState(1);
  const [pages,setPages] = useState(1);
  const [found,setFound] = useState<Remote[]>();
  const [remote,setRemote] = useState<Remote>();
  const [edit,setEdit] = useState<Record<string,unknown>>({});
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  function change(field:string,value:unknown) {
    setEdit({...edit,[field]:value});onEdit();
  }
  async function action(fn:()=>Promise<unknown>) {
    setBusy(true);setError('');
    try {await fn();} catch(e) {setError(message(e));} finally {setBusy(false);}
  }
  async function open(id:number) {
    setRemote(await api<Remote>('/products/'+id));setEdit({});onEdit();
  }
  async function search(index:number) {
    setRemote(undefined);onEdit();
    if(lookup.id) {setFound(undefined);await open(Number(lookup.id));return;}
    const params = new URLSearchParams(Object.entries(lookup).filter(([field,value])=>field!=='id'&&value));
    params.set('page',String(index));
    const result = await api<{data:Remote[];pages:number}>('/products?'+params);
    setFound(result.data);setPages(result.pages);setPage(index);
  }
  return <section className="card"><h2>Find products</h2>
    <div className="grid">{(['search','sku','id'] as const).map((field,i)=><label key={field}>{['Name','SKU','Product ID'][i]}<input value={lookup[field]} onChange={e=>setLookup({...lookup,[field]:e.target.value})}/></label>)}
      <label>Status<select value={lookup.status} onChange={e=>setLookup({...lookup,status:e.target.value})}><option value="">Any</option><option value="draft">Draft</option><option value="publish">Published</option></select></label>
      <label>Type<select value={lookup.type} onChange={e=>setLookup({...lookup,type:e.target.value})}><option value="">Any</option><option value="simple">Simple</option><option value="variable">Variable</option></select></label>
      <label>Category<select value={lookup.category} onChange={e=>setLookup({...lookup,category:e.target.value})}><option value="">Any</option>{catalog.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    </div>
    <button disabled={busy} onClick={()=>void action(()=>search(1))}>Search store</button>
    {busy && <p role="status">Loading store data…</p>}{error && <p role="alert" className="error">{error}</p>}
    {found && (found.length ? <><table><thead><tr><th>ID</th><th>Product</th><th>SKU</th><th>Status</th></tr></thead><tbody>{found.map(p=><tr key={p.id}><td>{p.id}</td><td><button disabled={busy} onClick={()=>void action(()=>open(p.id))}>{p.name}</button></td><td>{p.sku}</td><td>{p.status}</td></tr>)}</tbody></table>
      <div className="actions"><button disabled={page<=1||busy} onClick={()=>void action(()=>search(page-1))}>Previous</button><span>Page {page} of {pages}</span><button disabled={page>=pages||busy} onClick={()=>void action(()=>search(page+1))}>Next</button></div></> : <p>No matches.</p>)}
    {remote && <section><h3>Edit {remote.name}</h3><p>Product {remote.id} · {remote.type} · {remote.status}</p>
      {textFields.filter(field=>remote.type==='simple'||!field.endsWith('_price')).map(field=><label key={field}>{field.replaceAll('_',' ')}
        <textarea rows={field==='description'?4:1} value={String(edit[field] ?? remote[field] ?? '')} onChange={e=>change(field,e.target.value)}/></label>)}
      <label>Stock quantity<input type="number" min="0" value={String(edit.stock_quantity ?? remote.stock_quantity ?? '')} onChange={e=>change('stock_quantity',e.target.value ? Number(e.target.value) : undefined)}/></label>
      <label>Stock status<select value={String(edit.stock_status ?? remote.stock_status ?? '')} onChange={e=>change('stock_status',e.target.value)}><option value="instock">In stock</option><option value="outofstock">Out of stock</option><option value="onbackorder">On backorder</option></select></label>
      {catalog.categories.length>0 && <label>Categories<select multiple value={((edit.categories as number[]|undefined) ?? remote.categories?.map(c=>c.id) ?? []).map(String)} onChange={e=>change('categories',Array.from(e.currentTarget.selectedOptions,o=>Number(o.value)))}>{catalog.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      {catalog.tags.length>0 && <label>Product tags<select multiple value={((edit.tags as number[]|undefined) ?? remote.tags?.map(tag=>tag.id) ?? []).map(String)} onChange={e=>change('tags',Array.from(e.currentTarget.selectedOptions,o=>Number(o.value)))}>{catalog.tags.map(tag=><option key={tag.id} value={tag.id}>{tag.name}</option>)}</select></label>}
      <button disabled={busy||!Object.keys(edit).length} onClick={()=>void action(()=>onPreview('/products/'+remote.id+'/preview',edit))}>Review product changes</button>
    </section>}
  </section>;
}
