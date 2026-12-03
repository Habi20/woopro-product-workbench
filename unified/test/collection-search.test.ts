import assert from 'node:assert/strict';
import test from 'node:test';
import {matchesCollectionSearch} from '../src/collection-search.js';

test('collection searches independent words and supports excluding striped variants',()=>{
  const plain = {title:'Sel Navy Cotton Linen Casual Shirt',handle:'sel-navy-cotton-linen-casual-shirt',sku:'S26DC664S-11-S'};
  const striped = {...plain,title:'Sel Pink Striped Linen Cotton Casual Shirt',handle:'sel-pink-striped-linen-cotton-casual-shirt'};
  for(const query of ['Sel Cotton linen','Sel Linen Cotton']) {
    assert.equal(matchesCollectionSearch(plain,query,'striped'),true);
    assert.equal(matchesCollectionSearch(striped,query,'striped'),false);
    assert.equal(matchesCollectionSearch(striped,query,''),true);
  }
  assert.equal(matchesCollectionSearch(plain,'S26DC664S-11',''),true);
});
