import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createHmac } from 'node:crypto';
import { sendR2Video } from './cloudflare-assets/fit-video-transfer.mjs';

const workerSource = await readFile(new URL('./cloudflare-worker.js', import.meta.url), 'utf8');
const worker = (await import('data:text/javascript;base64,' + Buffer.from(workerSource).toString('base64'))).default;
const origin = 'https://fit-connect.example';
const base = 'https://test.supabase.co';
const credential = 'test-coach';
const date = '2026-11-23';
const partBytes = 6 * 1024 * 1024;
const memberId = 'test-member-id';

function fakeBucket() {
  const objects = new Map();
  const uploads = new Map();
  const head = async path => objects.get(path) ?? null;
  return {
    headReads: 0,
    async head(path) {
      this.headReads++;
      return head(path);
    },
    async put(path, body, options) {
      if (objects.has(path)) {
        await body.cancel();
        return null;
      }
      const bytes = new Uint8Array(await new Response(body).arrayBuffer());
      const object = { bytes, size: bytes.length, httpMetadata: options.httpMetadata };
      objects.set(path, object);
      return object;
    },
    async get(path, { range } = {}) {
      const object = await head(path);
      if (!object) return null;
      const bytes = range ? object.bytes.slice(range.offset, range.offset + range.length) : object.bytes;
      return { ...object, body: new Blob([bytes]).stream() };
    },
    async createMultipartUpload(path, options) {
      const uploadId = crypto.randomUUID();
      uploads.set(uploadId, { path, options, parts: new Map() });
      return { uploadId };
    },
    resumeMultipartUpload(path, uploadId) {
      const upload = uploads.get(uploadId);
      assert.equal(upload.path, path);
      return {
        async uploadPart(partNumber, body) {
          upload.parts.set(partNumber, Buffer.from(await new Response(body).arrayBuffer()));
          return { partNumber, etag: String(partNumber).repeat(192) };
        },
        async complete(parts) {
          const bytes = Buffer.concat(parts.map(({ partNumber }) => upload.parts.get(partNumber)));
          const object = { bytes, size: bytes.length, httpMetadata: upload.options.httpMetadata };
          objects.set(path, object);
          uploads.delete(uploadId);
          return { size: object.size };
        }
      };
    }
  };
}

test('R2 media uses member-scoped records and preserves existing Supabase playback', async t => {
  const rows = new Map();
  let failReadyWriteFor;
  const upstream = globalThis.fetch;
  const env = { FIT_MEDIA: fakeBucket(), SUPABASE_URL: base, SUPABASE_SECRET_KEY: 'test', TRAINER_PASSWORD: credential, MEMBER_SESSION_SECRET: 'test-only-session-secret-with-at-least-32-bytes' };
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.origin === origin) return worker.fetch(new Request(input, options), env);
    assert.equal(url.origin, base);
    if (url.pathname === '/rest/v1/fit_members') {
      const name = url.searchParams.get('name');
      return Response.json([{ id: name === 'eq.Another member' ? 'different-id' : memberId, is_archived: false }]);
    }
    if (url.pathname === '/rest/v1/fit_direct_videos') {
      if (options.method === 'POST') {
        const row = JSON.parse(options.body);
        if (rows.has(row.id)) return Response.json([]);
        rows.set(row.id, { ...row, state: 'pending' });
        return Response.json([rows.get(row.id)]);
      }
      if (!url.searchParams.has('id')) {
        return Response.json([...rows.values()].filter(row =>
          url.searchParams.get('member_id') === 'eq.' + row.member_id && row.state === 'ready'));
      }
      const row = rows.get(url.searchParams.get('id')?.slice(3));
      if (!row || url.searchParams.get('member_id') !== 'eq.' + row.member_id) return Response.json([]);
      if (options.method === 'PATCH') {
        if (row.id === failReadyWriteFor) {
          failReadyWriteFor = null;
          return Response.json({}, { status: 503 });
        }
        Object.assign(row, JSON.parse(options.body));
      }
      return Response.json([row]);
    }
    if (url.pathname.startsWith('/storage/v1/object/sign/fit-direct-videos/'))
      return Response.json({ signedURL: '/object/sign/legacy-video?token=mock-only' });
    if (url.pathname.startsWith('/storage/v1/object/upload/sign/fit-direct-videos/'))
      return Response.json({ url: '/object/upload/sign/legacy-upload?token=mock-only' });
    assert.fail('Unexpected upstream request ' + url.pathname);
  };
  t.after(() => { globalThis.fetch = upstream; });
  const record = (action, params, overrides = {}, runtime = env) => worker.fetch(new Request(origin + '/api/records', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, member: 'Test member', password: credential, date, ...params, ...overrides })
  }), runtime);
  const create = async (id, size, runtime = env) => {
    const response = await record('directVideoBegin', { id, size, name: 'test.mp4', mime: 'video/mp4' }, {}, runtime);
    assert.equal(response.status, 200);
    return response.json();
  };
  const media = (url, options) => worker.fetch(new Request(url, options), env);
  const small = crypto.randomUUID();
  const begin = await create(small, 4);
  assert.equal(begin.storage, 'r2');
  assert.equal((await record('directVideoFinish', { id: small })).status, 409);
  assert.equal((await media(begin.url)).status, 403);
  const put = (payload, originHeader = origin) => media(begin.url, {
    method: 'PUT', body: payload, headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(payload.length), Origin: originHeader }
  });
  assert.equal((await put('abc')).status, 422);
  assert.equal((await put('abcd', 'https://other.example')).status, 403);
  assert.equal((await put('abcd')).status, 204);
  assert.equal((await put('wxyz')).status, 204);
  assert.equal((await create(small, 4)).alreadyTransferred, true, 'retry finds the uploaded small R2 object');
  assert.equal((await record('directVideoFinish', { id: small })).status, 200);
  await t.test('member video list primes only bounded ready native R2 grants without additional storage reads', async () => {
    const fixtureSession = member => {
      const payload = Buffer.from(JSON.stringify({m:member,exp:Date.now()+60_000})).toString('base64url');
      return payload+'.'+createHmac('sha256',env.MEMBER_SESSION_SECRET).update('fit-member-v1.'+payload).digest('base64url');
    };
    const memberRecord = (params, overrides = {}) => record('directVideoList',params,{password:undefined,session:fixtureSession('Test member'),...overrides});
    const original = rows.get(small);
    const fixtures = [
      {...original, id:crypto.randomUUID(), storage_path:'legacy/old.mp4'},
      {...original, id:crypto.randomUUID(), state:'pending'},
      {...original, id:crypto.randomUUID(), state:'deleted'},
      {...original, id:crypto.randomUUID(), mime:'image/jpeg'},
      {...original, id:crypto.randomUUID(), member_id:'different-id'},
      ...Array.from({length:15},()=>({...original,id:crypto.randomUUID()}))
    ];
    for (const row of fixtures) rows.set(row.id,row);
    try {
      const before=env.FIT_MEDIA.headReads;
      const response=await memberRecord({playbackHints:true});
      assert.equal(response.status,200);
      assert.equal(response.headers.get('Cache-Control'),'no-store');
      const result=await response.json();
      assert.equal(result.playbackHints.length,12);
      assert.equal(env.FIT_MEDIA.headReads,before);
      assert.ok(result.videos.length>result.playbackHints.length);
      assert.ok(result.videos.every(row=>!Object.hasOwn(row,'storage_path')&&!Object.hasOwn(row,'url')));
      assert.ok(fixtures.slice(0,5).every(row=>!result.playbackHints.some(hint=>hint.id==='direct:'+row.id)));
      const hint=result.playbackHints.find(item=>item.id==='direct:'+small);
      const partial=await media(hint.url,{headers:{Range:'bytes=0-1'}});
      assert.equal(partial.status,206);
      assert.equal(await partial.text(),'ab');
      assert.equal(partial.headers.get('Cache-Control'),'private, no-store');
      assert.equal((await media(hint.url,{method:'PUT'})).status,403);
      assert.equal((await memberRecord({playbackHints:true},{member:'Another member'})).status,403);
      const normal=await (await memberRecord({})).json();
      assert.equal(normal.playbackHints,undefined);
      assert.equal((await (await record('directVideoList',{playbackHints:true})).json()).playbackHints,undefined);
    } finally { for(const row of fixtures) rows.delete(row.id); }
  });
  assert.equal((await record('directVideoPlay', { id: small }, { member: 'Another member' })).status, 404);
  const beforeGrant = env.FIT_MEDIA.headReads;
  const grantResponse = await record('directVideoPlay', { id: small });
  assert.match(grantResponse.headers.get('Server-Timing'), /video_grant;dur=/);
  const play = await grantResponse.json();
  assert.equal(env.FIT_MEDIA.headReads, beforeGrant, 'native R2 video grant does not perform redundant storage HEAD');
  const signedUrl = new URL(play.url);
  signedUrl.searchParams.set('grant', signedUrl.searchParams.get('grant') + '.modified');
  assert.equal((await media(signedUrl)).status, 403);
  assert.equal((await media(play.url, { method: 'PUT' })).status, 403);
  assert.equal(await (await media(play.url)).text(), 'abcd');
  const head = await media(play.url, { method: 'HEAD' });
  assert.equal(head.headers.get('Content-Length'), '4');
  assert.equal(head.headers.get('Cache-Control'), 'private, no-store');
  const beforeRange = env.FIT_MEDIA.headReads;
  const range = await media(play.url, { headers: { Range: 'bytes=-2' } });
  assert.equal(range.status, 206);
  assert.match(range.headers.get('Server-Timing'), /media;dur=/);
  assert.equal(range.headers.get('Content-Range'), 'bytes 2-3/4');
  assert.equal(await range.text(), 'cd');
  assert.equal(env.FIT_MEDIA.headReads, beforeRange, 'verified range should use one R2 get');
  assert.equal((await media(play.url, { headers: { Range: 'bytes=4-' } })).status, 416);
  // A mismatched grant must never serve bytes, whether requesting the entire
  // object, an initial range (Safari), an end range or HEAD.
  const smallRow = rows.get(small);
  const expectedMime = smallRow.mime;
  smallRow.mime = 'video/quicktime';
  const wrongMime = await (await record('directVideoPlay', { id: small })).json();
  smallRow.mime = expectedMime;
  for (const options of [{}, {method:'HEAD'}, {headers:{Range:'bytes=0-1'}}, {headers:{Range:'bytes=-2'}}])
    assert.equal((await media(wrongMime.url, options)).status, 409);
  const expectedSize = smallRow.size_bytes;
  smallRow.size_bytes = 5;
  const wrongSize = await (await record('directVideoPlay', { id: small })).json();
  smallRow.size_bytes = expectedSize;
  assert.equal((await media(wrongSize.url)).status, 409);
  assert.equal((await media(wrongSize.url,{headers:{Range:'bytes=0-1'}})).status, 409);

  const large = crypto.randomUUID();
  const file = new Blob([new Uint8Array(partBytes * 8), 'end']);
  assert.ok(file.size > 50_000_000);
  const multipart = await create(large, file.size);
  const job = {};
  const sentParts = [];
  let interrupted = false;
  let activeParts = 0;
  let peakParts = 0;
  const transfer = async (url, body, headers, onProgress) => {
    const part = new URL(url).searchParams.get('part');
    sentParts.push(part);
    activeParts++;
    peakParts = Math.max(peakParts, activeParts);
    try {
      await new Promise(resolve => setTimeout(resolve, part === '2' ? 10 : 0));
      if (part === '1' && !interrupted) return { status: 403, ok: false };
      onProgress(50, Math.floor(body.size / 2));
      const response = await media(url, { method: 'PUT', body, headers: { ...headers, 'Content-Length': String(body.size) } });
      return { status: response.status, ok: response.ok, text: await response.text() };
    } finally {
      activeParts--;
    }
  };
  await assert.rejects(sendR2Video(file, multipart, job, transfer, () => {}, () => {}), /403/);
  assert.equal(activeParts, 0);
  assert.equal(job.r2Multipart.parts[0], undefined);
  assert.equal(job.r2Multipart.parts[1].partNumber, 2);
  interrupted = true;
  const progress = [];
  await sendR2Video(file, multipart, job, transfer, (_percent, bytes) => progress.push(bytes), () => {});
  assert.equal(peakParts, 2);
  assert.deepEqual(sentParts, ['1', '2', '1', '3', '4', '5', '6', '7', '8', '9']);
  assert.ok(progress[0] >= partBytes);
  assert.ok(progress.every((bytes, index) => bytes >= (progress[index - 1] ?? 0) && bytes <= file.size));
  assert.equal(progress.at(-1), file.size);
  assert.equal((await record('directVideoFinish', { id: large })).status, 200);
  const largePlay = await (await record('directVideoPlay', { id: large })).json();
  assert.equal(await (await media(largePlay.url, { headers: { Range: 'bytes=-3' } })).text(), 'end');

  const fastId = crypto.randomUUID();
  const fastFile = new Blob([new Uint8Array(partBytes), 'fast']);
  const fastBegin = await (await record('directVideoBegin', {
    id: fastId, size: fastFile.size, name: 'fast.mp4', mime: 'video/mp4', multipartV2: true
  })).json();
  assert.ok(fastBegin.multipartUrl);
  sentParts.length = 0;
  const fastParts = await sendR2Video(fastFile, fastBegin, {}, transfer, () => {}, () => {});
  assert.deepEqual(sentParts, ['1','2']);
  assert.equal(await env.FIT_MEDIA.head(rows.get(fastId).storage_path), null, 'registration completes the uploaded parts');
  assert.equal((await record('directVideoFinish', { id: fastId, multipart: { ...fastParts, parts: [] } })).status, 422);
  const otherPending = crypto.randomUUID();
  await create(otherPending, fastFile.size);
  assert.equal((await record('directVideoFinish', { id: otherPending, multipart: fastParts })).status, 422);
  assert.equal((await record('directVideoFinish', { id: small, multipart: fastParts }, { member: 'Another member' })).status, 404);
  failReadyWriteFor = fastId;
  assert.equal((await record('directVideoFinish', { id: fastId, multipart: fastParts })).status, 502);
  assert.equal(rows.get(fastId).state, 'pending');
  const recovery = await (await record('directVideoBegin', {
    id: fastId, size: fastFile.size, name: 'fast.mp4', mime: 'video/mp4', multipartV2: true
  })).json();
  assert.equal(recovery.alreadyTransferred, true);
  assert.equal((await record('directVideoFinish', { id: fastId, multipart: fastParts })).status, 200);
  assert.equal((await record('directVideoFinish', { id: fastId, multipart: fastParts })).status, 200);
  const fastPlay = await (await record('directVideoPlay', { id: fastId })).json();
  assert.equal(await (await media(fastPlay.url, { headers: { Range: 'bytes=-4' } })).text(), 'fast');

  const maximum = await create(crypto.randomUUID(), 100_000_000);
  assert.equal(maximum.storage, 'r2');
  const overLimit = await record('directVideoBegin', {
    id: crypto.randomUUID(), size: 100_000_001, name: 'too-large.mp4', mime: 'video/mp4'
  });
  assert.equal(overLimit.status, 413);
  const overLegacyLimit = await record('directVideoBegin', {
    id: crypto.randomUUID(), size: 50_000_001, name: 'large.mp4', mime: 'video/mp4'
  }, {}, { ...env, FIT_MEDIA: undefined });
  assert.equal(overLegacyLimit.status, 413);

  const old = crypto.randomUUID();
  const legacy = await create(old, 4, { ...env, FIT_MEDIA: undefined });
  assert.equal(new URL(legacy.url).origin, base);
  assert.equal(new URL((await create(old, 4)).url).origin, base, 'pending Supabase upload keeps its original provider');
  const row = rows.get(old);
  row.state = 'ready';
  assert.equal(new URL((await (await record('directVideoPlay', { id: old })).json()).url).origin, base);
  await env.FIT_MEDIA.put('r2/fit-direct-videos/' + row.storage_path, 'abcd', { httpMetadata: { contentType: 'video/mp4' } });
  const moved = await (await record('directVideoPlay', { id: old })).json();
  assert.equal(await (await media(moved.url)).text(), 'abcd');
  const migratedHeads = env.FIT_MEDIA.headReads;
  const migratedRange = await media(moved.url, {headers:{Range:'bytes=0-1'}});
  assert.equal(migratedRange.status, 206);
  assert.equal(await migratedRange.text(), 'ab');
  assert.equal(env.FIT_MEDIA.headReads, migratedHeads, 'migrated R2 grant carries known storage size');
});
