export type Progress = 'pending'|'prepared'|'done';
type Identity = {url:string;sku:string};

export function collectionProgress(progress:Record<string,Progress>, product:Identity):Progress {
  return progress[product.url] ?? (product.sku ? progress['sku:'+product.sku.toLowerCase()] : undefined) ?? 'pending';
}

export function markCollectionProduct(progress:Record<string,Progress>, product:Identity, value:Progress) {
  const next = {...progress,[product.url]:value};
  if(product.sku) next['sku:'+product.sku.toLowerCase()] = value;
  return next;
}

export function mergeCollectionProgress(progress:Record<string,Progress>, products:Identity[]) {
  const merged = {...progress};
  for(const product of products) {
    const value = collectionProgress(progress,product);
    if(value==='pending' && !progress[product.url]) continue;
    merged[product.url] = value;
    if(product.sku) merged['sku:'+product.sku.toLowerCase()] = value;
  }
  return merged;
}
