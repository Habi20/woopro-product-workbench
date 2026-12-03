export function matchesCollectionSearch(product:{title:string;handle:string;sku:string}, query:string, exclude:string) {
  const words = (value:string) => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const fields = [product.title,product.handle,product.sku].map(field=>field.toLowerCase());
  const terms = new Set(fields.flatMap(words));
  const includes = (word:string) => terms.has(word) || fields.some(field=>field.includes(word));
  return words(query).every(includes) && !words(exclude).some(word=>terms.has(word));
}
