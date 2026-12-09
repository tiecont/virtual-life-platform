import assert from 'node:assert/strict';
import test from 'node:test';
import {navigateImagePage as navigate,observeImageBrowser,submitIdempotentGuest} from '../../scripts/image-browser-navigation.mjs';

const navigateImagePage = (page, path, attempts) => navigate(page, path, attempts, 'https://localhost:1234');
const changed = () => Error('page.goto: net::ERR_NETWORK_CHANGED at https://localhost:1234/\nCall log:');
function fixture(outcomes) {
  const calls = [], pages = [];
  const context = {async newPage() {
    const id = pages.length;
    calls.push({operation: 'newPage', id});
    const page = {
      closed: false, failed: false,
      listeners: new Map(),
      on(name, listener) {this.listeners.set(name, listener);},
      off(name, listener) {if (this.listeners.get(name) === listener) this.listeners.delete(name);},
      url: () => 'https://localhost:1234/',
      context: () => context,
      async close() {calls.push({operation: 'close', id}); this.closed = true;},
      async goto(path, options) {
        assert(!this.closed);
        // Reusing the failed page reproduces the delayed chrome-error navigation.
        if (this.failed) throw Error('Navigation interrupted by chrome-error://chromewebdata/');
        calls.push({operation: 'goto', id, path, options});
        const outcome = outcomes.shift();
        if (outcome instanceof Error) {this.failed = true; throw outcome;}
        return typeof outcome === 'function' ? outcome(this) : outcome;
      },
    };
    pages.push(page);
    return page;
  }};
  return {context, calls, pages};
}

test('retires a network-error page before retrying in the same context', async () => {
  const attempts = [], response = {status: () => 200}, f = fixture([changed(), response]);
  const first = await f.context.newPage();
  const result = await navigateImagePage(first, '/identity', attempts);
  assert.equal(result.response, response);
  assert.equal(result.page, f.pages[1]);
  assert.equal(result.page.context(), first.context());
  assert.deepEqual(f.calls, [
    {operation: 'newPage', id: 0},
    {operation: 'goto', id: 0, path: '/identity', options: {timeout: 10000}},
    {operation: 'close', id: 0},
    {operation: 'newPage', id: 1},
    {operation: 'goto', id: 1, path: '/identity', options: {timeout: 10000}},
  ]);
  assert.deepEqual(attempts, [{path: '/identity', attempt: 1, result: 'ERR_NETWORK_CHANGED'}, {path: '/identity', attempt: 2, result: 'LOADED', status: 200, internalErrorDocument: false, failures: []}]);
  assert(f.pages.every(page => page.listeners.size === 0));
});
test('persistent network change fails after three requests and retires every failed page', async () => {
  const attempts = [], error = changed(), f = fixture([error, error, error]);
  await assert.rejects(navigateImagePage(await f.context.newPage(), '/', attempts), value => value === error);
  assert.equal(f.pages.length, 3);
  assert(f.pages.every(page => page.closed));
  assert.equal(f.calls.filter(call => call.operation === 'goto').length, 3);
  assert.equal(attempts.length, 3);
});
test('operator GET network interruption retires its page while retaining the authentication context', async () => {
  const response = {status: () => 200}, f = fixture([changed(), response]), attempts = [];
  const first = await f.context.newPage(), loaded = await navigateImagePage(first, '/admin', attempts);
  assert(first.closed);
  assert.equal(loaded.page.context(), first.context());
  assert.equal(loaded.response, response);
  assert.deepEqual(attempts.map(({path, result}) => ({path, result})), [{path: '/admin', result: 'ERR_NETWORK_CHANGED'}, {path: '/admin', result: 'LOADED'}]);
  assert.equal(f.calls.filter(call => call.operation === 'goto').length, 2);
});
test('certificate, refused connection, timeout, cancellation and unrelated navigation errors fail immediately', async () => {
  for (const message of ['page.goto: net::ERR_CERT_AUTHORITY_INVALID', 'page.goto: net::ERR_CONNECTION_REFUSED', 'page.goto: Timeout 10000ms exceeded', 'page.goto: Target page, context or browser has been closed', 'page.goto: Navigation interrupted by chrome-error://chromewebdata/', 'expected net::ERR_NETWORK_CHANGED but received a failure']) {
    const error = Error(message), attempts = [], f = fixture([error]);
    await assert.rejects(navigateImagePage(await f.context.newPage(), '/', attempts), value => value === error);
    assert.equal(f.calls.filter(call => call.operation === 'goto').length, 1);
    assert.deepEqual(attempts, []);
  }
});
function interruptedDocument(timeout, overrides = {}, mutation = false) {
  return page => {
    page.mainFrame = () => page;
    if (mutation) page.listeners.get('request')({method: () => 'POST'});
    page.listeners.get('requestfailed')({
      isNavigationRequest: () => true, frame: () => page, method: () => 'GET',
      redirectedFrom: () => null, url: () => 'https://localhost:1234/admin',
      failure: () => ({errorText: 'net::ERR_NETWORK_CHANGED'}), ...overrides,
    });
    throw timeout;
  };
}
test('load timeout with a confirmed original document network change retries the same GET', async () => {
  const timeout = Object.assign(Error('page.goto: Timeout 10000ms exceeded.'), {name: 'TimeoutError'});
  const response = {status: () => 200};
  const f = fixture([interruptedDocument(timeout), response]), attempts = [];
  const loaded = await navigateImagePage(await f.context.newPage(), '/admin', attempts);
  assert.equal(loaded.response, response);
  assert.equal(loaded.page, f.pages[1]);
  assert(f.pages[0].closed);
  assert.deepEqual(attempts.map(attempt => attempt.result), ['ERR_NETWORK_CHANGED_LOAD_TIMEOUT', 'LOADED']);
});
test('timeouts remain fatal without a network change on the original main-frame GET', async () => {
  const timeout = Object.assign(Error('page.goto: Timeout 10000ms exceeded.'), {name: 'TimeoutError'});
  for (const overrides of [
    {isNavigationRequest: () => false},
    {frame: () => ({})},
    {method: () => 'POST'},
    {redirectedFrom: () => ({})},
    {url: () => 'https://localhost:1234/identity'},
    {url: () => 'https://other.invalid/admin'},
    {failure: () => ({errorText: 'net::ERR_CERT_AUTHORITY_INVALID'})},
  ]) {
    const f = fixture([interruptedDocument(timeout, overrides)]);
    await assert.rejects(navigateImagePage(await f.context.newPage(), '/admin', []), value => value === timeout);
    assert.equal(f.pages.length, 1);
  }
  const f = fixture([interruptedDocument(timeout, {}, true)]);
  await assert.rejects(navigateImagePage(await f.context.newPage(), '/admin', []), /mutation/);
  assert.equal(f.pages.length, 1);
});
test('page retirement or context cancellation cannot be hidden by another request', async () => {
  for (const operation of ['close', 'newPage']) {
    const error = Error('Target closed'), f = fixture([changed()]), page = await f.context.newPage();
    if (operation === 'close') page.close = async () => {throw error;};
    else f.context.newPage = async () => {throw error;};
    await assert.rejects(navigateImagePage(page, '/', []), value => value === error);
    assert.equal(f.calls.filter(call => call.operation === 'goto').length, 1);
  }
});
test('unreviewed paths cannot issue a request and HTTP failures reach the normal assertions', async () => {
  const response = {status: () => 503}, f = fixture([response]), page = await f.context.newPage();
  await assert.rejects(navigateImagePage(page, '/v1/session/guest', []));
  assert.equal(f.calls.filter(call => call.operation === 'goto').length, 0);
  assert.deepEqual(await navigateImagePage(page, '/', []), {page, response});
});
test('a resolved internal error document fails closed without retrying application assertions', async () => {
  const f = fixture([null]), page = await f.context.newPage(), attempts = [];
  page.url = () => 'chrome-error://chromewebdata/';
  await assert.rejects(navigateImagePage(page, '/', attempts), /did not return an application document/);
  assert.deepEqual(attempts, [{path: '/', attempt: 1, result: 'NO_APPLICATION_DOCUMENT', status: null, internalErrorDocument: true, failures: []}]);
  assert.equal(f.calls.filter(call => call.operation === 'goto').length, 1);
});
test('navigation diagnostics bound main-frame error codes and exclude request URLs or bodies', async () => {
  const f = fixture([]), page = await f.context.newPage(), attempts = [], frame = {};
  page.mainFrame = () => frame;
  page.goto = async () => {
    const failed = page.listeners.get('requestfailed');
    const request = (navigation, own, code) => ({isNavigationRequest: () => navigation, frame: () => own ? frame : {}, failure: () => ({errorText: code})});
    failed(request(false, true, 'net::ERR_FAILED'));
    failed(request(true, false, 'net::ERR_ABORTED'));
    failed(request(true, true, 'private credential or URL'));
    for (let i = 0; i < 8; i++) failed(request(true, true, 'net::ERR_NETWORK_CHANGED'));
    return {status: () => 200};
  };
  await navigateImagePage(page, '/', attempts);
  assert.deepEqual(attempts[0].failures, ['OTHER_NAVIGATION_FAILURE', ...Array(3).fill('net::ERR_NETWORK_CHANGED')]);
  assert(!JSON.stringify(attempts).includes('credential'));
  assert.equal(page.listeners.size, 0);
});

test('image browser diagnostics bound events and redact URLs, queries, request values and arbitrary errors', () => {
  const listeners = new Map(), records = [];
  const page = {on: (name, listener) => listeners.set(name, listener)};
  observeImageBrowser({on: (name, listener) => {assert.equal(name, 'page'); listener(page);}}, 'https://localhost:1234', records);
  const request = path => ({url: () => 'https://localhost:1234' + path, resourceType: () => 'fetch', failure: () => ({errorText: 'private body'})});
  listeners.get('requestfailed')(request('/api/admin/session?token=private'));
  listeners.get('requestfailed')(request('/private-subject'));
  listeners.get('response')({request: () => request('/_next/static/private.js'), status: () => 404});
  listeners.get('pageerror')({name: 'private error', message: 'private password'});
  listeners.get('console')({type: () => 'error', text: () => 'private credential'});
  assert.deepEqual(records, [
    {event: 'REQUEST_FAILED', route: '/api/admin/session', code: 'OTHER_FAILURE'},
    {event: 'REQUEST_FAILED', route: 'OTHER_ROUTE', code: 'OTHER_FAILURE'},
    {event: 'RESPONSE', route: 'FRAMEWORK_ASSET', status: 404},
    {event: 'PAGE_ERROR', name: 'OTHER_ERROR'}, {event: 'CONSOLE_ERROR'},
  ]);
  for (let i = 0; i < 80; i++) listeners.get('console')({type: () => 'error'});
  listeners.get('requestfailed')(request('/v1/me/privacy?token=private'));
  assert.equal(records.length, 48);
  assert.deepEqual(records.at(-1), {event: 'REQUEST_FAILED', route: '/v1/me/privacy', code: 'OTHER_FAILURE'});
  assert.deepEqual(records[0], {event: 'CONSOLE_ERROR'});
  assert(!/private|token|password|credential/.test(JSON.stringify(records)));
});

function interruptedAsset(overrides = {}) {
  return page => {
    page.mainFrame = () => page;
    page.listeners.get('requestfailed')({
      isNavigationRequest: () => false, frame: () => page, method: () => 'GET',
      resourceType: () => 'script', url: () => 'https://localhost:1234/_next/static/chunks/app.js?private=value',
      failure: () => ({errorText: 'net::ERR_NETWORK_CHANGED'}), ...overrides,
    });
    return {status: () => 200};
  };
}
test('a successful document with interrupted same-origin framework scripts retires before any login', async () => {
  const f = fixture([interruptedAsset(), {status: () => 200}]), attempts = [];
  const result = await navigateImagePage(await f.context.newPage(), '/admin', attempts);
  assert.equal(result.page, f.pages[1]);
  assert(f.pages[0].closed);
  assert.deepEqual(attempts.map(a => a.result), ['ASSET_ERR_NETWORK_CHANGED', 'LOADED']);
  assert(!JSON.stringify(attempts).includes('private'));
  assert(f.pages.every(p => p.listeners.size === 0));
});
test('persistent interrupted stylesheets stop at the existing three-attempt bound', async () => {
  const fail = interruptedAsset({resourceType: () => 'stylesheet'});
  const f = fixture([fail, fail, fail]), attempts = [];
  await assert.rejects(navigateImagePage(await f.context.newPage(), '/admin', attempts), /framework asset.*network change/);
  assert.equal(attempts.length, 3);assert.equal(f.pages.length, 3);assert(f.pages.every(p => p.closed));
});
test('application requests, external assets, other failures and mutations never trigger an asset retry', async () => {
  for (const overrides of [
    {method: () => 'POST'}, {resourceType: () => 'fetch'}, {resourceType: () => 'image'},
    {url: () => 'https://other.invalid/_next/static/app.js'}, {url: () => 'https://localhost:1234/api/admin/login'},
    {failure: () => ({errorText: 'net::ERR_CONNECTION_REFUSED'})},
    {failure: () => ({errorText: 'net::ERR_CERT_AUTHORITY_INVALID'})}, {frame: () => ({})},
  ]) {
    const f = fixture([interruptedAsset(overrides)]), attempts = [];
    await navigateImagePage(await f.context.newPage(), '/admin', attempts);
    assert.equal(f.pages.length, 1);assert.equal(attempts[0].result, 'LOADED');
  }
  const f = fixture([page => {
    page.listeners.get('request')({method: () => 'POST'});
    return interruptedAsset()(page);
  }]);
  await assert.rejects(navigateImagePage(await f.context.newPage(), '/admin', []), /mutation/);
  assert.equal(f.pages.length, 1);
});

function guestSubmissionPage(outcomes) {
  const listeners = new Map();
  return {
    listeners,
    on(name, fn) {
      const list = listeners.get(name) ?? [];
      list.push(fn);
      listeners.set(name, list);
    },
    off(name, fn) {
      const list = (listeners.get(name) ?? []).filter(item => item !== fn);
      if (list.length) listeners.set(name, list); else listeners.delete(name);
    },
    trigger() {
      const next = outcomes.shift();
      assert(next, 'Missing mock outcome for guest trigger');
      const req = {method: () => next.method ?? 'POST', url: () => next.url ?? 'https://localhost:1234/v1/session/guest', failure: () => ({errorText: next.errorText ?? ''})};
      if (next.kind === 'response') {
        for (const fn of listeners.get('response') ?? []) fn({request: () => req, status: () => next.status});
      } else if (next.kind === 'failed') {
        for (const fn of listeners.get('requestfailed') ?? []) fn(req);
      }
    },
  };
}
test('submitIdempotentGuest retries transient ERR_NETWORK_CHANGED and accepts 201 or 200 replay', async () => {
  for (const replayStatus of [201, 200]) {
    const page = guestSubmissionPage([
      {kind: 'failed', errorText: 'net::ERR_NETWORK_CHANGED'},
      {kind: 'response', status: replayStatus},
    ]);
    const attempts = [];
    const res = await submitIdempotentGuest(page, () => page.trigger(), attempts, 'https://localhost:1234', {retryDelayMs: 0});
    assert.equal(res.status(), replayStatus);
    assert.deepEqual(attempts, [
      {path: '/v1/session/guest', attempt: 1, result: 'ERR_NETWORK_CHANGED'},
      {path: '/v1/session/guest', attempt: 2, result: 'RESPONDED', status: replayStatus},
    ]);
    assert.equal(page.listeners.size, 0);
  }
});
test('submitIdempotentGuest rejects non-201 on first attempt, non-network-change errors, and bounds retries at 3', async () => {
  const firstReplay = guestSubmissionPage([{kind: 'response', status: 200}]);
  await assert.rejects(submitIdempotentGuest(firstReplay, () => firstReplay.trigger(), [], 'https://localhost:1234', {retryDelayMs: 0}));
  assert.equal(firstReplay.listeners.size, 0);

  const refused = guestSubmissionPage([{kind: 'failed', errorText: 'net::ERR_CONNECTION_REFUSED'}]);
  const refusedAttempts = [];
  await assert.rejects(submitIdempotentGuest(refused, () => refused.trigger(), refusedAttempts, 'https://localhost:1234', {retryDelayMs: 0}), /ERR_CONNECTION_REFUSED/);
  assert.equal(refusedAttempts.length, 1);
  assert.equal(refused.listeners.size, 0);

  const repeated = guestSubmissionPage([
    {kind: 'failed', errorText: 'net::ERR_NETWORK_CHANGED'},
    {kind: 'failed', errorText: 'net::ERR_NETWORK_CHANGED'},
    {kind: 'failed', errorText: 'net::ERR_NETWORK_CHANGED'},
  ]);
  const repeatedAttempts = [];
  await assert.rejects(submitIdempotentGuest(repeated, () => repeated.trigger(), repeatedAttempts, 'https://localhost:1234', {retryDelayMs: 0}), /3 attempts/);
  assert.equal(repeatedAttempts.length, 3);
  assert.equal(repeated.listeners.size, 0);
});
