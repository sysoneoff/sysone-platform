import type { PlatformDB } from './service.mjs';
export function d1Adapter(binding: D1Database): PlatformDB;
export function session(db: PlatformDB, token?: string | null): Promise<any>;
export function checkAccess(context: any, scope: string): Promise<void>;

export function readBody(request:Request,max?:number):Promise<Buffer>;
