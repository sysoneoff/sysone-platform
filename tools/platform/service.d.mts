export interface PlatformDB {
  first(sql: string, ...params: unknown[]): Promise<any>;
  all(sql: string, ...params: unknown[]): Promise<any[]>;
  batch(statements: unknown[][]): Promise<unknown>;
}
export interface Objects {
  get(key: string): Promise<ReadableStream | Uint8Array | null>;
  size(key: string): Promise<number | null>;
  put(key: string, data: Uint8Array): Promise<unknown>;
}
export function configuration(env: Record<string, any>): any;
export function platform(
  request: Request,
  path: string,
  db: PlatformDB,
  objects: Objects,
  config: any,
  peer?: string,
): Promise<Response>;
