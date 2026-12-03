import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { Data, type Item } from './db.js';
import { product, editable, hash, stockPayload, type Product } from './model.js';
import { Woo, Failure } from './woo.js';

type Tax = {id: number; name: string; slug: string};
type Remote = {id: number; sku: string; status: string; permalink: string; type: string; meta_data?: {key: string; value: string}[]; [key: string]: unknown};
const own = (row: Remote, operation: string) => row.meta_data?.some(m => m.key === 'wopro_operation' && m.value === operation);
const key = (sku: string) => sku.trim().toLowerCase();
const skus = (p: Product) => [p.sku, ...p.variations.flatMap(v => v.sku ? [v.sku] : [])];
const safeId = z.number().int().positive();

export class Workflow {
  private running = false;
  constructor(public data: Data, public woo: Woo) {
    data.db.prepare("UPDATE items SET state='failed', code='interrupted', error='Restarted during processing. Retry to reconcile store writes.' WHERE store=? AND state='working'").run(woo.base);
  }
  async tax(path: string) { return this.woo.all<Tax>('products/' + path); }
  async sourceIdentity(p: Product) {
    if (!p.sourceId) return null;
    const source = this.data.db.prepare('SELECT identity,snapshot FROM sources WHERE id=?').get(p.sourceId);
    if (!source) throw new Failure('Supplier snapshot does not exist.');
    const raw = JSON.parse(String(source.snapshot)) as {supplier?:string;sku?:string; id?:string|number; source_product_id?:string|number};
    return {identity:String(source.identity),supplier:raw.supplier ?? '',sku:key(raw.sku ?? ''),
      remoteId:String(raw.source_product_id ?? raw.id ?? '')};
  }
  private async validateTags(ids:number[]) {
    const allowed = new Set((await this.tax('tags')).map(tag=>tag.id));
    if (ids.some(id=>!allowed.has(id))) throw new Failure('A selected product tag no longer exists.');
  }
  async mapped(p: Product) {
    if (p.tags.length) await this.validateTags(p.tags);
    if (p.categories.length) {
      const categories = new Set((await this.tax('categories')).map(c => c.id));
      if (p.categories.some(c => !categories.has(c))) throw new Failure('A selected category no longer exists.');
    }
    if (p.brands.length) {
      const brands = new Set((await this.tax('brands')).map(b => b.id));
      if (p.brands.some(b => !brands.has(b))) throw new Failure('A selected brand no longer exists.');
    }
    const attributes: {id: number; visible: boolean; variation: boolean; options: string[]}[] = [];
    const names = new Map<string,string>();
    if (p.variations.length) {
      const known = new Set((await this.tax('attributes')).map(a => a.id));
      for (const attr of Object.keys(p.variations[0].terms)) {
        if (!known.has(Number(attr))) throw new Failure('A selected global attribute no longer exists.');
        const terms = new Map((await this.tax('attributes/' + attr + '/terms')).map(t => [t.id,t.name]));
        const options = new Set<string>();
        for (const v of p.variations) {
          const term = terms.get(v.terms[attr]);
          if (!term) throw new Failure('A selected attribute term no longer exists.');
          names.set(attr + ':' + v.terms[attr], term);
          options.add(term);
        }
        attributes.push({id: Number(attr),visible:true,variation:true,options:[...options]});
      }
    }
    for (const media of p.media) await this.mediaFile(media);
    return {attributes, names};
  }
  private async mediaFile(id: string) {
    try {
      return JSON.parse(await readFile(join(this.data.dir,'media',id + '.json'),'utf8')) as {filename: string; mime: string};
    } catch {
      throw new Failure('A selected image is missing. Stage it again.');
    }
  }
  private async images(item: Item, media: string[]) {
    const images = [];
    for (const id of media) {
      const {filename,mime} = await this.mediaFile(id);
      const data = await readFile(join(this.data.dir,'media',id));
      const image = await this.data.step(item,'media:' + id,async () => {
        const response = await this.woo.call<{id: number}>('media', {title: filename}, 'POST', undefined, {data,filename,mime});
        return {id: this.remoteId(response.data.id)};
      });
      images.push(image);
    }
    return images;
  }
  private remoteId(value: unknown) {
    const id = safeId.safeParse(value);
    if (!id.success) throw new Failure('Store did not confirm a resource ID.',502,'temporary');
    return id.data;
  }
  private async skuMatches(sku: string) {
    return ((await this.woo.bySku(sku)) as Remote[]).filter(row => typeof row.sku === 'string' && key(row.sku) === key(sku));
  }
  async preflight(p: Product, operation: string, item?: Item) {
    const source = await this.sourceIdentity(p);
    if (source) {
      const history = this.data.db.prepare(`
        SELECT 1 FROM items JOIN sources ON sources.id=json_extract(items.payload,'$.sourceId')
        WHERE items.store=? AND items.operation<>? AND items.state <> 'skipped'
        AND (
          sources.identity=? OR (json_extract(sources.snapshot,'$.supplier')=? AND (
            (? <> '' AND lower(trim(json_extract(sources.snapshot,'$.sku')))=?) OR
            (? <> '' AND CAST(coalesce(json_extract(sources.snapshot,'$.source_product_id'),json_extract(sources.snapshot,'$.id')) AS TEXT)=?)
          ))
        )
        AND (? IS NULL OR items.rowid < (SELECT rowid FROM items WHERE job=? AND position=?) OR items.state='complete')
      `).get(this.woo.base,operation,source.identity,source.supplier,source.sku,source.sku,source.remoteId,source.remoteId,
        item?.job ?? null,item?.job ?? null,item?.position ?? null);
      if (history) throw new Failure('This supplier source already has a submission in history.',409,'duplicate');
    }
    for (const sku of skus(p)) {
      const matches = await this.skuMatches(sku);
      if (matches.some(row => !own(row,operation))) throw new Failure('SKU already exists in WooCommerce: ' + sku,409,'duplicate');
    }
    return this.mapped(p);
  }
  async preview(inputs: unknown[], positions?: number[]) {
    const seen = new Set<string>();
    const items = [];
    const rows = [];
    for (const [index,input] of inputs.entries()) {
      const position = positions?.[index] ?? index+1;
      try {
        const p = product.parse(input);
        const source = await this.sourceIdentity(p);
        const keys = skus(p).map(sku => 'sku:' + key(sku));
        if (source) {
          keys.push('source:' + source.identity);
          if (source.sku) keys.push('supplier-sku:' + source.supplier + ':' + source.sku);
          if (source.remoteId) keys.push('supplier-id:' + source.supplier + ':' + source.remoteId);
        }
        if (keys.some(k => seen.has(k))) throw new Failure('Duplicate SKU or supplier source within this batch.');
        const operation = hash(['create',this.woo.base,p]);
        const mapping = await this.preflight(p,operation);
        keys.forEach(k => seen.add(k));
        items.push({operation, position, payload:p});
        rows.push({row:position, product:p, attributes:mapping.attributes, variations:p.variations.map(v => ({
          ...v, regular_price:v.regular_price ?? p.regular_price, sale_price:v.sale_price ?? p.sale_price,
        }))});
      } catch (error) {
        rows.push({row:position,error: error instanceof z.ZodError ? error.issues.map(i => i.path.join('.') + ' ' + i.message).join('; ') : error instanceof Failure ? error.message : 'Unable to validate row.'});
      }
    }
    return {rows, previewId:items.length ? this.data.preview(this.woo.base,'create',items) : null, publish:items.some(i => i.payload.status === 'publish'), valid:items.length};
  }
  private async create(item: Item) {
    const p = product.parse(JSON.parse(item.payload));
    const {attributes,names} = await this.preflight(p,item.operation,item);
    const images = await this.images(item,p.media);
    const imageMap = new Map(p.media.map((id,index)=>[id,images[index]]));
    const marker = [{key:'wopro_operation',value:item.operation}];
    const parent = await this.data.step(item,'parent',async () => {
      const response = await this.woo.call<Remote>('products',{},'POST',{
        name:p.name,sku:p.sku,slug:p.slug,type:p.type,status:'draft',description:p.description,
        short_description:p.short_description || undefined,categories:p.categories.map(id => ({id})),
        ...(p.tags.length ? {tags:p.tags.map(id=>({id}))} : {}),
        ...(p.brands.length ? {brands:p.brands.map(id => ({id}))} : {}),
        images,attributes,...stockPayload(p),
        ...(p.type === 'simple' ? {regular_price:p.regular_price,sale_price:p.sale_price} : {}),
        meta_data:marker,
      });
      return this.remoteId(response.data.id);
    },async () => (await this.skuMatches(p.sku)).find(row => own(row,item.operation))?.id);
    const path = 'products/' + parent;
    const variationIds: number[] = [];
    for (const [index,v] of p.variations.entries()) {
      const variationMarker = [{key:'wopro_operation',value:item.operation},{key:'wopro_variation',value:String(index)}];
      const variationId = await this.data.step(item,'variation:' + index,async () => {
        const response = await this.woo.call<Remote>(path + '/variations',{},'POST',{
          sku:v.sku, regular_price:v.regular_price ?? p.regular_price, sale_price:v.sale_price ?? p.sale_price,
          attributes:Object.entries(v.terms).map(([attr,term]) => ({id:Number(attr),option:names.get(attr+':'+term)})),
          image:v.image ? imageMap.get(v.image) : undefined, ...stockPayload(v),meta_data:variationMarker,
        });
        return this.remoteId(response.data.id);
      },async () => (await this.woo.all<Remote>(path + '/variations')).find(row => own(row,item.operation) && row.meta_data?.some(m => m.key === 'wopro_variation' && String(m.value) === String(index)))?.id);
      variationIds.push(variationId);
    }
    let verified = (await this.woo.call<Remote>(path)).data;
    const confirmed = (row: Remote) => row.id === parent && own(row,item.operation) && typeof row.permalink === 'string'
      && (!variationIds.length || (Array.isArray(row.variations) && variationIds.every(id => (row.variations as number[]).includes(id))));
    if (!confirmed(verified)) throw new Failure('WooCommerce could not verify the product or all variations.',502,'temporary');
    if (p.status === 'publish' && verified.status === 'draft') {
      await this.woo.call(path,{},'PUT',{status:'publish'});
      verified = (await this.woo.call<Remote>(path)).data;
    }
    if (!confirmed(verified) || verified.status !== p.status) {
      throw new Failure('WooCommerce could not verify the requested status or variations.',502,'temporary');
    }
    return {id:parent, variationIds, status:verified.status, permalink:verified.permalink};
  }
  async supplierImagePreview(sourceId: string, media: string[]) {
    const matches = this.data.db.prepare(`
      SELECT DISTINCT json_extract(items.result,'$.id') AS id
      FROM items JOIN jobs ON jobs.id=items.job
      WHERE items.store=? AND jobs.kind='create' AND items.state='complete'
        AND json_extract(items.payload,'$.sourceId')=?
    `).all(this.woo.base,sourceId);
    if (!matches.length) return;
    if (matches.length !== 1) throw new Failure('This listing has multiple destination products. Open the intended product in WordPress.',409);
    const id = this.remoteId(matches[0].id);
    const before = (await this.woo.call<Remote>('products/' + id)).data;
    if (before.status !== 'draft') throw new Failure('Only existing drafts can receive images from this supplier listing.',409);
    const existing = z.array(z.object({id:safeId})).parse(before.images ?? []);
    const known = this.data.db.prepare("SELECT result FROM steps WHERE store=? AND step=? AND state='done'");
    const additions = [...new Set(media)].filter(image=>!known.all(this.woo.base,'media:'+image)
      .some(row=>existing.some(current=>current.id===JSON.parse(String(row.result)).id)));
    if (!additions.length) throw new Failure('Add a new image before previewing this draft update.',409);
    return this.editPreview(id,{media:additions},before,existing.map(image=>image.id));
  }
  async editPreview(id: number, input: unknown, current?: Remote, keepImages?: number[]) {
    const fields = editable.parse(input);
    const before = current ?? (await this.woo.call<Remote>('products/' + id)).data;
    if (fields.tags?.length) await this.validateTags(fields.tags);
    if ((fields.regular_price !== undefined || fields.sale_price !== undefined) && before.type !== 'simple') throw new Failure('Edit prices per variation for variable products.');
    if (fields.sale_price !== undefined || fields.regular_price !== undefined) {
      const sale = fields.sale_price ?? before.sale_price;
      const regular = fields.regular_price ?? before.regular_price;
      if (sale && (!regular || Number(sale) >= Number(regular))) throw new Failure('Sale price must be lower than regular price.');
    }
    for (const media of fields.media ?? []) await this.mediaFile(media);
    if (fields.categories) {
      const allowed = new Set((await this.tax('categories')).map(c => c.id));
      if (fields.categories.some(c => !allowed.has(c))) throw new Failure('A selected category no longer exists.');
    }
    const diff = Object.entries(fields).map(([field,after]) => ({field, before:before[field === 'media' ? 'images' : field],
      after:field==='media' && keepImages ? {keepWordPressImageIds:keepImages,addStagedImages:after} : after}));
    const payload = {id, fields, revision:hash(before),keepImages};
    return {diff, ...(keepImages ? {destinationId:id} : {}), previewId:this.data.preview(this.woo.base,'edit',[{operation:hash(['edit',this.woo.base,payload]),payload}])};
  }
  private async edit(item: Item) {
    const {id,fields,revision,keepImages} = JSON.parse(item.payload) as {id:number; fields:z.infer<typeof editable>; revision:string; keepImages?:number[]};
    const path = 'products/' + id;
    return this.data.step(item,'update',async () => {
      const current = (await this.woo.call<Remote>(path)).data;
      if (revision !== hash(current)) throw new Failure('Product changed since preview. Review it again.',409,'review');
      const {media,categories,tags,...rest} = fields;
      const images = media ? [...(keepImages ?? []).map(id=>({id})),...await this.images(item,media)] : undefined;
      const response = await this.woo.call<Remote>(path,{},'PUT',{
        ...rest,...stockPayload(rest),images,categories:categories?.map(id => ({id})),tags:tags?.map(id=>({id})),
      });
      return {id:this.remoteId(response.data.id),status:response.data.status,permalink:response.data.permalink};
    });
  }
  async run() {
    if (this.running) return;
    this.running = true;
    try {
      for (let item = this.data.item(this.woo.base); item; item = this.data.item(this.woo.base)) {
        try {
          const previous = this.data.db.prepare("SELECT result FROM items WHERE store=? AND operation=? AND state='complete' LIMIT 1").get(item.store,item.operation);
          const kind = this.data.db.prepare('SELECT kind FROM jobs WHERE id=?').get(item.job)?.kind;
          const result = previous ? String(previous.result) : JSON.stringify(await (kind === 'edit' ? this.edit(item) : this.create(item)));
          this.data.db.prepare("UPDATE items SET state=?,result=? WHERE job=? AND position=?").run(previous ? 'skipped' : 'complete',result,item.job,item.position);
        } catch (error) {
          this.data.db.prepare("UPDATE items SET state='failed',code=?,error=? WHERE job=? AND position=?")
            .run(error instanceof Failure ? error.code : 'unknown',error instanceof Failure ? error.message : 'Processing failed. Review local configuration.',item.job,item.position);
        }
      }
    } finally { this.running = false; }
  }
}
