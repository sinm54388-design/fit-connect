// Run after modifying the startup JS or CSS; smoke checks reject stale versions.
const fs = require('node:fs');
const crypto = require('node:crypto');
const files = ['fit-app.js', 'v2.tailwind.css'];
for (const name of files) {
  const version = crypto.createHash('sha256').update(fs.readFileSync('cloudflare-assets/' + name)).digest('hex').slice(0, 16);
  for (const page of ['index.html', 'v2.html']) {
    const path = 'cloudflare-assets/' + page;
    const source = fs.readFileSync(path, 'utf8');
    const escaped = name.replaceAll('.', '\\.');
    fs.writeFileSync(path, source.replace(new RegExp('/' + escaped + '\\?v=[^"]+', 'g'), '/' + name + '?v=' + version));
  }
  const path = 'cloudflare-worker.js';
  const source = fs.readFileSync(path, 'utf8');
  const marker = new RegExp("(\\['/" + name.replaceAll('.', '\\.') + "', ')[0-9a-f]{16}('\\])");
  if (!marker.test(source)) throw new Error('missing asset version: ' + name);
  fs.writeFileSync(path, source.replace(marker, (_, prefix, suffix) => prefix + version + suffix));
}
