export const confirmationOrigin:string;
export const confirmationPath:string;
export function escapeConfirmation(value:unknown):string;
export function confirmationPage(title:string,body:string,status?:number):Response;
export function confirmationForm(id:string,name:unknown):Response;
export function validConfirmationPost(request:Request):boolean;
