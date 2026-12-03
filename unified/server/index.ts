import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createApp } from './app.js';
import { Data } from './db.js';
import { Woo } from './woo.js';

export function start() {
  const localEnv = fileURLToPath(new URL('../../.env',import.meta.url));
  if (existsSync(localEnv)) process.loadEnvFile(localEnv);
  const port = Number(process.env.WOPRO_PORT || 4173);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid local application port.');
  const dir = resolve(process.env.WOPRO_DATA_DIR || join(process.env.LOCALAPPDATA || homedir(),'WoproUnified'));
  const staticDir = fileURLToPath(new URL('../client',import.meta.url));
  const server = createApp(new Data(dir),new Woo(process.env),process.env,staticDir,port)
    .listen(port,'127.0.0.1',() => console.log('Product workspace available at http://127.0.0.1:' + port));
  return server;
}

export function startAdapter(pythonRoot: string, python: string) {
  process.env.WOPRO_SUPPLIER_TOKEN ||= randomBytes(32).toString('hex');
  const env = {...process.env};
  for (const name of ['WOPRO_WC_KEY','WOPRO_WC_SECRET','WOPRO_WP_USER','WOPRO_WP_APP_PASSWORD']) delete env[name];
  const adapter = spawn(python,['-m','web.unified_adapter'],{cwd:pythonRoot,env,windowsHide:true,stdio:'ignore'});
  adapter.on('error',()=>console.warn('The Python supplier service could not start. Check the configured runtime.'));
  return adapter;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.env.WOPRO_CONFIG_FILE) process.loadEnvFile(process.env.WOPRO_CONFIG_FILE);
  const server = start();
  if (process.env.WOPRO_PROJECT_ROOT) {
    const root = process.env.WOPRO_PROJECT_ROOT;
    server.once('listening',()=>{
      const adapter = startAdapter(root,process.env.WOPRO_PYTHON || join(root,'venv','Scripts','python.exe'));
      process.once('exit',()=>adapter.kill());
      for (const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,()=>{
        adapter.kill();
        server.close(()=>process.exit());
      });
    });
  }
}
