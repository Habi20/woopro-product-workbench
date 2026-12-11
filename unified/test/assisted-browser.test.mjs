import {createServer} from 'node:http';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import {editorOperation} from '../desktop/assisted-entry.mjs';

const browser = process.env.ASSISTED_TEST_BROWSER ||
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

test('offline browser fixture blocks dangerous clicks, keyboard and unidentified submits while allowing manual Save draft',
  {skip:!existsSync(browser),timeout:25000}, async()=>{
    const profile=await mkdtemp(join(tmpdir(),'wopro-editor-fixture-'));
    const fixture=await readFile(new URL('./assisted-editor.html',import.meta.url),'utf8');
    const server=createServer((request,response)=>{
      if(request.url!== '/wp-admin/post-new.php?post_type=product') {response.writeHead(404).end();return;}
      response.setHeader('Content-Type','text/html');
      response.end(fixture+`<script>
        const check = (condition, label) => {if (!condition) throw Error(label);};
        try {
          const run = ${editorOperation.toString()};
          const payload = {origin:location.origin,path:location.pathname,marker:'#post',editor:'classic',saveDraft:'#save-post',
            fields:[{label:'Title',selector:'#title',value:'Fixture title',kind:'text'},
              {label:'Category Shirts',selector:'#shirts',value:'Shirts',kind:'check'},
              {label:'Long description HTML',selector:'#content',value:'<p>Fixture</p>',kind:'html'}]};
          const inspected=run({...payload,inspect:true});
          check(inspected.editor==='classic' && document.querySelector('#title').value==='', 'inspection does not fill');
          check(run(payload).message==='Review and click Save draft yourself.', 'fill succeeds');
          check(document.querySelector('#title').value==='Fixture title' && document.querySelector('#shirts').checked &&
            document.querySelector('#content').value==='<p>Fixture</p>','values filled');
          const blocked=['publish','update','trash','review','unknown'];
          for(const id of blocked) {
            const control=document.getElementById(id);
            let clicked=false;
            control.addEventListener('click',()=>{clicked=true;});
            check(!control.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true})),id+' click cancelled');
            check(!clicked,id+' handler was never called');
            for(const key of ['Enter',' ']) {
              check(!control.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true})),id+' '+key+' cancelled');
            }
          }
          const form=document.querySelector('form');
          check(!document.querySelector('#title').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true})),'implicit keyboard submit cancelled');
          for(const id of ['publish','update','review']) {
            check(!form.dispatchEvent(new SubmitEvent('submit',{submitter:document.getElementById(id),bubbles:true,cancelable:true})),id+' submit cancelled');
          }
          check(!form.dispatchEvent(new SubmitEvent('submit',{bubbles:true,cancelable:true})),'unknown submit cancelled');
          check(form.dispatchEvent(new SubmitEvent('submit',{submitter:document.querySelector('#save-post'),bubbles:true,cancelable:true})),'manual Save draft allowed');
          document.body.dataset.fixture='passed';
        } catch(error) {document.body.dataset.fixture=error.message;}
      </script>`);
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    try {
      const child=spawn(browser,['--headless=new','--disable-gpu','--disable-background-networking',
        '--disable-component-update','--no-first-run','--no-default-browser-check',
        '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--no-proxy-server',
        '--user-data-dir='+profile,'--dump-dom',
        'http://127.0.0.1:'+server.address().port+'/wp-admin/post-new.php?post_type=product'],
        {windowsHide:true,stdio:['ignore','pipe','ignore']});
      const timer=setTimeout(()=>child.kill(),18000);
      let output='';
      child.stdout.setEncoding('utf8').on('data',chunk=>{output+=chunk;});
      try {await once(child,'close');} finally {clearTimeout(timer);}
      assert.match(output,/<body data-fixture="passed"/, output.match(/<body[^>]*>/)?.[0] ?? 'Browser fixture returned no output');
    } finally {
      server.close();
      await rm(profile,{recursive:true,force:true,maxRetries:4,retryDelay:200});
    }
  });
