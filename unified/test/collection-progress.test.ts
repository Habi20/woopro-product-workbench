import assert from 'node:assert/strict';
import test from 'node:test';
import {collectionProgress,markCollectionProduct,mergeCollectionProgress} from '../src/collection-progress.js';

test('collection reload preserves progress by handle or SKU and retains absent products',()=>{
  const old = {url:'https://hechter.com.au/products/old-handle',sku:'ABC-1'};
  const changed = {url:'https://hechter.com.au/products/new-handle',sku:'abc-1'};
  const other = {url:'https://hechter.com.au/products/other',sku:''};
  const saved = markCollectionProduct(markCollectionProduct({},old,'done'),other,'prepared');
  const reloaded = mergeCollectionProgress(saved,[changed]);
  assert.equal(collectionProgress(reloaded,changed),'done');
  assert.equal(collectionProgress(reloaded,other),'prepared');
  assert.equal(collectionProgress(reloaded,{url:changed.url,sku:''}),'done');
});
