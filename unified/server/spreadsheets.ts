import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';
import { inflateRawSync } from 'node:zlib';
import { Failure } from './woo.js';

export const columns = ['group','type','name','sku','status','regular_price','sale_price','categories','brands','stock_quantity','stock_status','description','short_description','media','terms','tags'];
export function csv(rows: unknown[][]) {
  return rows.map(row => row.map(value => {
    const text = String(value ?? '');
    return '"' + (/^[\s]*[=+@-]/.test(text) ? "'" + text : text).replaceAll('"','""') + '"';
  }).join(',')).join('\r\n') + '\r\n';
}
const sample = ['sample','simple','Sample shirt','SAMPLE-001','draft','49.95','','','','','','','','',''];
export async function template(format: string) {
  if (format === 'csv') return Buffer.from(csv([columns,sample]));
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Products');
  sheet.addRows([columns,sample]);
  workbook.addWorksheet('Instructions').addRows([
    ['Template version 1'], ['Use text for SKUs with leading zeros.'],
    ['Use one parent row followed by rows with type variation and the same group.'],
    ['Separate category IDs, brand IDs and staged media IDs with |.'],
    ['Variation terms use attribute ID:term ID separated by |.'],
  ]);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
const values = (text: string) => text.split('|').map(s => s.trim()).filter(Boolean);

export async function parseImport(data: Buffer, format: string, mapping: Record<string,string>) {
  if (format === 'xlsx') checkWorkbookSize(data);
  const workbook = new ExcelJS.Workbook();
  const sheet = format === 'csv'
    ? await workbook.csv.read(Readable.from([data]),{map:(value: string) => value})
    : (await workbook.xlsx.load(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength) as ArrayBuffer)).worksheets[0];
  if (!sheet || sheet.rowCount > 501 || sheet.columnCount > 60) throw new Failure('Use a sheet with one header and up to 500 rows.');
  const header = Array.from({length:sheet.columnCount},(_,i) => sheet.getRow(1).getCell(i+1).text.trim().replace(/^\uFEFF/,''));
  if (new Set(header.filter(Boolean)).size !== header.filter(Boolean).length) throw new Failure('Column headers must be unique.');
  const groups = new Map<string,{sourceRow:number;input?:unknown;error?:string}>();
  const output: {sourceRow:number; input?:unknown; error?:string}[] = [];
  sheet.eachRow((row,index) => {
    if (index === 1) return;
    let group = '';
    try {
      const value = (name: string) => {
        const column = header.indexOf(mapping[name] ?? name);
        if (column < 0) return '';
        const cell = row.getCell(column+1);
        if (cell.type === ExcelJS.ValueType.Formula) throw new Failure('Replace formulas with literal values.');
        return cell.text.trim();
      };
      group = value('group');
      const base = {
        sku: value('sku') || undefined, regular_price:value('regular_price') || undefined, sale_price:value('sale_price') || undefined,
        stock_quantity:value('stock_quantity') ? Number(value('stock_quantity')) : undefined, stock_status:value('stock_status') || undefined,
      };
      if (value('type') === 'variation') {
        const parent = group && groups.get(group);
        if (!parent) throw new Failure('A variation needs an earlier parent row with the same group.');
        const pairs = values(value('terms')).map(v => v.split(':'));
        if (pairs.some(pair => pair.length !== 2) || new Set(pairs.map(pair => pair[0])).size !== pairs.length) throw new Failure('Use one attribute ID:term ID pair per attribute.');
        const input = parent.input as {variations:unknown[]};
        input.variations.push({...base,terms:Object.fromEntries(pairs.map(([key,id]) => [key,Number(id)]))});
        return;
      }
      if (group && groups.has(group)) throw new Failure('Parent group appears more than once.');
      const input = {...base,name:value('name'),type:value('type') || 'simple',status:value('status') || 'draft',
        categories:values(value('categories')).map(Number),brands:values(value('brands')).map(Number),tags:values(value('tags')).map(Number),
        description:value('description'),short_description:value('short_description'),media:values(value('media')),variations:[]};
      const entry = {sourceRow:index,input};
      if (group) groups.set(group,entry);
      output.push(entry);
    } catch (error) {
      const parent = groups.get(group);
      if (parent) parent.error = 'Correct the errors for this product group before submitting.';
      output.push({sourceRow:index,error:error instanceof Failure ? error.message : 'Invalid spreadsheet row.'});
    }
  });
  return {columns:header,rows:output};
}

function checkWorkbookSize(data: Buffer) {
  const eocd = data.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));
  if (eocd < 0 || eocd + 22 > data.length) throw new Failure('Invalid XLSX archive.');
  const count = data.readUInt16LE(eocd+10);
  const start = data.readUInt32LE(eocd+16);
  if (count > 200 || start >= eocd) throw new Failure('Workbook archive is too large.');
  let offset = start;
  let uncompressed = 0;
  for (let i = 0; i < count; i++) {
    if (offset+46 > eocd || data.readUInt32LE(offset) !== 0x02014b50) throw new Failure('Invalid XLSX archive directory.');
    const expandedSize = data.readUInt32LE(offset+24);
    const storedSize = data.readUInt32LE(offset+20);
    const method = data.readUInt16LE(offset+10);
    const local = data.readUInt32LE(offset+42);
    uncompressed += expandedSize;
    if (uncompressed > 30_000_000) throw new Failure('Expanded workbook exceeds 30 MB.');
    if (local+30 > start || data.readUInt32LE(local) !== 0x04034b50) throw new Failure('Invalid XLSX archive entry.');
    const begin = local+30+data.readUInt16LE(local+26)+data.readUInt16LE(local+28);
    if (begin+storedSize > start) throw new Failure('Invalid XLSX archive entry size.');
    if (method === 8) {
      const output = inflateRawSync(data.subarray(begin,begin+storedSize),{maxOutputLength:Math.max(expandedSize,1)});
      if (output.length !== expandedSize) throw new Failure('Invalid expanded XLSX entry size.');
    } else if (method !== 0 || expandedSize !== storedSize) {
      throw new Failure('Unsupported XLSX archive encoding.');
    }
    offset += 46 + data.readUInt16LE(offset+28) + data.readUInt16LE(offset+30) + data.readUInt16LE(offset+32);
  }
  if (offset !== eocd) throw new Failure('Invalid XLSX archive directory.');
}
