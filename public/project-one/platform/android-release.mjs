// Only the device-accepted, publicly verified candidate may become downloadable.
export const ANDROID_CANDIDATE=Object.freeze({
 schema:1,platform:'android',repository:'sysoneoff/sysone-platform',
 tag:'android-store-v0.4.1',version:'0.4.1',versionCode:5,packageName:'top.sysone.store',
 minSdk:28,bytes:2127157,sha256:'c9e938d800ef345e1b1da78ca541e4f68e9406da0195a00f8d9e3f7f6a501387',
 certificateSha256:'807a3041abd62d66e26e0283c570dacfe76e8b49849b979f1ef4e8ec724e5551',
 commit:'3b12834c295d6dcc32fcf040031b4e480aad67de',releaseId:471997678
});
export const ANDROID_URL='https://github.com/'+ANDROID_CANDIDATE.repository+'/releases/download/'+ANDROID_CANDIDATE.tag+'/SysOneStore.apk';
export function androidReleaseInfo(m,now=Date.now()){
 const c=ANDROID_CANDIDATE;
 if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).length!==Object.keys(c).length+1||
    Object.entries(c).some(([k,v])=>!Object.hasOwn(m,k)||m[k]!==v)||
    typeof m.publishedAt!=='string'||!Number.isFinite(Date.parse(m.publishedAt))||
    Date.parse(m.publishedAt)>now+300000||Date.parse(m.publishedAt)<=0)throw Error('android_release_unapproved');
 return {...c,publishedAt:m.publishedAt,url:ANDROID_URL};
}
export async function approvedAndroidRelease(read){
 try{return androidReleaseInfo(await read('android-store.json'));}catch{return null;}
}
