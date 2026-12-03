import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {api,message,prefix} from './api.js';
import {ProductForm,blank,type Catalog,type Draft,type Tax} from './ProductForm.js';
import {Supplier} from './Supplier.js';
import {StoreProducts} from './StoreProducts.js';
import './style.css';

type Preview = {previewId:string|null;destinationId?:number;publish?:boolean;rows?:{row:number;error?:string;product?:Draft;variations?:unknown[];attributes?:unknown[]}[];diff?:{field:string;before:unknown;after:unknown}[];valid?:number};
type Job = {id:string;kind:string;created:string;total:number;complete:number;failed:number;skipped:number;pending:number};
type JobDetail = {id:string;items:{position:number;state:string;payload:Draft;error?:string;result?:{id:number;status:string;permalink:string;variationIds?:number[]}}[]};
type Connection = {store:string;writesConfigured:boolean;checkedAt?:string};
const pages = ['Overview','Add product','Bulk import','Supplier import','Store products','Jobs'] as const;
type Page = typeof pages[number];

function Readout({value}:{value:unknown}) {
  return <pre>{typeof value === 'string' ? value : JSON.stringify(value,null,2) ?? '—'}</pre>;
}
function App() {
  const [page,setPage] = useState<Page>('Overview');
  const [connection,setConnection] = useState<Connection>();
  const [catalog,setCatalog] = useState<Catalog>({categories:[],attributes:[],brands:[],tags:[]});
  const [draft,setDraft] = useState<Draft>(blank);
  const [batch,setBatch] = useState<Draft[]>([]);
  const [row,setRow] = useState(0);
  const [file,setFile] = useState<File>();
  const [mapping,setMapping] = useState('{}');
  const [preview,setPreview] = useState<Preview>();
  const [approve,setApprove] = useState(false);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [jobs,setJobs] = useState<Job[]>([]);
  const [jobId,setJobId] = useState('');
  const [job,setJob] = useState<JobDetail>();
  const [defaults,setDefaults] = useState<{price:string;status:string}>({price:'',status:''});
  const clear = () => {setPreview(undefined);setApprove(false);};
  function navigate(name:Page) {setPage(name);clear();setError('');}
  useEffect(()=>{
    api<Connection>('/health').then(async result=>{
      setConnection(result);
      if(result.store) await loadCatalog();
    }).catch(e=>setError(message(e)));
  },[]);
  useEffect(()=>{
    if(page!=='Jobs'&&page!=='Overview')return;
    let active=true;
    async function refresh() {
      try {
        const history = await api<Job[]>('/jobs');
        if(active)setJobs(history);
        if(jobId&&page==='Jobs') {
          const detail=await api<JobDetail>('/jobs/'+jobId);
          if(active)setJob(detail);
        }
      } catch(e) {if(active)setError(message(e));}
    }
    void refresh();
    const timer=setInterval(()=>void refresh(),1800);
    return()=>{active=false;clearInterval(timer);};
  },[jobId,page]);
  async function action(fn:()=>Promise<unknown>) {
    setBusy(true);setError('');
    try {await fn();} catch(e) {setError(message(e));} finally {setBusy(false);}
  }
  async function connect() {
    setConnection(await api<Connection>('/woocommerce/test-connection','POST'));
    await loadCatalog();
  }
  async function loadCatalog() {
    const fields = ['attributes','categories','brands','tags'] as const;
    const results = await Promise.allSettled(fields.map(field=>api<Tax[]>('/woocommerce/'+field)));
    setCatalog(previous=>{
      const next = {...previous};
      results.forEach((result,index)=>{if(result.status==='fulfilled') next[fields[index]]=result.value;});
      return next;
    });
    const failed = results.find(result=>result.status==='rejected');
    if(failed) throw failed.reason;
  }
  async function review(path:string,value?:unknown) {
    const reviewed = await api<Preview>(path,'POST',value);
    setPreview(reviewed);
    setApprove(false);
    if (reviewed.previewId && connection?.writesConfigured && !connection.checkedAt) {
      setConnection(await api<Connection>('/woocommerce/test-connection','POST'));
    }
  }
  async function submit() {
    const result=await api<{id:string}>('/jobs','POST',{previewId:preview?.previewId,publish:approve});
    setJobId(result.id);setJob(undefined);navigate('Jobs');
  }
  function append(rows:Draft[], open=true) {
    if(open) setRow(batch.length);
    setBatch(previous=>[...previous,...rows.filter(row=>!row.sourceId||!previous.some(existing=>existing.sourceId===row.sourceId))]);
    if(open) navigate('Bulk import');
  }
  async function downloadBackup() {
    const response=await fetch(prefix+'/backup',{method:'POST',headers:{'X-Wopro-Request':'1'}});
    if (!response.ok) throw new Error('Database backup failed.');
    const url=URL.createObjectURL(await response.blob());
    const anchor=document.createElement('a');
    anchor.href=url;anchor.download='workspace.sqlite';anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className="layout"><aside><div className="brand">Product Workbench<small>Men’s Wearhouse</small></div>
    <nav aria-label="Workspace">{pages.map(name=><button key={name} aria-current={page===name?'page':undefined} onClick={()=>navigate(name)}>{name}</button>)}</nav>
    </aside><main><header><div><h1>{page==='Overview'?'Product overview':page}</h1><p>{connection?.store?new URL(connection.store).host:'Local workspace'} · {connection?.writesConfigured?'Staging writes configured':'Store writes disabled'}</p></div>
      <button disabled={busy} onClick={()=>void action(connect)}>Test store connection</button></header>
    {busy&&<p role="status" className="notice">Working…</p>}{error&&<p role="alert" className="error">{error}</p>}
    {page==='Overview'&&<>
      <div className="grid metrics">{(['complete','failed','pending'] as const).map((key,i)=><section className="card" key={key}><span>{['Completed','Failed','Pending'][i]}</span><strong>{jobs.reduce((n,j)=>n+Number(j[key]),0)}</strong><small>Recent jobs</small></section>)}</div>
      <section className="card"><h2>Start a workflow</h2><div className="actions">{(['Add product','Bulk import','Supplier import'] as const).map(name=><button key={name} className="primary" onClick={()=>navigate(name)}>{name}</button>)}</div></section>
      <section className="card"><h2>Local workspace</h2><p>{connection?.checkedAt?'Read access confirmed at '+new Date(connection.checkedAt).toLocaleString():'Test the connection to load existing categories and attributes.'}</p><button onClick={()=>void action(downloadBackup)}>Download database backup</button></section>
    </>}
    {page==='Add product'&&<section className="card"><ProductForm draft={draft} catalog={catalog} onChange={v=>{setDraft(v);clear();}}/>
      <button className="primary" disabled={busy} onClick={()=>void action(()=>review('/products/validate',draft))}>Validate and preview</button></section>}
    {page==='Bulk import'&&<>
      <section className="card"><h2>Spreadsheet</h2><div className="actions"><a href={prefix+'/imports/template/csv'}>Download CSV template</a><a href={prefix+'/imports/template/xlsx'}>Download Excel template</a></div>
        <label>Import CSV or Excel<input type="file" accept=".csv,.xlsx" onChange={e=>{setFile(e.target.files?.[0]);clear();}}/></label>
        <label>Column mapping (optional JSON object)<input value={mapping} onChange={e=>{setMapping(e.target.value);clear();}}/></label>
        <button disabled={!file||busy} onClick={()=>void action(async()=>{if(file)await review('/imports/preview?format='+(file.name.toLowerCase().endsWith('.csv')?'csv':'xlsx')+'&mapping='+encodeURIComponent(mapping),file);})}>Preview spreadsheet</button>
      </section>
      <section className="card"><h2>Manual batch</h2><div className="actions"><button onClick={()=>append([blank()])}>Add row</button>
        {batch[row]&&<><button onClick={()=>append([{...batch[row],sku:undefined,sourceId:undefined,variations:batch[row].variations?.map(v=>({...v,sku:undefined}))}])}>Duplicate row</button>
        <button onClick={()=>{setBatch(batch.filter((_,i)=>i!==row));setRow(Math.max(0,row-1));clear();}}>Remove row</button></>}</div>
        {batch.length>0&&<>
          <details><summary>Batch defaults</summary><div className="grid"><label>Default price<input value={defaults.price} onChange={e=>setDefaults({...defaults,price:e.target.value})}/></label><label>Default status<select value={defaults.status} onChange={e=>setDefaults({...defaults,status:e.target.value})}><option value="">Keep current</option><option value="draft">Draft</option><option value="publish">Publish</option></select></label></div>
            <button onClick={()=>{setBatch(batch.map(p=>({...p,regular_price:p.regular_price||defaults.price||undefined,status:(defaults.status||p.status) as Draft['status']})));clear();}}>Apply defaults to batch</button></details>
          <label>Row<select value={row} onChange={e=>setRow(Number(e.target.value))}>{batch.map((p,i)=><option key={i} value={i}>{i+1}. {p.name||'Untitled'}</option>)}</select></label>
          <ProductForm key={row} draft={batch[row]} catalog={catalog} onChange={v=>{setBatch(batch.map((p,i)=>i===row?v:p));clear();}}/>
          <button className="primary" disabled={busy} onClick={()=>void action(()=>review('/products/bulk/preview',batch))}>Validate and preview batch</button>
        </>}
      </section>
    </>}
    {page==='Supplier import'&&<Supplier catalog={catalog} destination={connection?.store ?? ''} onBatch={append} onOpenBatch={()=>navigate('Bulk import')} onPreview={review} onEdit={clear}/>}
    {page==='Store products'&&<StoreProducts catalog={catalog} onPreview={review} onEdit={clear}/>}
    {page==='Jobs'&&<><section className="card"><h2>Recent submissions</h2>{!jobs.length?<p>No submissions yet.</p>:<table><thead><tr><th>Created</th><th>Operation</th><th>Completed</th><th>Failed</th><th>Pending</th></tr></thead><tbody>
      {jobs.map(j=><tr key={j.id}><td>{j.created}</td><td><button onClick={()=>{setJobId(j.id);setJob(undefined);}}>{j.kind}</button></td><td>{j.complete}/{j.total}</td><td>{j.failed}</td><td>{j.pending}</td></tr>)}</tbody></table>}</section>
      {job&&<section className="card"><h2>Submission results</h2><table><thead><tr><th>Row</th><th>Product</th><th>State</th><th>WooCommerce</th></tr></thead><tbody>
        {job.items.map(i=><tr key={i.position}><td>{i.position}</td><td>{i.payload.name??i.payload.sku??'Update'}</td><td>{i.state}{i.error&&<p>{i.error}</p>}</td><td>{i.result&&<>{i.result.id} · {i.result.status}{i.result.status==='draft' && connection?.store ? <> · <a href={connection.store.replace(/\/$/,'')+'/wp-admin/post.php?post='+i.result.id+'&action=edit'} target="_blank" rel="noreferrer">Open draft in WordPress</a></> : i.result.status==='publish' && i.result.permalink?.startsWith('https://') && <> · <a href={i.result.permalink} target="_blank" rel="noreferrer">View</a></>}</>}</td></tr>)}</tbody></table>
        <div className="actions"><a href={prefix+'/jobs/'+job.id+'/report.csv'}>Download report</a><button disabled={busy||!job.items.some(i=>i.state==='failed')} onClick={()=>void action(async()=>{const result=await api<{queued:number}>('/jobs/'+job.id+'/retry','POST');if(!result.queued)throw new Error('No failed rows qualify for automatic retry.');})}>Retry eligible rows</button></div>
      </section>}
    </>}
    {preview&&<section className="card preview"><h2>Review submission</h2>
      {preview.rows?.map(p=><details key={p.row} open={Boolean(p.error)}><summary>Row {p.row} · {p.error?'Needs correction':p.product?.name+' · '+p.product?.status}</summary>{p.error?<p className="error">{p.error}</p>:<Readout value={{...p.product,attributes:p.attributes,variations:p.variations}}/>}</details>)}
      {preview.destinationId&&<p>Image update for WordPress draft #{preview.destinationId}</p>}
      {preview.diff&&<table><thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead><tbody>{preview.diff.map(d=><tr key={d.field}><td>{d.field}</td><td><Readout value={d.before}/></td><td><Readout value={d.after}/></td></tr>)}</tbody></table>}
      {preview.publish&&<label className="check"><input type="checkbox" checked={approve} onChange={e=>setApprove(e.target.checked)}/> I confirm publishing these products to the configured staging store.</label>}
      {preview.previewId&&!connection?.writesConfigured&&<p>WordPress submission requires a configured staging store.</p>}
      {preview.previewId&&connection?.writesConfigured&&!connection.checkedAt&&<p>Test store connection to enable submission.</p>}
      <button className="primary" disabled={busy||!preview.previewId||!connection?.checkedAt||!connection.writesConfigured||(preview.publish&&!approve)} onClick={()=>void action(submit)}>{preview.diff?'Confirm update':'Submit '+(preview.valid??0)+' reviewed '+(preview.valid===1?'row':'rows')}</button>
    </section>}
  </main></div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
