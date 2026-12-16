import {BrowserWindow,clipboard,ipcMain,session} from 'electron';
import {randomUUID} from 'node:crypto';
import {assistedConfig,assistedPreview,destinationProfile,editorOperation,inspectEditor,sessionProbe,stagingDestination} from './assisted-entry.mjs';
import {Woo} from '../dist/server/woo.js';
import {sizeSelection} from './assisted-sizes.mjs';

export function registerAssistedEntry(workbench, localOrigin) {
  let pending;
  let active;
  let inspectedWindow;
  let sizePreview;
  const requireLocal = event=>{
    const sender = event.senderFrame;
    if (!sender || event.sender !== workbench.webContents || sender.parent || new URL(sender.url).origin!==localOrigin) {
      throw Error('Assisted entry is available from the local Workbench only.');
    }
  };
  ipcMain.handle('workbench:copy-text',(event,text)=>{
    requireLocal(event);
    if (typeof text!=='string' || text.length>1_000_000) throw Error('This text cannot be copied.');
    clipboard.writeText(text);
  });
  ipcMain.handle('assisted-entry:preview',async(event,document,keepWordPressSizes)=>{
    requireLocal(event);
    pending = undefined;
    const config = assistedConfig(process.env);
    if (!config) throw Error('Enable assisted entry in this destination’s settings first.');
    const keepSizes = keepWordPressSizes===true;
    if (keepSizes && (!active || active!==inspectedWindow || active.isDestroyed() || active.webContents.getURL()!==config.url.href)) {
      throw Error('Keep the inspected WordPress editor open to preserve its sizes.');
    }
    const window = keepSizes ? active : undefined;
    pending = {config,preview:await assistedPreview(config,document,{keepWordPressSizes:keepSizes}),window};
    return pending.preview;
  });
  ipcMain.handle('assisted-entry:confirm',async(event,id)=>{
    requireLocal(event);
    if (!pending || id!==pending.preview.id) throw Error('This preview was already used or replaced. Keep the WordPress window open and preview the fields again.');
    const {config,preview,window} = pending;
    pending = undefined;
    if (window && (window!==active || window.isDestroyed())) throw Error('The WordPress form with your sizes was closed. Preview again.');
    if (inspectedWindow && active===inspectedWindow && !active.isDestroyed()) {
      if (active.webContents.getURL()!==config.url.href) throw Error('The inspected new-product page is no longer open.');
      active.focus();
      const result = await fill(active,config,preview);
      inspectedWindow = undefined;
      return result;
    }
    return open(config,preview);
  });
  ipcMain.handle('assisted-entry:inspect',async(event)=>{
    requireLocal(event);
    const config = assistedConfig(process.env,true);
    if(!config) throw Error('Enable assisted entry in this destination’s settings first.');
    return open(config);
  });
  ipcMain.handle('assisted-entry:session-probe',async(event)=>{
    requireLocal(event);
    const config = assistedConfig(process.env,true);
    if (!config) throw Error('Enable assisted entry in this destination’s settings first.');
    if (!stagingDestination(new Woo(process.env),config.url.href)) return {ok:false,step:'config',code:'not_staging_write_destination'};
    const win = active;
    if (!win || win.isDestroyed() || new URL(win.webContents.getURL()).origin!==config.url.origin) {
      return {ok:false,step:'window',code:'open_and_sign_in_first'};
    }
    // Only the signed-in window's own isolated session is used. GET requests only.
    const ses = win.webContents.session;
    const result = await sessionProbe((target,init)=>{
      if (init?.method!=='GET' || new URL(target).origin!==config.url.origin) throw Object.assign(Error('blocked'),{code:'ERR_BLOCKED_BY_WORKBENCH'});
      return ses.fetch(target,init);
    },config.url.href);
    console.info('Assisted connection test:',result.ok?'ok':result.step+' '+result.code);
    return result;
  });
  const runSizes = async (window,config,sizes,confirmed)=>{
    if (!window || window.isDestroyed() || window.webContents.getURL()!==config.url.href) {
      throw Error('Use Inspect WordPress editor and keep the new-product window open.');
    }
    const input = {origin:config.url.origin,path:config.url.pathname,sizes,confirmed};
    const result = await window.webContents.executeJavaScriptInIsolatedWorld(1001,[{
      code:`(${sizeSelection.toString()})(${JSON.stringify(input)})`,
    }]);
    if (result.error) throw Error(result.error);
    return result;
  };
  ipcMain.handle('assisted-entry:preview-sizes',async(event,sizes)=>{
    requireLocal(event);
    sizePreview = undefined;
    const config = assistedConfig(process.env,true);
    if (!config || !Array.isArray(sizes) || sizes.length>100 ||
        !sizes.length || sizes.some(size=>typeof size!=='string' || !size.trim() || size.length>60)) {
      throw Error('Load a listing with supplier sizes first.');
    }
    const window = active;
    const requested = [...new Set(sizes.map(size=>size.trim()))];
    const result = await runSizes(window,config,requested);
    const id = randomUUID();
    sizePreview = {id,window,config,requested,result};
    return {...result,id};
  });
  ipcMain.handle('assisted-entry:confirm-sizes',async(event,id)=>{
    requireLocal(event);
    const confirmed = sizePreview;
    sizePreview = undefined;
    if (!confirmed || confirmed.id!==id || confirmed.window!==active) throw Error('Preview the Sizes matches again.');
    return runSizes(active,confirmed.config,confirmed.requested,confirmed.result);
  });
  let opening = false;
  async function fill(win,config,preview) {
    const input = {origin:config.url.origin,path:config.url.pathname,editor:config.map.editor,
      marker:config.map.marker,saveDraft:config.map.saveDraft,manualButtons:config.map.manualButtons,fields:preview.fields};
    const run = payload=>win.webContents.executeJavaScriptInIsolatedWorld(1001,[{
      code:`(${editorOperation.toString()})(${JSON.stringify(payload)})`,
    }]);
    const deadline = Date.now()+15000;
    const skuDeadline = Date.now()+90000;
    let inspected;
    do {
      if(win.isDestroyed() || win.webContents.getURL()!==config.url.href) {
        throw Error('The editor closed or the session expired. Start a new preview.');
      }
      inspected = await run({...input,inspect:true});
      if (!inspected.error) {
        const result = await run(input);
        if (result.error) throw Error(result.error);
        return result;
      }
      await new Promise(resolve=>setTimeout(resolve,500));
    } while(Date.now()<(inspected.waitingForSku ? skuDeadline : deadline));
    throw Error(inspected.error);
  }
  async function open(config,preview) {
    if (opening || active && !active.isDestroyed()) throw Error('Finish or close the current assisted entry window first.');
    opening = true;
    let profile;
    try {profile = await destinationProfile(config.directory,config.url.origin);}
    finally {opening=false;}
    const storeSession = session.fromPath(profile);
    storeSession.webRequest.onBeforeRequest((request,reply)=>{
      const target = new URL(request.url);
      reply({cancel:['http:','https:','ws:','wss:'].includes(target.protocol)&&target.origin!==config.url.origin});
    });
    storeSession.setPermissionRequestHandler((_contents,_permission,done)=>done(false));
    storeSession.setPermissionCheckHandler(()=>false);
    storeSession.removeAllListeners('will-download');
    storeSession.on('will-download',event=>event.preventDefault());
    const win = new BrowserWindow({width:1250,height:900,show:true,webPreferences:{
      session:storeSession,sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,devTools:false,
    }});
    active = win;
    win.removeMenu();
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    const restrict = (navigation,legacyUrl)=>{
      const target = navigation.url ?? legacyUrl;
      if (!target || new URL(target).origin!==config.url.origin) navigation.preventDefault();
    };
    win.webContents.on('will-navigate',restrict);
    win.webContents.on('will-redirect',restrict);
    win.webContents.on('will-frame-navigate',restrict);
    return new Promise((done,reject)=>{
      let finished = false;
      let attempted = false;
      const finish = (error,result)=>{
        if(finished) return;
        finished = true;
        clearTimeout(timeout);
        if(error) reject(Error(error)); else done(result);
      };
      const timeout = setTimeout(()=>finish('The new-product page did not become ready. Finish signing in and check that your account can open Products → Add New. Close the window before trying again.'),300_000);
      win.once('closed',()=>finish('The assisted entry window was closed.'));
      let resumed = false;
      const onPageReady = async()=>{
        if(finished || attempted) return;
        const current = new URL(win.webContents.getURL());
        if(current.origin!==config.url.origin) return;
        if(current.pathname.endsWith('/wp-login.php')) return;
        if(current.href!==config.url.href) {
          const adminPath = config.url.pathname.slice(0, config.url.pathname.lastIndexOf('/')+1);
          if(!current.pathname.startsWith(adminPath)) return;
          if(resumed) {
            const landed = current.pathname===config.url.pathname
              ? 'the new-product path with different page parameters'
              : current.pathname;
            return finish('WordPress redirected away from Products → Add New and landed on '+landed+'.');
          }
          resumed = true;
          void win.loadURL(config.url.href).catch(error=>{
            if(error.code!=='ERR_ABORTED') finish('Could not open the product editor after sign-in.');
          });
          return;
        }
        attempted = true;
        if(!preview) {
          try {
            const deadline = Date.now()+15000;
            let result;
            do {
              if(finished || win.isDestroyed() || win.webContents.getURL()!==config.url.href) {
                return finish('The editor changed or closed during inspection.');
              }
              result = await win.webContents.executeJavaScriptInIsolatedWorld(1001,[{
                code:`(${inspectEditor.toString()})(${JSON.stringify(config.url.origin)},${JSON.stringify(config.url.pathname)})`,
              }]);
              if (!result.error && result.saveDraft && ['title','sku','price','shortDescription'].every(field=>result.fields[field])) break;
              await new Promise(resolve=>setTimeout(resolve,500));
            } while(Date.now()<deadline);
            if (!result.error) inspectedWindow = win;
            finish(result.error,result);
          } catch {finish('The editor changed or closed during inspection.');}
          return;
        }
        try {
          finish(undefined,await fill(win,config,preview));
        } catch(error) {finish(error.message);}
      };
      win.webContents.on('dom-ready',onPageReady);
      void win.loadURL(config.url.href).catch(error=>{
        if(error.code!=='ERR_ABORTED') finish('The destination editor could not be opened ('+
          (/^ERR_[A-Z0-9_]{1,60}$/.test(error.code ?? '') ? error.code : 'UNKNOWN')+').');
      });
    });
  }
}
