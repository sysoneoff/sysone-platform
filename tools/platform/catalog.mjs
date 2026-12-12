import {ANDROID_RUNTIME,androidRegistry,androidPaidReady} from './android-distribution.mjs';
import {validateEncryption,transportChunks,wrapContentKey,unwrapContentKey} from './encrypted-distribution.mjs';
import { validateMedia } from '../../public/project-one/platform/product-media.mjs';
import { DIRECT_RUNTIME, DIRECT_CHUNK, DIRECT_FILE, DIRECT_TOTAL, directSpec, checkShards } from './distribution.mjs';
import { documentForProduct } from './web-document.mjs';
import {distributionClaims} from './distribution-claims.mjs';
import { externalSpec } from './external.mjs';
import { createPublicKey, verify } from 'node:crypto';
import {
  asUser,
  access,
  checkAccess,
  audit,
  guard,
  fail,
  uuid,
  id,
  scopes,
  choice,
  str,
  number,
  hash,
  sql,
  owned,
  family,
  readBody,
  limit,
  token,
  now,
} from './common.mjs';
const digestPattern = /^[a-f0-9]{64}$/;
export function validatePackage(envelope, config) {
  if (!config.packageKey) fail(503, 'publisher_key_unavailable');
  if (
    typeof envelope?.manifest !== 'string' ||
    envelope.manifest.length > 1400000 ||
    typeof envelope.signature !== 'string' ||
    envelope.signature.length > 2048
  )
    fail(400, 'invalid_manifest');
  const raw = Buffer.from(envelope.manifest, 'base64'),
    jwk = {
      kty: 'RSA',
      n: Buffer.from(config.packageKey.modulus, 'base64').toString('base64url'),
      e: Buffer.from(config.packageKey.exponent, 'base64').toString(
        'base64url',
      ),
    };
  const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
  if (
    publicKey.asymmetricKeyDetails.modulusLength < 2048 ||
    !verify('sha256', raw, publicKey, Buffer.from(envelope.signature, 'base64'))
  )
    fail(400, 'signature_invalid');
  let m;
  try {
    m = JSON.parse(raw);
  } catch {
    fail(400, 'invalid_manifest');
  }
  if(!m||typeof m!=='object'||Array.isArray(m))fail(400,'invalid_manifest');
  id(m.product);
  choice(m.runtime, ['web/1', 'native.canvas/1', DIRECT_RUNTIME]);
  const direct=m.runtime===DIRECT_RUNTIME;
  if(direct){try{directSpec(m.distribution);}catch{fail(400,'invalid_distribution');}}
  else if(m.distribution!==undefined)fail(400,'invalid_distribution');
  if(direct&&m.distribution.provider==='https-objects'&&config.localHttpsPackageInspection!==true)fail(503,'https_distribution_not_released');
  if (
    m.schema !== 1 ||
    typeof m.version!=='string' || !/^[a-z0-9][\w.-]{0,63}$/i.test(m.version) ||
    !Array.isArray(m.files) ||
    m.files.length < 1 ||
    m.files.length > 4096
  )
    fail(400, 'invalid_manifest');
  const paths = new Set(),
    chunks = new Map();
  let total = 0;
  for (const f of m.files) {
    if (
      !f || typeof f!=='object' || typeof f.path !== 'string' ||
      f.path.length > 180 ||
      f.path
        .split('/')
        .some(
          (s) =>
            !/^[\w][\w.-]{0,63}$/.test(s) ||
            s.endsWith('.') ||
            /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s),
        ) ||
      paths.has(f.path.toLowerCase()) ||
      !digestPattern.test(f.sha256) ||
      !Array.isArray(f.chunks) ||
      f.chunks.length > 2048
    )
      fail(400, 'invalid_file');
    paths.add(f.path.toLowerCase());
    number(f.bytes, 0, direct?DIRECT_FILE:2147483648);
    let length = 0;
    for (const ch of f.chunks) {
      if (!ch || typeof ch.sha256!=='string' || !digestPattern.test(ch.sha256)) fail(400, 'invalid_chunk');
      number(ch.bytes, 1, direct?DIRECT_CHUNK:1048576);
      if (chunks.has(ch.sha256) && chunks.get(ch.sha256) !== ch.bytes)
        fail(400, 'invalid_chunk');
      chunks.set(ch.sha256, ch.bytes);
      length += ch.bytes;
    }
    if (length !== f.bytes) fail(400, 'invalid_size');
    total += length;
  }
  if (
    total > (direct?DIRECT_TOTAL:8589934592) ||
    typeof m.entry!=='string' || !m.files.some((f) => f.path === m.entry) ||
    !m.entry.endsWith(direct?'.exe':m.runtime === 'web/1' ? '.html' : '.json')
  )
    fail(400, 'invalid_entry');
  try{validateEncryption(m);const transport=transportChunks(m);if(direct)checkShards(transport);}catch{fail(400,'invalid_distribution_encryption');}
  return { m, chunks, digest: hash(raw) };
}
// Match the signed Windows identity to the immutable registry record.
export function verifiedDistribution(row,config,product,digest){
  if(!row||row.runtime!==DIRECT_RUNTIME)fail(409,'distribution_missing');
  const verified=validatePackage(JSON.parse(row.envelope),config);
  if(verified.digest!==digest||verified.m.product!==product||verified.m.version!==row.version||verified.m.runtime!==DIRECT_RUNTIME)fail(409,'invalid_distribution');
  return verified;
}
// Verify the paid package and wrapped key before any new Bucks debit.
export async function paidDistributionReady(db,config,product,digest,price){
  if(!config.encryptedDistribution)fail(503,'encrypted_distribution_disabled');
  if(!(price>0))fail(409,'encrypted_distribution_paid_only');
  const row=await db.first("SELECT k.envelope,k.version,k.runtime,d.wrapped_key,d.commitment FROM so_packages k LEFT JOIN so_distribution_keys d ON d.digest=k.digest WHERE k.product=? AND k.digest=? AND k.runtime='windows.exe/1'",product,digest);
  if(!row)fail(409,'distribution_missing');
  const verified=verifiedDistribution(row,config,product,digest);
  if(!verified.m.encryption)fail(409,'invalid_encryption');
  if(!row.wrapped_key||row.commitment!==verified.m.encryption.keyCommitment)fail(409,'distribution_key_missing');
  // Verify without returning key material to caller.
  try{unwrapContentKey(config,verified.m,digest,row.wrapped_key);}catch{fail(503,'distribution_key_unavailable');}
}
// Bind stored envelopes to their signed registry identity, not mutable index metadata.
function verifiedStoredPackage(row,config,product){
 const verified=validatePackage(JSON.parse(row.envelope),config);
 if(verified.digest!==row.digest||verified.m.product!==product||verified.m.runtime!==row.runtime||verified.m.version!==row.version)fail(409,'invalid_package');
 return verified;
}
const liveSession=(c,u)=>guard("EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime('now'))",c.user.session,u);
const currentPackage=(p,d)=>guard('EXISTS(SELECT 1 FROM so_catalog WHERE product=? AND package_digest=?)',p,d);
async function verifiedStoredChunk(objects,digest,size){
 const object=await objects.get('signed/chunks/'+digest);
 if(!object)fail(404,'chunk_missing');
 let bytes;
 try{bytes=await readBody(new Response(object),size);}catch{fail(503,'integrity_error');}
 if(bytes.length!==size||hash(bytes)!==digest)fail(503,'integrity_error');
 return bytes;
}
export async function catalog(c) {
  const { path, method, db, b, config, objects } = c,
    u = c.user?.id;
  if (path === 'runtime/token' && method === 'POST') {
    const user = asUser(c),
      p = id(b.product),
      value = token(),
      row = await db.first(
        "SELECT k.* FROM so_catalog e JOIN so_packages k ON k.digest=e.package_digest WHERE e.product=? LIMIT 1",
        p,
      );
    if (!row) fail(404, 'package_missing');
    const { m } = verifiedStoredPackage(row,config,p);
    if (
      m.runtime !== 'web/1' ||
      m.files.length !== 1 ||
      m.files[0].bytes > 8388608
    )
      fail(409, 'desktop_required');
    await db.batch([
      owned(user, p),
      family(user, p, 'launch', 0),
      liveSession(c,user),
      currentPackage(p,row.digest),
      sql('DELETE FROM so_runtime_tickets WHERE expires<=unixepoch()'),
      sql(
        'INSERT INTO so_runtime_tickets VALUES(?,?,?,?,?)',
        hash(value),
        c.user.session,
        p,
        row.digest,
        now() + 60,
      ),
    ]);
    return { token: value, product: p };
  }
  const doc = /^runtime\/document\/([\w-]+)$/.exec(path);
  if (doc && method === 'GET') {
    const user = asUser(c),
      p = id(doc[1]);
    if (
      c.request.headers.get('sec-fetch-dest') !== 'iframe' ||
      c.request.headers.get('sec-fetch-site') !== 'same-origin'
    )
      fail(403, 'shell_required');
    const value = hash(str(c.url.searchParams.get('ticket'), 20, 90));
    const row = await db.first(
      'SELECT k.* FROM so_runtime_tickets t JOIN so_packages k ON k.digest=t.package JOIN so_catalog e ON e.product=t.product AND e.package_digest=t.package WHERE t.digest=? AND t.session=? AND t.product=? AND t.expires>unixepoch()',
      value,
      c.user.session,
      p,
    );
    if (!row) fail(403, 'ticket_expired');
    await db.batch([
      owned(user, p),
      family(user, p, 'launch', 0),
      liveSession(c,user),
      guard(
        'EXISTS(SELECT 1 FROM so_runtime_tickets t JOIN so_catalog e ON e.product=t.product AND e.package_digest=t.package WHERE t.digest=? AND t.session=? AND t.product=? AND t.package=? AND t.expires>unixepoch())',
        value,c.user.session,p,row.digest,
      ),
      sql('DELETE FROM so_runtime_tickets WHERE digest=?', value),
    ]);
    const { m } = verifiedStoredPackage(row,config,p);
    if (
      m.product !== p ||
      m.runtime !== 'web/1' ||
      m.files.length !== 1 ||
      m.files[0].bytes > 8388608
    )
      fail(409, 'desktop_required');
    const f = m.files[0],
      blocks = [];
    for (const ch of f.chunks) {
      blocks.push(await verifiedStoredChunk(objects,ch.sha256,ch.bytes));
    }
    const bytes = Buffer.concat(blocks);
    if (hash(bytes) !== f.sha256) fail(503, 'integrity_error');
    await db.batch([owned(user,p),family(user,p,'launch',0),liveSession(c,user),currentPackage(p,row.digest)]);
    const policy =
      "sandbox allow-scripts; frame-ancestors 'self'; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data:; font-src data:; base-uri 'none'; form-action 'none'";
    return new Response(
      documentForProduct(
        new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      ),
      {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'content-security-policy': policy,
          'referrer-policy': 'no-referrer',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'permissions-policy':
            'camera=(), microphone=(), geolocation=(), display-capture=()',
        },
      },
    );
  }
  if (path === 'runtime/key' && method === 'GET') {
    asUser(c);
    if (!config.packageKey) fail(503, 'publisher_key_unavailable');
    return {
      modulus: config.packageKey.modulus,
      exponent: config.packageKey.exponent,
    };
  }
  if (path === 'owner/grants') {
    await checkAccess(c, 'owner');
    if (method === 'POST') {
      const target = id(b.user),
        scope = choice(b.scope, scopes);
      if(typeof b.grant!=='boolean')fail(400,'invalid_option');
      await db.batch([
        access(c, 'owner'),
        ...(b.grant ? [guard(
          "EXISTS(SELECT 1 FROM users WHERE id=? AND role<>'OWNER') AND NOT EXISTS(SELECT 1 FROM so_children WHERE user_id=?)",
          target,
          target,
        )] : []),
        b.grant === true
          ? sql(
              'INSERT OR IGNORE INTO so_grants VALUES(?,?,?)',
              target,
              scope,
              u,
            )
          : sql(
              'DELETE FROM so_grants WHERE user_id=? AND scope=?',
              target,
              scope,
            ),
        audit(u, b.grant ? 'grant.add' : 'grant.revoke', target + '/' + scope),
      ]);
    }
    return {
      items: await db.all(
        `SELECT g.user_id,g.scope,u.name,u.email,g.issuer,
                CASE WHEN f.user_id IS NULL THEN 0 ELSE 1 END AS factor_enrolled
           FROM so_grants g JOIN users u ON u.id=g.user_id
           LEFT JOIN so_factors f ON f.user_id=g.user_id
           ORDER BY g.user_id,g.scope`,
      ),
    };
  }
  if (path === 'owner/audit' && method === 'GET') {
    await checkAccess(c, 'platform.audit');
    return {
      items: await db.all(
        'SELECT actor,action,subject,created FROM so_ops ORDER BY rowid DESC LIMIT 100',
      ),
    };
  }
  // Publisher reads one latest revision per product, plus the active public edition.
  // Do not return external credentials or package signing material.
  if(path==='owner/catalog-products' && method==='GET'){
    await checkAccess(c,'catalog.write');
    const offset=number(Number(c.url.searchParams.get('offset')||0),0,1000000);
    const rows=await db.all(`SELECT e.*,(SELECT amount FROM so_prices_uzs z WHERE z.product=e.product AND z.revision=e.revision) AS priceUzs,k.runtime AS package_runtime,k.version AS package_version,EXISTS(SELECT 1 FROM so_distribution_keys d WHERE d.digest=k.digest) AS package_encrypted,x.launch_url AS external_url,
      (SELECT media_json FROM so_product_media m WHERE m.product=e.product AND m.revision=e.revision) AS media_json,
      live.revision AS live_revision,live.name AS live_name,live.price AS live_price
      FROM so_editions e LEFT JOIN so_packages k ON k.digest=e.package_digest
      LEFT JOIN so_external_products x ON x.product=e.product AND x.revision=e.revision
      LEFT JOIN so_catalog live ON live.product=e.product
      WHERE e.revision=(SELECT MAX(r.revision) FROM so_editions r WHERE r.product=e.product)
      ORDER BY e.product COLLATE NOCASE,e.product LIMIT 51 OFFSET ?`,offset);
    return {items:rows.slice(0,50),next:rows.length>50?offset+50:null,zeroCost:!!config.zeroCost};
  }
  const revisions=/^owner\/catalog-history\/([\w-]+)$/.exec(path);
  if(revisions && method==='GET'){
    await checkAccess(c,'catalog.write');
    const product=id(revisions[1]),before=number(Number(c.url.searchParams.get('before')||2147483647),1,2147483647);
    const rows=await db.all(`SELECT e.*,(SELECT amount FROM so_prices_uzs z WHERE z.product=e.product AND z.revision=e.revision) AS priceUzs,k.runtime AS package_runtime,k.version AS package_version,EXISTS(SELECT 1 FROM so_distribution_keys d WHERE d.digest=k.digest) AS package_encrypted,x.launch_url AS external_url,
      (SELECT media_json FROM so_product_media m WHERE m.product=e.product AND m.revision=e.revision) AS media_json
      FROM so_editions e LEFT JOIN so_packages k ON k.digest=e.package_digest
      LEFT JOIN so_external_products x ON x.product=e.product AND x.revision=e.revision
      WHERE e.product=? AND e.revision<? ORDER BY e.revision DESC LIMIT 51`,product,before);
    return {items:rows.slice(0,50),next:rows.length>50?rows[49].revision:null};
  }
  if (path === 'owner/catalog') {
    await checkAccess(c, 'catalog.write');
    if (method === 'GET')
      return {
        items: await db.all(
          'SELECT e.*,(SELECT amount FROM so_prices_uzs z WHERE z.product=e.product AND z.revision=e.revision) AS priceUzs,x.launch_url AS external_url FROM so_editions e LEFT JOIN so_external_products x ON x.product=e.product AND x.revision=e.revision ORDER BY e.rowid DESC LIMIT 100',
        ),
      };
    if(method!=='POST')fail(405,'method_not_allowed');
    const p = id(b.product),
      rev = number(b.base, 0, 2147483646) + 1,
      state = choice(b.state, ['draft', 'live', 'hidden']),
      kind = choice(b.kind, ['GAME', 'SOFTWARE', 'THEME']),
      price = number(b.price, 0, 100000000),
      priceUzs = b.priceUzs == null ? null : number(b.priceUzs, 1, 1000000000),
      name = str(b.name, 1, 120),
      about = str(b.about || '', 0, 4000),
      digest = b.package || null;
    if (state !== 'draft') await checkAccess(c, 'catalog.publish');
    if (digest && !digestPattern.test(digest)) fail(400, 'invalid_package');
    let ext = b.external == null ? null : externalSpec(b.external, c.url.origin);
    if(b.externalRevision!=null){
      if(ext||digest)fail(400,'ambiguous_runtime');
      const old=await db.first('SELECT launch_url,key_hash FROM so_external_products WHERE product=? AND revision=?',p,number(b.externalRevision,1,2147483647));
      if(!old)fail(404,'external_unavailable');
      ext=externalSpec({url:old.launch_url,keyHash:old.key_hash},c.url.origin);
    }
    if (digest && ext) fail(400, 'ambiguous_runtime');
    let targetClaims=[];
    if(state==='live' && digest){
      const pkg=await db.first('SELECT runtime,version,envelope FROM so_packages WHERE product=? AND digest=?',p,digest);
      if(!pkg)fail(409,'package_missing');
      if(pkg.runtime===DIRECT_RUNTIME){const {m}=verifiedDistribution(pkg,config,p,digest);targetClaims=distributionClaims(p,kind,m.distribution);if(m.encryption){if(!config.encryptedDistribution)fail(503,'encrypted_distribution_disabled');if(price===0)fail(409,'encrypted_distribution_paid_only');const stored=await db.first('SELECT wrapped_key FROM so_distribution_keys WHERE digest=? AND commitment=?',digest,m.encryption.keyCommitment);if(!stored)fail(409,'distribution_key_missing');unwrapContentKey(config,m,digest,stored.wrapped_key);}else if(price!==0)fail(409,'public_distribution_free_only');}
      else if(pkg.runtime===ANDROID_RUNTIME){if(!config.androidDistribution)fail(503,'android_distribution_disabled');const {m}=androidRegistry(pkg,config,p,digest);if(m.encryption){await checkAccess(c,'owner');await androidPaidReady(db,config,p,digest,price);}else if(price!==0)fail(409,'android_free_only');
        const previous=await db.first("SELECT k.* FROM so_editions e JOIN so_packages k ON k.digest=e.package_digest WHERE e.product=? AND e.state='live' AND k.runtime='android.apk/1' ORDER BY e.revision DESC LIMIT 1",p);
        if(previous){const prior=androidRegistry(previous,config,p,previous.digest).m;
          if(prior.packageName!==m.packageName||prior.certificateSha256!==m.certificateSha256||m.versionCode<prior.versionCode||(m.versionCode===prior.versionCode&&previous.digest!==digest))fail(409,'android_update_identity_changed');
        }}
      else if(config.zeroCost)fail(503,'package_storage_disabled');
    }
    if (state === 'live' && !digest && !ext) fail(409, 'signed_package_required');
    const ops = [
      access(c, 'catalog.write'),
      ...(state !== 'draft' ? [access(c, 'catalog.publish')] : []),
      ...(state==='live'&&digest&&price>0&&await db.first("SELECT digest FROM so_packages WHERE product=? AND digest=? AND runtime='android.apk/1'",p,digest)?[access(c,'owner')]:[]),
      guard(
        'COALESCE((SELECT MAX(revision) FROM so_editions WHERE product=?),0)=?',
        p,
        rev - 1,
      ),
      sql(
        'INSERT INTO products(id,slug,name,kind,description) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING',
        p,
        p,
        name,
        kind,
        about,
      ),
    ];
    if (digest)
      ops.push(
        guard(
          'EXISTS(SELECT 1 FROM so_packages WHERE product=? AND digest=?)',
          p,
          digest,
        ),
      );
    ops.push(...targetClaims);
    ops.push(
      sql(
        'INSERT INTO so_editions(product,revision,name,about,kind,price,state,package_digest,author) VALUES(?,?,?,?,?,?,?,?,?)',
        p,
        rev,
        name,
        about,
        kind,
        price,
        state,
        digest,
        u,
      ),
      audit(u, 'catalog.' + state, p + '/' + rev),
    );
    if (priceUzs !== null) {
      if (price === 0) fail(400, 'free_price_conflict');
      ops.push(sql('INSERT INTO so_prices_uzs(product,revision,amount) VALUES(?,?,?)', p, rev, priceUzs));
    }
    if (ext) ops.push(sql('INSERT INTO so_external_products VALUES(?,?,?,?)', p, rev, ext.url, ext.keyHash));
    if(b.media!==undefined){
      let media;try{media=validateMedia(b.media);}catch(e){fail(400,e.message);}
      ops.push(sql('INSERT INTO so_product_media(product,revision,media_json) VALUES(?,?,?)',p,rev,JSON.stringify(media)));
    }else ops.push(sql('INSERT INTO so_product_media(product,revision,media_json) SELECT product,?,media_json FROM so_product_media WHERE product=? AND revision=?',rev,p,rev-1));
    await db.batch(ops);
    return { product: p, revision: rev, state };
  }
  if(path==='owner/distribution-readiness' && method==='GET'){
    await checkAccess(c,'owner');
    let signingTrust=false,keySchema=false;
    try{const k=config.packageKey;signingTrust=!!k&&createPublicKey({key:{kty:'RSA',n:Buffer.from(k.modulus,'base64').toString('base64url'),e:Buffer.from(k.exponent,'base64').toString('base64url')},format:'jwk'}).asymmetricKeyDetails.modulusLength>=2048;}catch{}
    try{await db.first('SELECT digest FROM so_distribution_keys LIMIT 1');keySchema=true;}catch{}
    const wrappingKey=typeof config.distributionKey==='string'&&/^[a-f0-9]{64}$/i.test(config.distributionKey);
    const enabled=!!config.encryptedDistribution;
    return {enabled,signingTrust,keySchema,wrappingKey,configured:enabled&&signingTrust&&keySchema&&wrappingKey,paymentMode:config.click?.mode==='sandbox'?'sandbox':'disabled'};
  }
  if(path==='owner/distribution' && method==='POST'){
    await checkAccess(c,'catalog.write');
    const {m,digest}=validatePackage(b,config);
    if(m.runtime!==DIRECT_RUNTIME)fail(400,'invalid_distribution');
    if(!(await db.first('SELECT id FROM products WHERE id=?',m.product)))fail(409,'create_draft_first');
    let wrapped;if(m.encryption){await checkAccess(c,'owner');if(typeof b.contentKey!=='string'||! /^[a-f0-9]{128}$/.test(b.contentKey))fail(400,'invalid_content_key');wrapped=wrapContentKey(config,m,digest,b.contentKey);}else if(b.contentKey!==undefined)fail(400,'unexpected_content_key');
    await db.batch([access(c,m.encryption?'owner':'catalog.write'),
      sql('INSERT OR IGNORE INTO so_packages VALUES(?,?,?,?,?)',digest,m.product,JSON.stringify({manifest:b.manifest,signature:b.signature}),m.version,m.runtime),
      ...(m.encryption?[sql('INSERT OR IGNORE INTO so_distribution_keys(digest,commitment,wrapped_key) VALUES(?,?,?)',digest,m.encryption.keyCommitment,wrapped),guard('EXISTS(SELECT 1 FROM so_distribution_keys WHERE digest=? AND commitment=?)',digest,m.encryption.keyCommitment)]:[]),
      audit(u,'distribution.register',digest)]);
    return {product:m.product,digest,version:m.version,encrypted:!!m.encryption};
  }
  const direct=/^distribution\/([\w-]+)$/.exec(path);
  if(direct && method==='GET'){
    const user=asUser(c),p=id(direct[1]);
    const row=await db.first("SELECT k.*,e.revision,e.price FROM so_catalog e JOIN so_packages k ON k.digest=e.package_digest WHERE e.product=? AND k.runtime='windows.exe/1'",p);
    if(!row)fail(404,'distribution_missing');
    const envelope=JSON.parse(row.envelope),{m}=verifiedDistribution(row,config,p,row.digest);
    if(m.encryption){if(!config.encryptedDistribution||!(row.price>0))fail(503,'encrypted_distribution_disabled');}else if(row.price>0)fail(403,'public_distribution_free_only');
    await db.batch([owned(user,p),family(user,p,'launch',0),guard("EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime('now'))",c.user.session,user),guard('EXISTS(SELECT 1 FROM so_catalog WHERE product=? AND revision=? AND package_digest=? AND price=?)',p,row.revision,row.digest,row.price??0)]);
    return {...envelope,account:user};
  }
  const keyRequest=/^distribution-key\/([\w-]+)$/.exec(path);
  if(keyRequest&&method==='POST'){
    const user=asUser(c),p=id(keyRequest[1]);
    if(!config.encryptedDistribution)fail(503,'encrypted_distribution_disabled');
    if(typeof b.digest!=='string'||!digestPattern.test(b.digest))fail(400,'invalid_package');
    await limit(db,'distribution-key:'+user,30,60);
    const row=await db.first("SELECT k.*,e.revision,d.wrapped_key FROM so_catalog e JOIN so_packages k ON k.digest=e.package_digest JOIN so_distribution_keys d ON d.digest=k.digest WHERE e.product=? AND e.price>0 AND k.digest=? AND k.runtime='windows.exe/1'",p,b.digest);
    if(!row)fail(404,'distribution_key_missing');
    const {m,digest}=verifiedDistribution(row,config,p,b.digest);
    if(!m.encryption)fail(400,'invalid_encryption');
    await db.batch([owned(user,p),family(user,p,'launch',0),guard("EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND datetime(expires_at)>datetime('now'))",c.user.session,user),guard("EXISTS(SELECT 1 FROM so_catalog WHERE product=? AND revision=? AND package_digest=? AND price>0)",p,row.revision,digest)]);
    return {account:user,digest,contentKey:unwrapContentKey(config,m,digest,row.wrapped_key)};
  }
  const upload = /^owner\/objects\/([0-9a-f]{64})$/.exec(path);
  if (upload && method === 'PUT') {
    await checkAccess(c, 'catalog.write');
    const bytes = await readBody(c.request, 1048576);
    if (!bytes.length || hash(bytes) !== upload[1])
      fail(400, 'checksum_mismatch');
    await objects.put('signed/chunks/' + upload[1], bytes);
    return { stored: upload[1] };
  }
  if (path === 'owner/package' && method === 'POST') {
    await checkAccess(c, 'catalog.write');
    const { m, chunks, digest } = validatePackage(b, config);
    if(m.runtime===DIRECT_RUNTIME)fail(400,'use_distribution_registry');
    if (!(await db.first('SELECT id FROM products WHERE id=?', m.product)))
      fail(409, 'create_draft_first');
    for (const [h, size] of chunks) {
      if ((await objects.size('signed/chunks/' + h)) !== size)
        fail(409, 'chunk_missing');
    }
    // Write the immutable manifest first, then index chunks in bounded D1 batches.
    // An edition can point at a package only after the final registry insert.
    const manifestKey = 'signed/index/' + digest;
    await objects.put(
      manifestKey,
      Buffer.from(JSON.stringify([...chunks.keys()])),
    );
    await db.batch([
      access(c, 'catalog.write'),
      sql(
        'INSERT OR IGNORE INTO so_packages VALUES(?,?,?,?,?)',
        digest,
        m.product,
        JSON.stringify({ manifest: b.manifest, signature: b.signature }),
        m.version,
        m.runtime,
      ),
      audit(u, 'package.register', digest),
    ]);
    return { product: m.product, digest, version: m.version };
  }
  const pkg = /^packages\/([\w-]+)(?:\/objects\/([0-9a-f]{64}))?$/.exec(path);
  if (pkg && method === 'GET') {
    const user = asUser(c),
      p = id(pkg[1]);
    await db.batch([owned(user, p), family(user, p, 'launch', 0),liveSession(c,user)]);
    const row = await db.first(
      "SELECT k.* FROM so_catalog e JOIN so_packages k ON k.digest=e.package_digest WHERE e.product=? LIMIT 1",
      p,
    );
    if (!row) fail(404, 'package_missing');
    if(row.runtime===DIRECT_RUNTIME||row.runtime===ANDROID_RUNTIME)fail(409,'use_distribution_registry');
    const {chunks}=verifiedStoredPackage(row,config,p);
    const authorize=()=>db.batch([owned(user,p),family(user,p,'launch',0),liveSession(c,user),currentPackage(p,row.digest)]);
    if (!pkg[2]) {
      await authorize();
      return { ...JSON.parse(row.envelope), account: user };
    }
    if(!chunks.has(pkg[2]))fail(404,'chunk_missing');
    const bytes=await verifiedStoredChunk(objects,pkg[2],chunks.get(pkg[2]));
    await authorize();
    return new Response(bytes, {
      headers: {
        'content-type': 'application/octet-stream',
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  }
  if (path === 'owner/quota' && method === 'POST') {
    await checkAccess(c, 'finance.manage');
    const target = id(b.user),
      bytes = number(b.bytes, 0, 1073741824);
    await db.batch([
      access(c, 'finance.manage'),
      sql(
        'INSERT INTO so_quota VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET bytes=excluded.bytes',
        target,
        bytes,
      ),
      audit(u, 'cloud.quota', target),
    ]);
    return { bytes };
  }
  if (path === 'owner/badge' && method === 'POST') {
    await checkAccess(c, 'catalog.write');
    const badge = id(b.id);
    await db.batch([
      access(c, 'catalog.write'),
      sql(
        'INSERT INTO so_badges VALUES(?,?,?,?,?)',
        badge,
        str(b.label, 1, 120),
        choice(b.event, ['product.acquired', 'membership.started']),
        number(b.threshold, 1, 100000),
        number(b.xp, 0, 100000),
      ),
      audit(u, 'badge.create', badge),
    ]);
    return { id: badge };
  }
}
