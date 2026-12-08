// Temporary bounded local audit. Never record raw messages, URLs, credentials or bodies.
const events=[];
const kinds=new Set(['auth','catalog','library','runtime','external','distribution','packages','owner','purchases','multiplayer','game-saves','game-achievements','profile','other']);
const fixed=/^(?:shell-start|navigation|home-launch-(?:native|web|external|blocked)|web-runtime-(?:opened|closed)|external-runtime-(?:opened|closed)|ui-error|ui-rejection|product-result-(?:ok|failed)|download-(?:finished|error)|api-(?:auth|catalog|library|runtime|external|distribution|packages|owner|purchases|multiplayer|game-saves|game-achievements|profile|other)-(?:start|ok|http-[1-5][0-9]{2}|failed))$/;
export function auditEvent(code){
 if(typeof code!=='string'||!fixed.test(code))return;
 events.push(new Date().toISOString()+' '+code);
 if(events.length>500)events.shift();
 try{globalThis.window?.chrome?.webview?.postMessage({kind:'audit-event',code});}catch{}
}
export function auditSnapshot(){return events.join('\n');}
export function apiAuditKind(path){const k=typeof path==='string'?path.split('/')[0]:'';return kinds.has(k)?k:'other';}
