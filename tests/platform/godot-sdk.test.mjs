import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('Godot SDK uses bounded cooperative loopback transport',()=>{
 const t=read('sdk/godot/addons/sysone/transport.gd'),s=read('sdk/godot/addons/sysone/sysone.gd');
 assert.match(t,/connect_to_host\("127\.0\.0\.1", port\)/);
 assert.match(t,/MAX_REQUEST := 4096/);assert.match(t,/MAX_RESPONSE := 8192/);assert.match(t,/TIMEOUT_MS := 4000/);
 assert.match(t,/put_partial_data/);assert.match(t,/get_partial_data/);assert.match(t,/await tree.process_frame/);
 assert.doesNotMatch(t,/\.put_data\(|\.get_data\(|HTTPRequest|print\(/);
 assert.match(t,/reply.get\("id"\) != request_id/);
 assert.match(s,/HEARTBEAT_SECONDS := 15\.0/);
 assert.match(s,/create_timer\(HEARTBEAT_SECONDS, true, false, true\)/);
 assert.match(s,/_context.clear\(\)\n\t_set_status\("disconnected"\)/);
 assert.match(s,/OS.has_feature\("editor"\) and OS.is_debug_build\(\)/);
 assert.match(s,/if no_runtime:/);
 assert.match(s,/data.product == _expected_product and data.saveDirectory == _expected_save/);
});
test('Godot addon installation and isolated fixture exist',()=>{
 const p=read('sdk/godot/addons/sysone/plugin.gd'),g=read('sdk/godot/project.godot'),r=read('sdk/godot/tests/run.py');
 assert.match(p,/add_autoload_singleton\(AUTOLOAD_NAME, AUTOLOAD_PATH\)/);
 assert.match(p,/if existing == ""/);
 assert.match(g,/SysOne="\*res:\/\/addons\/sysone\/sysone.gd"/);
 assert.match(r,/--headless/);
 assert.match(r,/"fragmented", "wrong-id", "wrong-context", "denied", "oversized", "closed", "absent", "malformed"/);
});
