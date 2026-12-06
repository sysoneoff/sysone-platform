import type { PlatformDB } from './service.mjs';
export function bindDesktop(db:PlatformDB,request:string|null,provider:string,state:string):Promise<void>;
export function completeDesktop(db:PlatformDB,provider:string,state:string,browserSession:string):Promise<string|null>;
export function desktopConfirmation(db:PlatformDB,id:string,user:any):Promise<{provider:string}>;
export function approveDesktop(db:PlatformDB,id:string,user:any,code:string):Promise<void>;
export function desktopAuth(c:any):Promise<any>;
