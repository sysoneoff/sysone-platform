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
 assert.match(s,/_context.clear\(\)\r?\n\t_set_status\("disconnected"\)/);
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

test('Cloud Save transfer is bounded, direct and never writes local files',()=>{
 const t=read('sdk/godot/addons/sysone/transport.gd'),s=read('sdk/godot/addons/sysone/sysone.gd'),c=read('sdk/godot/addons/sysone/cloud_transfer.gd');
 assert.match(t,/"cloud.ticket"/);assert.match(s,/func cloud_upload\(/);assert.match(s,/func cloud_download\(/);
 assert.match(c,/http.max_redirects = 0/);assert.match(c,/http.body_size_limit/);assert.match(c,/http.request_raw/);assert.match(c,/digest\(body\) != t.digest/);
 assert.doesNotMatch(c,/FileAccess|DirAccess|sysone_session/);
});

test('Godot per-game adapter is optional, bounded and rejects mismatched builds',()=>{
 const s=read('sdk/godot/addons/sysone/sysone.gd'),t=read('sdk/godot/addons/sysone/transport.gd'),g=read('sdk/godot/addons/sysone/game_integration.gd'),r=read('sdk/godot/tests/run.py');
 assert.match(t,/"game.integration"/);
 assert.match(s,/func read_game_integration\(\)/);
 assert.match(s,/GameIntegration.valid\(response.get\("integration"\), _expected_product\)/);
 assert.match(s,/func matches_multiplayer_build\(/);
 assert.match(g,/build\[key\] != snapshot\[key\]/);
 assert.match(g,/snapshot.status != "configured"/);
 assert.match(g,/for key in d:/);
 assert.doesNotMatch(g,/HTTPRequest|FileAccess|sysone_session|clientSecret/);
 assert.match(r,/"integration-wrong-product"/);
 assert.match(r,/"integration-denied"/);
});

test('Godot harness exposes parser and timeout diagnostics without leaking launch nonce',()=>{
 const r=read('sdk/godot/tests/run.py'),t=read('sdk/godot/addons/sysone/transport.gd'),s=read('sdk/godot/addons/sysone/sysone.gd');
 assert.match(t,/static func request_runtime\(/);
 assert.doesNotMatch(t,/static func call\(/);
 assert.doesNotMatch(s,/Transport\.call\(/);
 assert.match(r,/except subprocess\.TimeoutExpired as exc:/);
 assert.match(r,/safe_output\(exc.stderr, nonce\)/);
 assert.match(r,/value.replace\(nonce, '\[REDACTED\]'\)/);
 assert.match(r,/--quit-after/);
 assert.match(r,/--case/);
 assert.match(r,/Failed to load script/);
});

test('Godot cooperative requests distinguish rejection from transport loss and have headless fixtures',()=>{
 const s=read('sdk/godot/addons/sysone/sysone.gd'),r=read('sdk/godot/tests/run.py'),f=read('sdk/godot/tests/fixture.gd');
 assert.ok(s.includes('reply.get("error") != "request_rejected"'));
 assert.ok(s.includes('_mark_disconnected()'));
 for(const mode of ['checkpoint-flow','checkpoint-invalid','checkpoint-disconnect']) assert.ok(r.includes(mode));
 assert.ok(r.includes('checkpoint-fixture'));
 assert.ok(f.includes('await SysOne.acknowledge_save'));
});
