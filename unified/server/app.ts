import express, { type ErrorRequestHandler } from 'express';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { Agent, ProxyAgent, fetch as supplierFetch } from 'undici';
import { z } from 'zod';
import { Data } from './db.js';
import { Woo, Failure } from './woo.js';
import { Workflow } from './workflow.js';
import { csv, parseImport, template } from './spreadsheets.js';
import { hash } from './model.js';
import {ChecklistProgress,productHandle,progressStatus} from './checklist-progress.js';

const uuid = z.string().uuid();
const numericId = z.coerce.number().int().positive().safe();
const supplier = z.enum(['hechter','boston']);
const raw = express.raw({type:'application/octet-stream',limit:'10mb'});

export function createApp(data: Data, woo: Woo, env: NodeJS.ProcessEnv, staticDir: string, port: number) {
  const app = express();
  const workflow = new Workflow(data,woo);
  const origin = 'http://127.0.0.1:' + port;
  const token = randomBytes(32).toString('hex');
  const api = express.Router();
  const proxyUrl = env.SUPPLIER_PROXY_URL?.trim() || env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy;
  const supplierDispatcher = proxyUrl ? new ProxyAgent(proxyUrl) : new Agent();
  app.disable('x-powered-by');
  app.use((req,res,next) => {
    if (req.get('host') !== new URL(origin).host || (req.get('origin') && req.get('origin') !== origin) ||
        req.get('sec-fetch-site') === 'cross-site') return res.status(403).json({error:'Open the local application directly.'});
    res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'self'; img-src 'self' blob: data:; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});
    next();
  });
  app.get('/',(_req,res) => {
    res.cookie('wopro',token,{httpOnly:true,sameSite:'strict',path:'/'});
    res.sendFile(join(staticDir,'index.html'));
  });
  app.use('/api/v1', (req,res,next) => {
    const authenticated = req.get('cookie')?.split(/;\s*/).includes('wopro=' + token);
    const modifying = !['GET','HEAD'].includes(req.method);
    if (!authenticated || (modifying && (req.get('origin') !== origin || req.get('x-wopro-request') !== '1'))) {
      return res.status(403).json({error:'Local session required. Reload the workspace.'});
    }
    next();
  }, (req,res,next) => {
    const limit = /^\/suppliers\/(hechter|boston)\/collection\/?$/.test(req.path) ? '10mb' : '2mb';
    express.json({limit})(req,res,next);
  }, api);

  api.get('/health',(_req,res) => res.json({status:'ok',store:woo.base,writesConfigured:woo.canWrite}));
  api.post('/woocommerce/test-connection',async (_req,res) => {
    res.json(await woo.test());
    if (woo.canWrite) void workflow.run();
  });
  for (const taxonomy of ['categories','attributes','brands','tags']) {
    api.get('/woocommerce/' + taxonomy,async (_req,res) => {
      try { res.json(await workflow.tax(taxonomy)); }
      catch (error) {
        if (taxonomy === 'brands' && error instanceof Failure && error.status === 404) res.json([]);
        else throw error;
      }
    });
  }
  api.get('/woocommerce/attributes/:id/terms',async (req,res) => res.json(await workflow.tax('attributes/' + numericId.parse(req.params.id) + '/terms')));
  api.get('/products',async (req,res) => {
    const filters = z.object({search:z.string().max(150).optional(),sku:z.string().max(100).optional(),category:z.string().regex(/^\d+$/).optional(),
      type:z.enum(['simple','variable']).optional(),status:z.enum(['draft','publish','any']).optional(),page:z.coerce.number().int().positive().max(1000).default(1)}).parse(req.query);
    const query = Object.fromEntries(Object.entries(filters).filter((entry):entry is [string,string|number] => entry[1] !== undefined));
    res.json(await woo.call('products',{status:'any',...query,per_page:30}));
  });
  api.get('/products/:id',async (req,res) => res.json((await woo.call('products/' + numericId.parse(req.params.id))).data));
  api.post('/products/validate',async (req,res) => res.json(await workflow.preview([req.body])));
  api.post('/products/bulk/preview',async (req,res) => res.json(await workflow.preview(z.array(z.unknown()).min(1).max(500).parse(req.body))));
  api.post('/products/:id/preview',async (req,res) => res.json(await workflow.editPreview(numericId.parse(req.params.id),req.body)));
  api.post(['/products','/products/bulk','/imports','/jobs'],(req,res) => {
    if (!woo.canWrite) throw new Failure('Store writes are disabled.',403,'write_disabled');
    const body = z.strictObject({previewId:uuid,publish:z.boolean().default(false)}).parse(req.body);
    const id = data.confirm(body.previewId,woo.base,body.publish);
    res.status(202).json({id});
    void workflow.run();
  });
  api.get('/jobs',(_req,res) => res.json(data.db.prepare(`
    SELECT j.*,count(i.position) AS total,
    sum(i.state='complete') AS complete,sum(i.state='failed') AS failed,sum(i.state='skipped') AS skipped,
    sum(i.state IN ('working','queued')) AS pending FROM jobs j JOIN items i ON i.job=j.id
    WHERE j.store=? GROUP BY j.id ORDER BY j.rowid DESC LIMIT 100
  `).all(woo.base)));
  api.get(['/jobs/:id','/imports/:id'],(req,res) => res.json(data.job(uuid.parse(req.params.id),woo.base)));
  api.post(['/jobs/:id/retry','/imports/:id/retry'],(req,res) => {
    if (!woo.canWrite) throw new Failure('Store writes are disabled.',403,'write_disabled');
    res.json({queued:data.retry(uuid.parse(req.params.id),woo.base)});
    void workflow.run();
  });
  api.get('/jobs/:id/report.csv',(req,res) => {
    const job = data.job(uuid.parse(req.params.id),woo.base);
    res.attachment('import-report.csv').send(csv([['row','sku','state','product_id','variation_ids','status','permalink','error'],...job.items.map(i =>
      [i.position,i.payload.sku,i.state,i.result?.id,i.result?.variationIds,i.result?.status,i.result?.permalink,i.error])]));
  });
  api.get('/imports/template/:format',async (req,res) => {
    const format = z.enum(['csv','xlsx']).parse(req.params.format);
    res.attachment('products-v1.' + format).send(await template(format));
  });
  api.post('/imports/preview',raw,async (req,res) => {
    const format = z.enum(['csv','xlsx']).parse(req.query.format);
    if (!Buffer.isBuffer(req.body)) throw new Failure('Select a CSV or XLSX file.');
    let mapping = {};
    try { mapping = z.record(z.string().max(60),z.string().max(120)).parse(JSON.parse(String(req.query.mapping ?? '{}'))); }
    catch { throw new Failure('Column mapping must be a JSON object of source header names.'); }
    let input;
    try { input = await parseImport(req.body,format,mapping); }
    catch (error) { throw error instanceof Failure ? error : new Failure('Could not read the spreadsheet.'); }
    const results = await workflow.preview(input.rows.map(row => row.error ? undefined : row.input),input.rows.map(row => row.sourceRow));
    res.json({...results,columns:input.columns,rows:results.rows.map((row,index) => ({
      ...row,row:input.rows[index].sourceRow,...(input.rows[index].error ? {error:input.rows[index].error} : {}),
    }))});
  });
  const presets = { ecommerce:[800,1200], web:[1200,1200], portrait:[1080,1350], highResolution:[1600,2400] } as const;
  async function stageImage(buffer: Buffer, name: string, preset: keyof typeof presets | 'original', output?: 'jpeg'|'png'|'webp') {
    const image = sharp(buffer,{limitInputPixels:25_000_000});
    const metadata = await image.metadata().catch(() => { throw new Failure('The image could not be decoded.'); });
    const format = z.enum(['jpeg','png','webp']).safeParse(metadata.format);
    if (!format.success || !metadata.width || !metadata.height || (metadata.pages ?? 1) > 1) throw new Failure('Use a static JPEG, PNG or WebP image.');
    const fileFormat = output ?? (preset === 'ecommerce' ? 'jpeg' : format.data);
    image.rotate();
    if (preset !== 'original') {
      const [width,height] = presets[preset];
      image.resize(width,height,{fit:'contain',background:'#ffffff'});
    }
    const {data:processed,info} = await image.toFormat(fileFormat,{quality:preset==='web'?75:85}).toBuffer({resolveWithObject:true})
      .catch(() => { throw new Failure('The image could not be processed.'); });
    const filename = (name.replace(/\.[^.]+$/,'').replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,100) || 'image') + '.' + (fileFormat === 'jpeg' ? 'jpg' : fileFormat);
    const id = randomUUID();
    const dir = join(data.dir,'media');
    await mkdir(dir,{recursive:true});
    await writeFile(join(dir,id + '.original'),buffer);
    await writeFile(join(dir,id),processed);
    await writeFile(join(dir,id + '.json'),JSON.stringify({filename,mime:'image/' + fileFormat,
      checksum:createHash('sha256').update(buffer).digest('hex'),width:info.width,height:info.height}));
    return {id,filename};
  }
  const imageOptions = z.object({preset:z.enum(['original','ecommerce','web','portrait','highResolution']).default('original'),format:z.enum(['jpeg','png','webp']).optional()});
  api.post('/media',raw,async (req,res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new Failure('Select an image.');
    const name = z.string().max(255).parse(req.query.filename);
    const {preset,format} = imageOptions.parse(req.query);
    res.status(201).json(await stageImage(req.body,name,preset,format));
  });
  api.get('/media/:id',async (req,res) => {
    const id = uuid.parse(req.params.id);
    try {
      const meta = JSON.parse(await readFile(join(data.dir,'media',id + '.json'),'utf8'));
      const bytes = await readFile(join(data.dir,'media',id));
      if (req.query.download === '1') {
        const fallback = typeof req.query.name === 'string'
          ? req.query.name.replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,100) : '';
        const opaque = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:webp|png|jpe?g)$/i.test(meta.filename);
        const extension = /\.(?:webp|png|jpe?g)$/i.exec(meta.filename)?.[0];
        res.attachment(opaque && fallback && extension ? fallback + extension : meta.filename);
      }
      res.type(meta.mime).send(bytes);
    } catch { throw new Failure('Image not found.',404); }
  });

  async function adapter(path: string, body?: unknown): Promise<Record<string,unknown>> {
    if (!env.WOPRO_SUPPLIER_TOKEN || env.WOPRO_SUPPLIER_TOKEN.length < 32) throw new Failure('Start the supplier adapter with a shared token.',503,'configuration');
    const port = z.coerce.number().int().min(1024).max(65535).parse(env.WOPRO_SUPPLIER_PORT || 4174);
    const headers: Record<string,string> = {Authorization:'Bearer ' + env.WOPRO_SUPPLIER_TOKEN};
    const payload = body instanceof FormData ? body : JSON.stringify(body);
    if (typeof payload === 'string') headers['Content-Type'] = 'application/json';
    let response: Response;
    try {
      response = await fetch('http://127.0.0.1:' + port + '/internal/v1' + path,{
        method:body === undefined ? 'GET' : 'POST', headers, body:payload, redirect:'error',signal:AbortSignal.timeout(90000),
      });
    } catch { throw new Failure('Supplier adapter unavailable or timed out.',502,'temporary'); }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Failure(typeof result.error === 'string' ? result.error : 'Supplier operation failed.',response.status,
      typeof result.code === 'string' ? result.code : 'supplier_error');
    return result;
  }
  const snapshot = (id: string) => {
    const row = data.db.prepare('SELECT snapshot FROM sources WHERE id=?').get(id);
    if (!row) throw new Failure('Supplier snapshot missing.',404);
    return JSON.parse(String(row.snapshot)) as Record<string,unknown>;
  };
  const listing = (id: string) => {
    const row = data.db.prepare('SELECT source,document FROM listings WHERE id=?').get(id);
    if (!row) throw new Failure('Listing not found.',404);
    const sourceId = String(row.source);
    const document = JSON.parse(String(row.document));
    if (!document.product.name?.trim()) document.product.name = snapshot(sourceId).name;
    const archived = Boolean(data.db.prepare('SELECT 1 FROM archived_listings WHERE id=?').get(id));
    return {id,sourceId,document,archived};
  };
  api.get('/listings/:id/images',(req,res) => {
    const source = snapshot(listing(uuid.parse(req.params.id)).sourceId);
    res.json({images:Array.isArray(source.images) ? source.images : [],
      sizes:z.array(z.string()).catch([]).parse(source.sizes)});
  });
  api.post('/listings/:id/images',async (req,res) => {
    const source = snapshot(listing(uuid.parse(req.params.id)).sourceId);
    const {preset,format} = imageOptions.parse(req.body);
    const index = z.number().int().nonnegative().max(100).parse(req.body.index);
    const reference = Array.isArray(source.images) ? source.images[index] : undefined;
    const url = new URL(z.url().parse(reference));
    if (url.protocol !== 'https:' || url.host !== 'cdn.shopify.com' || url.username || url.password) {
      throw new Failure('This image is outside the supported Shopify CDN. Download it manually and stage the file.');
    }
    const sourceHost = new URL(z.url().parse(source.url)).hostname;
    const referer = ['hechter.com.au','bostonclothing.com.au'].includes(sourceHost) ? 'https://'+sourceHost+'/' : undefined;
    const downloadError = (code:string) => new Failure(`Image download from ${url.hostname} (${proxyUrl?'via proxy':'direct'}) failed: ${code}.`,502,'supplier_download');
    const networkCode = (error:unknown) => {
      const failure = error as {name?:string;cause?:{code?:string}};
      const code = failure.cause?.code ?? (['TimeoutError','AbortError'].includes(failure.name ?? '')?'ETIMEDOUT':'NETWORK_ERROR');
      return /^[A-Z0-9_]+$/.test(code)?code:'NETWORK_ERROR';
    };
    const response = await supplierFetch(url,{redirect:'error',signal:AbortSignal.timeout(20000),dispatcher:supplierDispatcher,
      headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        Accept:'image/webp,image/png,image/jpeg,image/*;q=0.8',...(referer?{Referer:referer}:{})}})
      .catch((error:unknown) => {throw downloadError(networkCode(error));});
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw downloadError('HTTP '+response.status);
    }
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for await (const chunk of response.body) {
        bytes += chunk.byteLength;
        if (bytes > 10_000_000) throw new Failure('The supplier image exceeds 10 MB.');
        chunks.push(chunk);
      }
    } catch (error) {
      if (error instanceof Failure) throw error;
      throw downloadError(networkCode(error));
    }
    res.status(201).json(await stageImage(Buffer.concat(chunks),url.pathname.split('/').at(-1) ?? 'supplier-image',preset,format));
  });
  api.get('/suppliers',async (_req,res) => res.json(await adapter('/capabilities')));
  const progressRoute = '/suppliers/:id/collection-progress';
  const progressUrl = z.string().max(2000);
  const checklistProgress = (id:unknown,url:unknown) =>
    new ChecklistProgress(data.dir,woo.base,supplier.parse(id),progressUrl.parse(url));
  api.get(progressRoute,(req,res) => res.json(checklistProgress(req.params.id,req.query.url).read()));
  api.patch(progressRoute,(req,res) => {
    const body = z.object({url:progressUrl,handle:productHandle,status:progressStatus,
      expected:z.iso.datetime().nullable()}).parse(req.body);
    res.json(checklistProgress(req.params.id,body.url).set(body.handle,body.status,body.expected));
  });
  api.post(progressRoute+'/merge',(req,res) => {
    const body = z.object({url:progressUrl,marks:z.record(productHandle,z.enum(['done','prepared'])),
      apply:z.boolean()}).parse(req.body);
    res.json(checklistProgress(req.params.id,body.url).merge(body.marks,body.apply));
  });
  api.post('/suppliers/:id/collection',async (req,res) => {
    const supplierId = supplier.parse(req.params.id);
    const body = z.object({url:z.string().url().max(500),
      mode:z.enum(['load','resume','refresh','status','json','links']).optional(),text:z.string().max(8_000_000).optional()}).parse(req.body);
    res.json(await adapter('/collection',{supplier:supplierId,...body}));
  });
  api.post('/suppliers/:id/search',async (req,res) => {
    const id = supplier.parse(req.params.id);
    const body = z.strictObject({query:z.string().trim().min(1).max(150),type:z.enum(['name','sku'])}).parse(req.body);
    res.json(await adapter('/search',{supplier:id,...body}));
  });
  function saveSupplierSource(id:z.infer<typeof supplier>,record:unknown,connectorVersion:string) {
    const product = z.object({url:z.url(),sku:z.string().nullish(),name:z.string()}).passthrough().parse(record);
    const snapshot = {...product,supplier:id,extractedAt:new Date().toISOString(),connectorVersion};
    const sourceId = randomUUID();
    data.db.prepare('INSERT INTO sources (id,identity,snapshot) VALUES (?,?,?)').run(sourceId,
      hash([id,product.url]),JSON.stringify(snapshot));
    return {id:sourceId,snapshot};
  }
  api.post('/suppliers/:id/scrape',async (req,res) => {
    const id = supplier.parse(req.params.id);
    const body = z.strictObject({url:z.string().min(1).max(512),collectionUrl:z.url().max(500).optional()}).parse(req.body);
    if (body.collectionUrl) {
      const cached = await adapter('/collection',{supplier:id,url:body.collectionUrl,mode:'status'});
      const rows = z.array(z.unknown()).parse(cached.products ?? []);
      const row = z.object({url:z.url(),title:z.string(),sku:z.string(),price:z.string(),description:z.string(),
        handle:z.string(),vendor:z.string(),product_type:z.string(),tags:z.array(z.string()),imageUrls:z.array(z.string()),
        variants:z.array(z.object({size:z.string(),sku:z.string(),price:z.string(),compare_at_price:z.string(),available:z.boolean().nullable()})),
      }).safeParse(rows.find(row=>row && typeof row==='object' && 'url' in row && row.url===body.url));
      if (row.success && row.data.variants.length) {
        const item = row.data;
        const variant = item.variants.find(variant=>variant.sku===item.sku && item.sku) ??
          item.variants.find(variant=>variant.available===true) ?? item.variants[0];
        const sizes = [...new Set(item.variants.filter(variant=>variant.available===true).map(variant=>variant.size).filter(Boolean))];
        res.status(201).json(saveSupplierSource(id,{...item,name:item.title,brand:item.vendor,category:item.product_type,
          features:item.tags,images:item.imageUrls,sizes,compare_at_price:variant.compare_at_price,cached:true},'collection-cache'));
        return;
      }
    }
    const result = await adapter('/scrape/url',{supplier:id,url:body.url});
    res.status(201).json(saveSupplierSource(id,result.data,'legacy-v1'));
  });
  api.get('/supplier-products/:id',(req,res) => res.json(snapshot(uuid.parse(req.params.id))));
  api.post('/supplier-products/:id/variants/discover',async (req,res) => {
    const record = snapshot(uuid.parse(req.params.id));
    res.json(await adapter('/variants/discover',{supplier:record.supplier,product_name:record.name,product_handle:record.handle,product_type:record.category,product_url:record.url}));
  });
  api.get('/listings',(_req,res) => res.json(data.db.prepare(`
    SELECT id,source,updated,EXISTS(SELECT 1 FROM archived_listings a WHERE a.id=listings.id) AS archived,
      json_extract(document,'$.product.name') AS name,
      json_extract(document,'$.product.sku') AS sku
    FROM listings ORDER BY updated DESC LIMIT 200
  `).all()));
  api.get('/listings/:id',(req,res) => res.json(listing(uuid.parse(req.params.id))));
  api.post('/listings/:id/archive',(req,res) => {
    const {id} = listing(uuid.parse(req.params.id));
    const {archived} = z.object({archived:z.boolean()}).parse(req.body);
    if(archived) data.db.prepare('INSERT OR IGNORE INTO archived_listings (id) VALUES (?)').run(id);
    else data.db.prepare('DELETE FROM archived_listings WHERE id=?').run(id);
    res.json({id,archived});
  });
  async function generate(source: string, profile: string, listingDefaults=false, detailsText='') {
    const record = snapshot(source);
    const description = typeof record.description === 'string' ? record.description : '';
    // Supplier snapshots contain plain text, with Shopify list items on separate lines.
    const sections = description.split(/\r?\n\s*\r?\n/);
    const bullets = Array.isArray(record.bullets) && record.bullets.length ? record.bullets
      : sections.length > 1 ? sections.slice(1).join('\n').split(/\r?\n/).map(line=>line.trim())
      .filter(line=>line.length>0 && line.length<=80 && !/[.!?]$/.test(line)).slice(0,12) : [];
    return adapter('/seo/generate',{name:record.name,sku:record.sku ?? '',description,vendor:record.brand ?? '',
      ...(bullets.length ? {bullets} : {}), sourceUrl:record.url,listingDefaults,detailsText,
      product_type:record.category ?? '',tags:record.features ?? [],variants:record.variants ?? [],profile});
  }
  api.post('/supplier-products/:id/listing-drafts',async (req,res) => {
    const source = uuid.parse(req.params.id);
    const record = snapshot(source);
    const findExisting = data.db.prepare(`
      SELECT listings.id FROM listings JOIN sources ON sources.id=listings.source
      WHERE sources.identity=(SELECT identity FROM sources WHERE id=?)
      AND NOT EXISTS(SELECT 1 FROM archived_listings a WHERE a.id=listings.id)
      ORDER BY listings.updated DESC LIMIT 1
    `);
    const existing = findExisting.get(source);
    if (existing) return res.json(listing(String(existing.id)));
    const id = randomUUID();
    const {short_description,...seo} = await generate(source,'v2',true);
    const createdWhileGenerating = findExisting.get(source);
    if (createdWhileGenerating) return res.json(listing(String(createdWhileGenerating.id)));
    const title = typeof seo.seo_title==='string' ? seo.seo_title.trim() : '';
    const document = {product:{name:title || record.name,sku:record.sku ?? '',type:'simple',status:'draft',
      description:seo.seo_description ?? '',short_description:short_description ?? '',sourceId:source},
      seo:{...seo,generatedAt:new Date().toISOString()}, internalNotes:''};
    data.db.prepare('INSERT INTO listings (id,source,document) VALUES (?,?,?)').run(id,source,JSON.stringify(document));
    res.status(201).json(listing(id));
  });
  api.patch('/listings/:id',(req,res) => {
    const current = listing(uuid.parse(req.params.id));
    const body = z.strictObject({product:z.record(z.string(),z.unknown()),seo:z.record(z.string(),z.unknown()),internalNotes:z.string().max(10000)}).parse(req.body);
    body.product.sourceId = current.sourceId;
    data.db.prepare('UPDATE listings SET document=?,updated=CURRENT_TIMESTAMP WHERE id=?').run(JSON.stringify(body),current.id);
    res.json(listing(current.id));
  });
  api.post('/listings/:id/generate-seo',async (req,res) => {
    const current = listing(uuid.parse(req.params.id));
    const detailsText = z.string().max(20000).parse(req.body?.detailsText ?? current.document.seo.supplier_details ?? '');
    res.json(await generate(current.sourceId,z.enum(['v1','v2']).parse(req.body?.profile ?? 'v2'),true,detailsText));
  });
  api.post('/listings/:id/preview',async (req,res) => {
    const current = listing(uuid.parse(req.params.id));
    if(current.archived) {
      throw new Failure('Restore this archived listing before previewing.',409);
    }
    const media = z.array(uuid).max(20).parse(current.document.product.media ?? []);
    const update = await workflow.supplierImagePreview(current.sourceId,media);
    if (update) return res.json(update);
    res.json(await workflow.preview([{...current.document.product,sourceId:current.sourceId}]));
  });
  api.post('/backup',async (_req,res) => {
    const filename = join(data.dir,'backup-' + randomUUID() + '.sqlite');
    data.backup(filename);
    res.download(filename,'workspace.sqlite');
  });
  api.use((_req,res) => res.status(404).json({error:'Route not found.'}));
  app.use(express.static(staticDir,{index:false}));
  const errors: ErrorRequestHandler = (error,_req,res,_next) => {
    if (error instanceof z.ZodError) return res.status(400).json({error:error.issues.map(issue => issue.path.join('.') + ' ' + issue.message).join('; '),code:'validation'});
    if (error instanceof Failure) return res.status(error.status).json({error:error.message,code:error.code});
    if (error.status === 413 || error.status === 400) return res.status(error.status).json({error:'Invalid or oversized request.'});
    res.status(500).json({error:'Unexpected local error.',code:'unknown'});
  };
  app.use(errors);
  return app;
}
