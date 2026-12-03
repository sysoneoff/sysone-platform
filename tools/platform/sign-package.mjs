import {
  createHash,
  sign,
  createPrivateKey,
  createPublicKey,
} from 'node:crypto';
import { mkdir, readFile, readdir, writeFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const hash = (b) => createHash('sha256').update(b).digest('hex');
export async function pack({
  product,
  version,
  runtime,
  entry,
  source,
  output,
  key,
}) {
  if (
    !/^[a-zA-Z0-9][\w-]{0,95}$/.test(product) ||
    !/^[\da-z][\w.-]{0,63}$/i.test(version) ||
    !['web/1', 'native.canvas/1'].includes(runtime)
  )
    throw Error('Invalid product, version or runtime');
  const privateKey = createPrivateKey(key);
  if (
    privateKey.asymmetricKeyType !== 'rsa' ||
    privateKey.asymmetricKeyDetails.modulusLength < 2048
  )
    throw Error('RSA 2048+ required');
  const files = [];
  const objects = path.join(output, 'objects');
  const names = new Set();
  await mkdir(objects, { recursive: true });
  async function walk(current) {
    for (const file of (await readdir(path.join(source, current))).sort()) {
      const relative = path.posix.join(current, file);
      if (
        !/^[\w][\w.-]{0,63}$/.test(file) ||
        file.endsWith('.') ||
        /^(con|nul|prn|aux|com\d|lpt\d)(\.|$)/i.test(file) ||
        relative.length > 180 ||
        names.has(relative.toLowerCase())
      )
        throw Error('Invalid or ambiguous path');
      names.add(relative.toLowerCase());
      const target = path.join(source, relative),
        stat = await lstat(target);
      if (stat.isDirectory()) {
        await walk(relative);
        continue;
      }
      if (!stat.isFile() || stat.size > 2147483648)
        throw Error('Expected regular file');
      const { open } = await import('node:fs/promises');
      const stream = await open(target, 'r');
      const chunks = [],
        digest = createHash('sha256');
      let bytes = 0;
      try {
        for await (const block of stream.createReadStream({
          highWaterMark: 1048576,
        })) {
          const sha256 = hash(block);
          await writeFile(path.join(objects, sha256), block);
          chunks.push({ bytes: block.length, sha256 });
          digest.update(block);
          bytes += block.length;
        }
      } finally {
        await stream.close();
      }
      files.push({
        path: relative,
        bytes,
        sha256: digest.digest('hex'),
        chunks,
      });
    }
  }
  await walk('');
  if (
    !files.some((f) => f.path === entry) ||
    !entry.endsWith(runtime === 'web/1' ? '.html' : '.json') ||
    files.length > 4096 ||
    files.reduce((s, f) => s + f.bytes, 0) > 8589934592
  )
    throw Error('Invalid entry or manifest');
  const raw = Buffer.from(
    JSON.stringify({ schema: 1, product, version, runtime, entry, files }),
  );
  if (raw.length > 1048576) throw Error('Manifest too large');
  const signature = sign('sha256', raw, privateKey).toString('base64');
  const { n, e } = createPublicKey(privateKey).export({ format: 'jwk' });
  const envelope = { manifest: raw.toString('base64'), signature };
  await writeFile(path.join(output, 'envelope.json'), JSON.stringify(envelope));
  await writeFile(
    path.join(output, 'product-key.json'),
    JSON.stringify({
      modulus: Buffer.from(n, 'base64url').toString('base64'),
      exponent: Buffer.from(e, 'base64url').toString('base64'),
    }),
  );
  return envelope;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [product, version, runtime, entry, source, output, keyFile] =
    process.argv.slice(2);
  if (!keyFile)
    throw Error('product version runtime entry source output private-key.pem');
  await pack({
    product,
    version,
    runtime,
    entry,
    source,
    output,
    key: await readFile(keyFile),
  });
}
