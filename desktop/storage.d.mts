export function temporary(prefix?:string,base?:string): Promise<AsyncDisposable & { readonly path:string }>;
