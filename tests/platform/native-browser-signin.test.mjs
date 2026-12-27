import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root='desktop/ProjectOne/Shell/';
test('native production login consumes advertised Google and Epic methods, uses the existing proof-bound browser handoff and keeps staging isolated',()=>{
 const account=readFileSync(root+'Account.cs','utf8'),panel=readFileSync(root+'LibraryPanel.cs','utf8');
 assert.match(account,/string\[\]\? Oauth/);assert.match(account,/!NativeDeployment.Current.IsStable/);assert.match(account,/SHA256.HashData\(Encoding.UTF8.GetBytes\(verifier\)\)/);
 for(const route of ['start','redeem','cancel'])assert.ok(account.includes('auth/desktop/'+route));
 assert.match(panel,/RandomNumberGenerator.GetBytes\(32\)/);assert.match(panel,/stable \? \(methods.Oauth/);assert.match(panel,/https:\/\/sysone.top\/api\/auth\//);assert.match(panel,/CancelBrowserSignIn/);assert.match(panel,/TimeSpan.FromSeconds\(5\)/);assert.match(panel,/identity = await account.Me\(token\)/);
});
