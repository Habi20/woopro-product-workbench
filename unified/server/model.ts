import { createHash } from 'node:crypto';
import { z } from 'zod';

export const id = z.number().int().positive().safe();
const money = z.string().trim().regex(/^\d{1,9}(\.\d{1,2})?$/, 'Enter a decimal price');
const sku = z.string().trim().min(1).max(100).regex(/^[^,\x00-\x1f\x7f]+$/, 'SKU cannot include commas or control characters.');
const stock = {
  manage_stock: z.boolean().optional(),
  stock_quantity: z.number().int().nonnegative().max(1e9).optional(),
  stock_status: z.enum(['instock', 'outofstock', 'onbackorder']).optional(),
};
const prices = { regular_price: money.optional(), sale_price: money.optional() };
const variation = z.strictObject({
  terms: z.record(z.string().regex(/^[1-9]\d*$/), id),
  image: z.string().uuid().optional(),
  sku: sku.optional(), ...prices, ...stock,
});
export const product = z.strictObject({
  name: z.string().trim().min(1).max(250),
  sku,
  slug: z.string().max(200).regex(/^[a-z0-9-]+$/).optional(),
  type: z.enum(['simple', 'variable']).default('simple'),
  status: z.enum(['draft', 'publish']).default('draft'),
  description: z.string().max(50000).default(''),
  short_description: z.string().max(10000).default(''),
  categories: z.array(id).max(30).default([]),
  tags: z.array(id).max(30).default([]),
  brands: z.array(id).max(10).default([]),
  media: z.array(z.string().uuid()).max(20).default([]),
  variations: z.array(variation).max(100).default([]),
  sourceId: z.string().uuid().optional(), ...stock, ...prices,
}).superRefine((p, ctx) => {
  const issue = (message: string) => ctx.addIssue({code: 'custom', message});
  if (p.type === 'simple' && (!p.regular_price || p.variations.length)) issue('Simple products need a regular price and zero variations.');
  if (p.type === 'variable' && !p.variations.length) issue('Choose existing attribute terms for at least one variation.');
  const skuKeys = [p.sku, ...p.variations.flatMap(v => v.sku ? [v.sku] : [])].map(v => v.toLowerCase());
  if (new Set(skuKeys).size !== skuKeys.length) issue('Product and variation SKUs must be unique.');
  const attributes = Object.keys(p.variations[0]?.terms ?? {}).sort().join(',');
  const combinations = new Set<string>();
  for (const v of p.variations) {
    if (!attributes || Object.keys(v.terms).sort().join(',') !== attributes) issue('Every variation needs the same global attributes.');
    const key = JSON.stringify(Object.entries(v.terms).sort());
    if (combinations.has(key)) issue('Each variation combination must be unique.');
    combinations.add(key);
    if (v.image && !p.media.includes(v.image)) issue('Variation images must come from the staged product gallery.');
  }
  for (const row of p.variations.length ? p.variations : [p]) {
    const regular = row.regular_price ?? p.regular_price;
    const sale = row.sale_price ?? p.sale_price;
    if (regular === undefined || (sale !== undefined && Number(sale) >= Number(regular))) issue('Each selling price is required and sale price must be lower.');
  }
  if ([p,...p.variations].some(row=>row.manage_stock===false && row.stock_quantity!==undefined)) issue('Clear quantity when stock management is disabled.');
  if (new Set(p.media).size !== p.media.length) issue('Each staged product image may appear once.');
});
export const editable = z.strictObject({
  name: z.string().trim().min(1).max(250).optional(),
  description: z.string().max(50000).optional(),
  short_description: z.string().max(10000).optional(),
  regular_price: money.optional(),
  sale_price: z.union([money, z.literal('')]).optional(),
  stock_quantity: stock.stock_quantity,
  manage_stock: stock.manage_stock,
  stock_status: stock.stock_status,
  categories: z.array(id).max(30).optional(),
  tags: z.array(id).max(30).optional(),
  media: z.array(z.string().uuid()).max(20).optional(),
}).refine(value => Object.keys(value).length > 0, 'Choose at least one field to update.')
  .refine(value => value.manage_stock !== false || value.stock_quantity === undefined, 'Clear quantity when stock management is disabled.');

export type Product = z.infer<typeof product>;
export const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function stockPayload(row: {stock_quantity?: number; stock_status?: string; manage_stock?: boolean}) {
  return {
    ...(row.manage_stock !== undefined ? {manage_stock:row.manage_stock} : row.stock_quantity === undefined ? {} : {manage_stock:true}),
    ...(row.stock_quantity === undefined ? {} : {stock_quantity:row.stock_quantity}),
    ...(row.stock_status === undefined ? {} : {stock_status: row.stock_status}),
  };
}
