export type EpicConfig={clientId:string;clientSecret:string;deploymentId:string};
export const EPIC_ORIGIN:string,EPIC_CALLBACK:string,EPIC_COOKIE:string,EPIC_TTL:number;
export function epicConfig(env:object):EpicConfig|null;
export function epicState():string;
export function validEpicState(cookie:unknown,state:unknown):boolean;
export function epicAuthorize(config:EpicConfig,state:string):URL;
export function epicProfile(config:EpicConfig,code:string,fetcher?:typeof fetch):Promise<{providerAccountId:string;name:string}>;
