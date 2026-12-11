import {app, BrowserWindow, session, shell} from 'electron';
import {existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {start,startAdapter} from '../dist/server/index.js';
import {Woo} from '../dist/server/woo.js';
import {registerAssistedEntry} from './assisted-window.mjs';

const here = dirname(fileURLToPath(import.meta.url));
console.info('Workbench desktop is starting.');
let server;
let adapter;
let window;
app.on('window-all-closed',()=>app.quit());
app.on('before-quit',()=>{adapter?.kill();server?.close();});
if (!app.requestSingleInstanceLock()) {
  console.info('Another Workbench desktop instance is already running.');
  app.quit();
}
function launch() {
  const readyTimeout = setTimeout(()=>console.error('Electron is still waiting for Windows to initialise the desktop session.'),10000);
  void app.whenReady().then(()=>{
    clearTimeout(readyTimeout);
    startWorkbench();
  }).catch(error=>{
    console.error('Workbench startup failed:',error.code ?? error.name);
    app.exit(1);
  });
}

function startWorkbench() {
  console.info('Electron is ready. Starting the local Workbench server.');
  const dir = process.env.WOPRO_DATA_DIR || join(process.env.LOCALAPPDATA || app.getPath('appData'),'WoproUnified');
  if (existsSync(join(dir,'settings.env'))) process.loadEnvFile(join(dir,'settings.env'));
  process.env.WOPRO_DATA_DIR = dir;
  const pythonRoot = app.isPackaged ? join(process.resourcesPath,'supplier') : join(here,'..','..');
  const python = process.env.WOPRO_PYTHON || (app.isPackaged ? 'python' : join(pythonRoot,'venv','Scripts','python.exe'));
  const woo = new Woo(process.env);
  const staging = woo.canWrite ? new URL(woo.base) : null;
  server = start();
  server.once('listening',()=>{
    adapter = startAdapter(pythonRoot,python);
    const url = 'http://127.0.0.1:' + (process.env.WOPRO_PORT || 4173);
    session.defaultSession.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
    session.defaultSession.setPermissionCheckHandler(()=>false);
    window=new BrowserWindow({width:1200,height:850,minWidth:680,webPreferences:{
      sandbox:true,contextIsolation:true,nodeIntegration:false,preload:join(here,'assisted-preload.cjs'),
    }});
    registerAssistedEntry(window,url);
    window.webContents.setWindowOpenHandler(({url:target})=>{
      const destination = URL.parse(target);
      const stagingDraft = destination && staging &&
          destination.origin===staging.origin && !destination.username && !destination.password &&
          !destination.hash &&
          destination.pathname===staging.pathname.replace(/\/+$/,'')+'/wp-admin/post.php' &&
          /^\?post=[1-9]\d*&action=edit$/.test(destination.search);
      const supplierImage = destination?.origin==='https://cdn.shopify.com' &&
        !destination.username && !destination.password && destination.pathname.startsWith('/s/files/');
      if (stagingDraft || supplierImage) {
        void shell.openExternal(destination.href).catch(error=>{
          console.error('Could not open the Workbench link in the default browser:',error.message);
        });
      }
      return {action:'deny'};
    });
    window.webContents.on('will-navigate',(event,target)=>{if(new URL(target).origin!==url)event.preventDefault();});
    window.loadURL(url).catch(error=>{
      console.error('The Workbench window could not load:',error.message);
    });
  });
  server.once('error',error=>{
    console.error(error.code==='EADDRINUSE'
      ? 'The local Workbench port is already in use. Stop the browser-mode server before starting Electron.'
      : 'The local Workbench server failed to start ('+(error.code ?? 'unknown error')+').');
    app.exit(1);
  });
}

if (app.hasSingleInstanceLock()) {
  app.on('second-instance',()=>{window?.show();window?.focus();});
  launch();
}
