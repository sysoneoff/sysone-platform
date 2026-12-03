/* A distributable HTML contains every module, cover, startup clip and system glyph. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSETS } from '../../public/project-one/model.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/project-one');
export function standaloneHTML(release = null) {
  const types = {
    svg: 'image/svg+xml',
    png: 'image/png',
    webp: 'image/webp',
    mp4: 'video/mp4',
    wav: 'audio/wav',
  };
  const embed = {};
  for (const [key, p] of Object.entries(ASSETS)) {
    embed[key] =
      'data:' +
      types[p.split('.').pop()] +
      ';base64,' +
      readFileSync(path.join(root, 'assets', p)).toString('base64');
  }
  const js = Object.fromEntries(
    ['model', 'icons', 'persistence', 'studio', 'main'].map((name) => {
      const text = readFileSync(path.join(root, name + '.mjs'), 'utf8').replace(
        /from '(\.\/([a-z]+)\.mjs)'/g,
        (_m, _p, k) => "from 'sysone/" + k + "'",
      );
      return [
        'sysone/' + name,
        'data:text/javascript;base64,' + Buffer.from(text).toString('base64'),
      ];
    }),
  );
  let html = readFileSync(path.join(root, 'index.html'), 'utf8')
    .replace('href="./assets/brand/glyph.svg"', 'href="' + embed.glyph + '"')
    .replace(
      /<link rel="stylesheet" href="([^"]+)">/g,
      (_m, p) => '<style>' + readFileSync(path.join(root, p), 'utf8') + '</style>',
    )
    .replace(
      '<script type="module" src="./main.mjs"></script>',
      () =>
        '<script>globalThis.SYSONE_RELEASE=' +
        JSON.stringify(release).replace(/</g, '\\u003c') +
        ';globalThis.SYSONE_EMBED=' +
        JSON.stringify(embed) +
        '</script><script type="importmap">' +
        JSON.stringify({ imports: js }) +
        '</script><script type="module">import "sysone/main"</script>',
    );
  return html;
}
