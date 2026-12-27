// The network layer of scripts/kit-sync and scripts/maintain: GitHub's REST API over fetch, because `gh`
// hides Retry-After.
// api(method, path, body) → parsed JSON. It never puts a path or GitHub's own message in an error: both
// can hold a private repo's name, and this repo's logs are public (issue 232, R10).
'use strict';

const MAX_RETRIES = 3;
const MAX_WAIT_S = 120;
const WRITE_GAP_MS = 1000; // GitHub asks for at least a second between writes

class ApiError extends Error {
  constructor(method, status, limited = false) {
    super(`${method} answered ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.limited = limited; // rate limited, and out of retries
  }
}

function createApi({ token, fetch = globalThis.fetch, sleep = (ms) => new Promise((r) => { setTimeout(r, ms); }), now = Date.now, readOnly = false, agent = 'kit-sync', base = 'https://api.github.com' }) {
  let lastWrite = -Infinity;
  const api = async (method, path, body) => {
    const write = method !== 'GET';
    if (write && readOnly) throw new Error('a dry run tried to write');
    if (write) {
      const wait = lastWrite + WRITE_GAP_MS - now();
      if (wait > 0) await sleep(wait);
    }
    for (let attempt = 0; ; attempt++) {
      let res;
      api.calls += 1;
      try {
        res = await fetch(`${base}/${path}`, {
          method,
          headers: {
            accept: 'application/vnd.github+json', authorization: `Bearer ${token}`,
            'user-agent': agent, 'x-github-api-version': '2022-11-28',
            ...(body ? { 'content-type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch {
        throw new ApiError(method, 0);
      }
      if (write) {
        lastWrite = now();
        api.writes += 1;
      }
      if (res.ok) {
        // A cut-off or malformed answer: the parser's own message quotes it, so it goes no further.
        try {
          const text = await res.text();
          return text ? JSON.parse(text) : null;
        } catch {
          throw new ApiError(method, 0);
        }
      }
      const after = Number(res.headers.get('retry-after') ?? NaN);
      const throttled = (res.status === 403 || res.status === 429) && Number.isFinite(after);
      if (throttled && attempt < MAX_RETRIES && after <= MAX_WAIT_S) {
        await sleep(Math.max(after, 1) * 1000);
        continue;
      }
      throw new ApiError(method, res.status, throttled || res.status === 429 || res.headers.get('x-ratelimit-remaining') === '0');
    }
  };
  api.calls = 0;
  api.writes = 0;
  return api;
}

module.exports = { createApi, ApiError, MAX_RETRIES, MAX_WAIT_S, WRITE_GAP_MS };
