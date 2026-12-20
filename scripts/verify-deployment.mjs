#!/usr/bin/env node
/**
 * FIT-CONNECT Pre- & Post-Deployment Regression Verification Script
 * Read-only, zero-dependency, safe against production (never mutates member data).
 *
 * Usage:
 *   node scripts/verify-deployment.mjs --url https://fit-connect.sinm54388.workers.dev --stage pre --out pre.json
 *   node scripts/verify-deployment.mjs --url https://fit-connect.sinm54388.workers.dev --stage post --compare pre.json
 */

import fs from 'node:fs';

const USER_AGENT = 'Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const v = argv[i + 1];
      if (!v || v.startsWith('--')) args[k] = true;
      else { args[k] = v; i++; }
    }
  }
  return args;
}

async function timedFetch(url, timeoutMs = 8000) {
  const start = Date.now();
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, 'Cache-Control': 'no-cache' },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await res.text();
  return {
    url,
    status: res.status,
    ok: res.ok,
    latencyMs: Date.now() - start,
    headers: Object.fromEntries(res.headers.entries()),
    bodyLength: body.length,
    body,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const baseUrl = String(args.url || process.env.FIT_CONNECT_PROD_URL || 'https://fit-connect.sinm54388.workers.dev').replace(/\/+$/, '');
  const stage = args.stage || 'verify';
  const maxLatencyMs = Number(args['max-latency-ms'] || 5000);

  const checks = [];
  const failures = [];

  function record(name, passed, details) {
    checks.push({ name, passed, ...details });
    if (!passed) failures.push({ name, ...details });
  }

  // 1. Root page check & security headers
  const root = await timedFetch(`${baseUrl}/`);
  record('http_root_ok', root.status === 200 && root.bodyLength > 1000, {
    status: root.status,
    latencyMs: root.latencyMs,
    bodyLength: root.bodyLength,
  });

  const requiredHeaders = [
    ['content-security-policy', (v) => Boolean(v && v.includes("default-src 'self'"))],
    ['x-content-type-options', (v) => v === 'nosniff'],
    ['x-frame-options', (v) => v === 'DENY'],
    ['referrer-policy', (v) => Boolean(v)],
  ];
  for (const [hdr, validator] of requiredHeaders) {
    const val = root.headers[hdr] || '';
    record(`security_header_${hdr}`, validator(val), { value: val ? 'present' : 'missing' });
  }

  // 2. Latency threshold
  record('root_latency_budget', root.latencyMs <= maxLatencyMs, {
    latencyMs: root.latencyMs,
    maxLatencyMs,
  });

  // 3. v2 route parity
  const v2 = await timedFetch(`${baseUrl}/v2`);
  record('http_v2_ok', v2.status === 200 && v2.bodyLength > 1000, {
    status: v2.status,
    latencyMs: v2.latencyMs,
    bodyLength: v2.bodyLength,
  });

  // 4. Extract versioned JS & CSS assets from live HTML and verify they serve 200
  const jsMatch = root.body.match(/\/fit-app\.js\?v=[0-9a-f]{16}/);
  const cssMatch = root.body.match(/\/v2\.tailwind\.css\?v=[0-9a-f]{16}/);
  record('html_has_versioned_assets', Boolean(jsMatch && cssMatch), {
    jsAsset: jsMatch?.[0] || null,
    cssAsset: cssMatch?.[0] || null,
  });

  if (jsMatch) {
    const jsRes = await timedFetch(`${baseUrl}${jsMatch[0]}`);
    record('asset_fit_app_js_ok', jsRes.status === 200 && jsRes.bodyLength > 5000, {
      status: jsRes.status,
      latencyMs: jsRes.latencyMs,
      bodyLength: jsRes.bodyLength,
    });
  }
  if (cssMatch) {
    const cssRes = await timedFetch(`${baseUrl}${cssMatch[0]}`);
    record('asset_v2_css_ok', cssRes.status === 200 && cssRes.bodyLength > 1000, {
      status: cssRes.status,
      latencyMs: cssRes.latencyMs,
      bodyLength: cssRes.bodyLength,
    });
  }

  // 5. PWA manifest check
  const manifest = await timedFetch(`${baseUrl}/manifest.webmanifest`);
  let manifestValid = false;
  try {
    const parsed = JSON.parse(manifest.body);
    manifestValid = manifest.status === 200 && Boolean(parsed.name || parsed.short_name);
  } catch {
    manifestValid = false;
  }
  record('pwa_manifest_ok', manifestValid, { status: manifest.status, latencyMs: manifest.latencyMs });

  // 6. Read-only API non-5xx check (unauthenticated request must not 500)
  const apiRes = await timedFetch(`${baseUrl}/api/records`);
  record('api_non_5xx_health', apiRes.status >= 200 && apiRes.status < 500, {
    status: apiRes.status,
    latencyMs: apiRes.latencyMs,
  });

  const report = {
    stage,
    timestamp: new Date().toISOString(),
    baseUrl,
    jsAsset: jsMatch?.[0] || null,
    cssAsset: cssMatch?.[0] || null,
    passed: failures.length === 0,
    totalChecks: checks.length,
    failedChecks: failures.length,
    checks,
    failures,
  };

  if (args.compare && fs.existsSync(args.compare)) {
    const baseline = JSON.parse(fs.readFileSync(args.compare, 'utf8'));
    report.comparison = {
      baselineTimestamp: baseline.timestamp,
      baselinePassed: baseline.passed,
      assetChanged: baseline.jsAsset !== report.jsAsset || baseline.cssAsset !== report.cssAsset,
      baselineJsAsset: baseline.jsAsset,
      currentJsAsset: report.jsAsset,
      regressionDetected: baseline.passed && !report.passed,
    };
  }

  if (args.out) {
    fs.writeFileSync(args.out, JSON.stringify(report, null, 2) + '\n', 'utf8');
  }

  console.log(JSON.stringify(report, null, 2));
  if (!report.passed) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`VERIFY_ERROR: ${err.message}`);
  process.exit(1);
});
