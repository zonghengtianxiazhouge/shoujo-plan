type Validator = ((data:unknown)=>boolean) & { errors?: {instancePath:string;message?:string}[] | null };
export const card: Validator;
export const corpus: Validator;
export const proposal: Validator;
export const rows: unknown[];
export const policy: string;
