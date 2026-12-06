import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const source = await readFile(new URL('./cloudflare-worker.js', import.meta.url), 'utf8');
const worker = (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).default;
const origin = 'https://fit-connect.example';
for (const file of ['fit-app.js', 'v2.tailwind.css']) {
  test(file + ': only current byte version becomes immutable', async () => {
    const body = await readFile(new URL('./cloudflare-assets/' + file, import.meta.url));
    const version = createHash('sha256').update(body).digest('hex').slice(0,16);
    const env = { ASSETS: { fetch: async request => new Response(request.method === 'HEAD' ? null : body, {
      headers: {'Cache-Control':'public, max-age=0, must-revalidate','Content-Type':file.endsWith('.js')?'application/javascript':'text/css','X-Content-Type-Options':'nosniff'}
    }) }};
    for (const suffix of ['', '?v=old', '?v='+version+'&x=1', '?v='+version]) {
      const response = await worker.fetch(new Request(origin+'/'+file+suffix),env);
      assert.equal(response.headers.get('Cache-Control').includes('immutable'),suffix==='?v='+version);
      assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff');
      assert.deepEqual(Buffer.from(await response.arrayBuffer()),body);
    }
    const response = await worker.fetch(new Request(origin+'/'+file+'?v='+version), {ASSETS:{fetch:async()=>new Response('missing',{status:404})}});
    assert.equal(response.status,404);
    assert.equal(response.headers.get('Cache-Control'),null);
  });
}
