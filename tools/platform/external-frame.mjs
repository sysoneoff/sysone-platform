import { asUser, id, fail, hash, str, token, owned, family, guard } from './common.mjs';

const escape = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
export async function externalFrame(c) {
  const { path, method, db, b, request } = c;
  if (method !== 'POST') fail(405, 'method_not_allowed');
  const user = asUser(c), product = id(b.product);
  const revision = await db.first('SELECT x.revision,x.launch_url FROM so_external_products x JOIN so_catalog e ON e.product=x.product AND e.revision=x.revision WHERE x.product=?', product);
  if (!revision) fail(404, 'external_unavailable');
  const guards = [owned(user, product), family(user, product, 'launch', 0), guard("EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime('now'))", c.user.session, user), guard('EXISTS(SELECT 1 FROM so_catalog WHERE product=? AND revision=?)', product, revision.revision)];
  if (path === 'external/status') {
    await db.batch(guards);
    return { product, account: user, revision: revision.revision };
  }
  if (request.headers.get('sec-fetch-dest') !== 'iframe' || request.headers.get('sec-fetch-site') !== 'same-origin') fail(403, 'shell_required');
  const ticket = str(b.ticket, 32, 32);
  if (!/^[a-zA-Z0-9_-]{32}$/.test(ticket)) fail(403, 'invalid_external_grant');
  await db.batch([...guards, guard('EXISTS(SELECT 1 FROM so_external_tickets WHERE digest=? AND product=? AND revision=? AND session=? AND expires>unixepoch())', hash(ticket), product, revision.revision, c.user.session)]);
  const url = new URL(revision.launch_url);
  if (url.protocol !== 'https:' || url.origin === c.url.origin || url.username || url.password) fail(409, 'invalid_external_url');
  const nonce = token();
  const html = `<!doctype html><html lang="uz"><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>SysOne Runtime</title><style nonce="${nonce}">html,body,iframe{width:100%;height:100%;border:0;margin:0;background:#10141f}form{display:none}</style><iframe name="product" title="${escape(product)}" sandbox="allow-scripts allow-forms allow-same-origin" referrerpolicy="no-referrer" allow="camera 'none'; microphone 'none'; geolocation 'none'; display-capture 'none'"></iframe><form id="launch" method="post" action="${escape(url.href)}" target="product"><input type="hidden" name="product" value="${escape(product)}"><input type="hidden" name="ticket" value="${escape(ticket)}"></form><script nonce="${nonce}">const f=document.getElementById('launch');f.submit();f.remove();</script></html>`;
  return new Response(html, {headers:{
    'content-type':'text/html; charset=utf-8',
    'cache-control':'private, no-store', 'referrer-policy':'no-referrer', 'x-content-type-options':'nosniff',
    'content-security-policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; frame-src ${url.origin}; form-action ${url.origin}; frame-ancestors 'self'; object-src 'none'; base-uri 'none'`,
    'permissions-policy':'camera=(), microphone=(), geolocation=(), display-capture=()',
  }});
}
