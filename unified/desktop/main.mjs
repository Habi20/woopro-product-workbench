import {app, BrowserWindow, session} from 'electron';
import {existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {start,startAdapter} from '../dist/server/index.js';

const here = dirname(fileURLToPath(import.meta.url));
let server;
let adapter;
let window;
app.on('window-all-closed',()=>app.quit());
app.on('before-quit',()=>{adapter?.kill();server?.close();});
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance',()=>{window?.show();window?.focus();});
  await app.whenReady();
  const dir = process.env.WOPRO_DATA_DIR || join(process.env.LOCALAPPDATA || app.getPath('appData'),'WoproUnified');
  if (existsSync(join(dir,'settings.env'))) process.loadEnvFile(join(dir,'settings.env'));
  process.env.WOPRO_DATA_DIR = dir;
  const pythonRoot = app.isPackaged ? join(process.resourcesPath,'supplier') : join(here,'..','..');
  const python = process.env.WOPRO_PYTHON || (app.isPackaged ? 'python' : join(pythonRoot,'venv','Scripts','python.exe'));
  server = start();
  server.once('listening',()=>{
    adapter = startAdapter(pythonRoot,python);
    const url = 'http://127.0.0.1:' + (process.env.WOPRO_PORT || 4173);
    session.defaultSession.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
    session.defaultSession.setPermissionCheckHandler(()=>false);
    window=new BrowserWindow({width:1200,height:850,minWidth:680,webPreferences:{
      sandbox:true,contextIsolation:true,nodeIntegration:false,
    }});
    window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    window.webContents.on('will-navigate',(event,target)=>{if(new URL(target).origin!==url)event.preventDefault();});
    void window.loadURL(url);
  });
  server.once('error',()=>app.quit());
}
