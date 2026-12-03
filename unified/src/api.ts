export const prefix = '/api/v1';
export async function api<T>(path:string, method='GET', value?:unknown):Promise<T> {
  const file = value instanceof Blob;
  const response = await fetch(prefix + path,{method,headers:{'X-Wopro-Request':'1',
    ...(value === undefined ? {} : {'Content-Type':file ? 'application/octet-stream' : 'application/json'})},
    body:value === undefined ? undefined : file ? value : JSON.stringify(value)});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed.');
  return result as T;
}
export const message = (error:unknown) => error instanceof Error ? error.message : String(error);
