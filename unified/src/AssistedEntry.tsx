import React,{useRef,useState} from 'react';
import {message} from './api.js';

type Preview = {id:string;destination:string;editor:string;fields:{label:string;value:string}[];
  images:{name:string;path:string}[];manualDescription:string;variationPrice:string};
type FillResult = {message:string;filled:string[];manualDescription:string;manualShortDescription?:string;variationPrice?:string};
type SizePreview = {id:string;taxonomy:string;matched:{size:string;id:string}[];unmatched:string[]};
type Bridge = {
  preview:(document:unknown,keepWordPressSizes?:boolean)=>Promise<Preview>;
  inspect:()=>Promise<unknown>;
  probeSession:()=>Promise<{ok:boolean;step?:string;code?:string}>;
  confirm:(id:string)=>Promise<FillResult>;
  previewSizes:(sizes:string[])=>Promise<SizePreview>;
  confirmSizes:(id:string)=>Promise<unknown>;
};

export function AssistedEntry({document,supplierSizes}:{document:unknown;supplierSizes:string[]}) {
  const bridge = (window as Window & {assistedEntry?:Bridge}).assistedEntry;
  const [preview,setPreview] = useState<Preview>();
  const [inspection,setInspection] = useState<unknown>();
  const [result,setResult] = useState<FillResult>();
  const [error,setError] = useState('');
  const [probe,setProbe] = useState<{ok:boolean;step?:string;code?:string}>();
  const [busy,setBusy] = useState(false);
  const running = useRef(false);
  const [sizes,setSizes] = useState<SizePreview>();
  const [sizesApplied,setSizesApplied] = useState(false);
  if(!bridge) return <p>Open the Workbench desktop app to use assisted draft entry.</p>;
  async function run(fn:()=>Promise<unknown>) {
    if (running.current) return;
    running.current=true;
    setBusy(true);setError('');
    try {await fn();} catch(error) {setError(message(error));} finally {running.current=false;setBusy(false);}
  }
  return <section><h3>Assisted draft entry</h3>
    <p>Sign in yourself in the separate WordPress window if prompted.</p>
    <div className="actions">
      <button type="button" disabled={busy} onClick={()=>void run(async()=>setInspection(await bridge.inspect()))}>Inspect WordPress editor</button>
      <button type="button" disabled={busy} onClick={()=>void run(async()=>{
        setProbe(undefined);setProbe(await bridge.probeSession());
      })}>Test signed-in connection (read-only)</button>
      <button type="button" disabled={busy} onClick={()=>void run(async()=>{
        setResult(undefined);setPreview(undefined);setPreview(await bridge.preview(document,sizesApplied));
      })}>{sizesApplied?'Preview fields and keep WordPress sizes':'Preview values to fill'}</button>
    </div>
    {busy&&<p role="status">Waiting for the WordPress editor. Complete sign-in if prompted.</p>}
    {error&&<p role="alert" className="error">{error}</p>}
    {probe&&<p role="status">{probe.ok?'Connection test passed: the signed-in WordPress session can read WooCommerce products.':
      'Connection test failed at '+probe.step+': '+probe.code}</p>}
    {inspection!==undefined&&<details open><summary>Editor type and selectors</summary><pre>{JSON.stringify(inspection,null,2)}</pre></details>}
    {supplierSizes.length>0&&<details><summary>Match supplier sizes in WordPress</summary>
      <p>Keep the new-product window open. Choose Variable product, add the existing Sizes attribute, and use Select all in that row to load its terms. Then preview the matches here before saving attributes.</p>
      <button type="button" disabled={busy} onClick={()=>void run(async()=>{
        setSizes(undefined);setSizesApplied(false);setSizes(await bridge.previewSizes(supplierSizes));
      })}>Preview Sizes matches</button>
      {sizes&&<>
        <p>Matched in {sizes.taxonomy}: {sizes.matched.map(term=>term.size).join(', ')||'None'}</p>
        {sizes.unmatched.length>0&&<p>Unresolved in the loaded terms: {sizes.unmatched.join(', ')}</p>}
        <button type="button" disabled={busy||sizesApplied||sizes.unmatched.length>0} onClick={()=>void run(async()=>{
          await bridge.confirmSizes(sizes.id);setSizesApplied(true);
        })}>Apply matched sizes</button>
        {sizesApplied&&<p role="status">Review the selected sizes in WordPress. Tick Used for variations, then save attributes and generate variations yourself.</p>}
      </>}
    </details>}
    {preview&&<>
      <p>{preview.destination} · {preview.editor}</p>
      <dl>{preview.fields.map((field,index)=><React.Fragment key={index}><dt>{field.label}</dt><dd><pre>{field.value}</pre></dd></React.Fragment>)}</dl>
      {preview.variationPrice&&<p>Enter {preview.variationPrice} as the regular price on the applicable variation rows in WordPress.</p>}
      {preview.manualDescription&&<label>Paste this description manually<textarea readOnly value={preview.manualDescription}/></label>}
      {preview.images.length>0&&<ul>{preview.images.map(image=><li key={image.path}>{image.name} · <code>{image.path}</code></li>)}</ul>}
      {preview.editor==='classic'&&preview.fields.some(field=>field.label==='SKU')&&
        <p>If the SKU field is hidden after confirming, open Product data → Inventory. To fill the long description in the same pass, select the description’s Code tab before opening Inventory.</p>}
      <button type="button" disabled={busy||!!result} onClick={()=>void run(async()=>{
        setPreview(undefined);
        try {
          setResult(await bridge.confirm(preview.id));
          setPreview(preview);
        } catch(error) {
          throw new Error(message(error).replace(/^Error invoking remote method '[^']+': Error: /,'')+
            ' Keep the WordPress form open and use the preview button again.');
        }
      })}>Confirm and fill form</button>
    </>}
    {result&&<><p role="status">{result.message}</p>
      {result.filled?.length>0&&<p>Filled {result.filled.join(', ')}.</p>}
      {result.variationPrice&&<p>WordPress is set to Variable product. Enter {result.variationPrice} as the regular price on the applicable variation rows.</p>}
      {result.manualShortDescription&&<label>Paste this short description manually<textarea readOnly value={result.manualShortDescription}/></label>}
      {result.manualDescription&&<label>Paste this description manually<textarea readOnly value={result.manualDescription}/></label>}</>}
  </section>;
}
