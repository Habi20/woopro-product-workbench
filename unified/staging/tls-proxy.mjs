import https from 'node:https';
import http from 'node:http';
import {readFileSync} from 'node:fs';
const [keyFile,certFile] = process.argv.slice(2);
const key = readFileSync(keyFile);
const cert = readFileSync(certFile);
https.createServer({key,cert},(incoming,outgoing)=>{
  const proxy=http.request({hostname:'127.0.0.1',port:8480,path:incoming.url,method:incoming.method,
    headers:{...incoming.headers,host:'127.0.0.1:8448','x-forwarded-proto':'https'}},response=>{
    outgoing.writeHead(response.statusCode,response.headers);
    response.pipe(outgoing);
  });
  proxy.on('error',()=>{outgoing.writeHead(502);outgoing.end();});
  incoming.pipe(proxy);
}).listen(8448,'127.0.0.1');
