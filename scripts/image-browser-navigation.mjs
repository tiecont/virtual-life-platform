import assert from 'node:assert/strict';

// Diagnostics retain route categories and error codes, never URLs, bodies,
// headers, credentials or arbitrary browser error messages.
export function observeImageBrowser(context, origin, observations) {
  const route = request => {
    const url = new URL(request.url());
    if (url.origin !== origin) return 'OTHER_ORIGIN';
    if (['/', '/identity', '/admin', '/v1/me', '/v1/me/privacy', '/v1/session/guest', '/api/admin/session', '/api/admin/login'].includes(url.pathname)) return url.pathname;
    return url.pathname.startsWith('/_next/static/') ? 'FRAMEWORK_ASSET' : 'OTHER_ROUTE';
  };
  // Preserve the events nearest a failure even after a busy hydrated page has
  // exhausted the bounded buffer. The initial document attempts are separate.
  const record = value => {observations.push(value); if (observations.length > 48) observations.shift();};
  context.on('page', page => {
    page.on('requestfailed', request => {
      const code = request.failure()?.errorText;
      record({event: 'REQUEST_FAILED', route: route(request), code: /^net::ERR_[A-Z_]+$/.test(code ?? '') ? code : 'OTHER_FAILURE'});
    });
    page.on('response', response => {
      const request = response.request(), category = route(request);
      if (response.status() >= 400 || ['document', 'fetch', 'xhr'].includes(request.resourceType())) record({event: 'RESPONSE', route: category, status: response.status()});
    });
    page.on('pageerror', error => record({event: 'PAGE_ERROR', name: ['Error', 'TypeError', 'ReferenceError', 'SyntaxError'].includes(error.name) ? error.name : 'OTHER_ERROR'}));
    page.on('console', message => {if (message.type() === 'error') record({event: 'CONSOLE_ERROR'});});
  });
}

// Docker interface changes can interrupt Chromium's read-only document request.
// Only these GET navigations and their framework script/style loads may retry.
// Application assertions and mutation requests never run inside this retry loop.
export async function navigateImagePage(page, path, attempts, origin) {
  assert(['/', '/identity', '/admin'].includes(path), 'Only reviewed image smoke GET pages may retry');
  const documentUrl = new URL(path, origin).href;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const observedPage = page;
    const failures = [];
    let interruptedAssets = 0, mutationStarted = false, documentFailure;
    const assetInterrupted = Error('Image framework asset interrupted by network change');
    const requested = request => {if (!['GET', 'HEAD'].includes(request.method())) mutationStarted = true;};
    const failed = request => {
      const code = request.failure()?.errorText;
      if (request.isNavigationRequest() && request.frame() === observedPage.mainFrame()) {
        if (failures.length < 4) failures.push(/^net::ERR_[A-Z_]+$/.test(code ?? '') ? code : 'OTHER_NAVIGATION_FAILURE');
        // A failed original document can leave Playwright waiting for its load
        // event even after Chromium has reported the specific network error.
        if (request.method?.() === 'GET' && request.redirectedFrom?.() === null &&
            request.url() === documentUrl) documentFailure = code;
      }
      if (code === 'net::ERR_NETWORK_CHANGED' &&
          request.method?.() === 'GET' && ['script', 'stylesheet'].includes(request.resourceType?.()) &&
          request.frame() === observedPage.mainFrame()) {
        const asset = new URL(request.url());
        if (asset.origin === new URL(observedPage.url()).origin && asset.pathname.startsWith('/_next/static/')) interruptedAssets++;
      }
    };
    page.on('request', requested);
    page.on('requestfailed', failed);
    try {
      const response = await page.goto(path, {timeout: 10000});
      const internalErrorDocument = page.url().startsWith('chrome-error:');
      const observation = {path, attempt, result: internalErrorDocument || response === null ? 'NO_APPLICATION_DOCUMENT' : 'LOADED',
        status: response?.status() ?? null, internalErrorDocument, failures};
      if (response?.status() === 200 && !internalErrorDocument && interruptedAssets > 0) {
        assert(!mutationStarted, 'Image navigation cannot retry after a mutation request');
        throw assetInterrupted;
      }
      attempts.push(observation);
      assert(!observation.internalErrorDocument && response !== null, 'Image navigation did not return an application document');
      return {page, response};
    } catch (error) {
      const networkError = /^page\.goto: net::ERR_NETWORK_CHANGED(?: at |\n|$)/.test(error.message ?? '');
      const interruptedLoad = error.name === 'TimeoutError' && documentFailure === 'net::ERR_NETWORK_CHANGED';
      if (error !== assetInterrupted && !networkError && !interruptedLoad) throw error;
      assert(!mutationStarted, 'Image navigation cannot retry after a mutation request');
      const result = error === assetInterrupted ? 'ASSET_ERR_NETWORK_CHANGED'
        : interruptedLoad ? 'ERR_NETWORK_CHANGED_LOAD_TIMEOUT' : 'ERR_NETWORK_CHANGED';
      attempts.push({path, attempt, result});
      // Chromium may still commit its internal error document after goto rejects.
      // Retire that page before retrying; the context retains cookies and TLS policy.
      const context = page.context();
      await page.close();
      if (attempt === 3) throw error;
      page = await context.newPage();
    } finally {observedPage.off('requestfailed', failed); observedPage.off('request', requested);}
  }
}

// Transient Docker interface updates can abort a browser mutation with net::ERR_NETWORK_CHANGED
// while leaving the UI's pending idempotency key intact for an explicit user retry.
export async function submitIdempotentGuest(page, trigger, attempts, origin, {timeoutMs = 10000, retryDelayMs = 300} = {}) {
  const targetUrl = new URL('/v1/session/guest', origin).href;
  for (let attempt = 1; attempt <= 3; attempt++) {
    let onResponse, onRequestFailed, timer;
    const outcome = await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn(value);
      };
      onResponse = response => {
        const req = response.request?.();
        if (req?.method?.() === 'POST' && req?.url?.() === targetUrl) finish(resolve, {kind: 'response', response});
      };
      onRequestFailed = request => {
        if (request?.method?.() === 'POST' && request?.url?.() === targetUrl) finish(resolve, {kind: 'failed', code: request.failure?.()?.errorText ?? ''});
      };
      timer = setTimeout(() => finish(reject, Error('Timed out waiting for guest session response')), timeoutMs);
      page.on('response', onResponse);
      page.on('requestfailed', onRequestFailed);
      Promise.resolve().then(trigger).catch(err => finish(reject, err));
    }).finally(() => {
      if (onResponse) page.off('response', onResponse);
      if (onRequestFailed) page.off('requestfailed', onRequestFailed);
    });
    if (outcome.kind === 'response') {
      const status = outcome.response.status();
      attempts.push({path: '/v1/session/guest', attempt, result: 'RESPONDED', status});
      if (attempt === 1) assert.equal(status, 201);
      else assert(status === 201 || status === 200, 'Expected 201 or idempotent 200 replay, got ' + status);
      return outcome.response;
    }
    if (outcome.code === 'net::ERR_NETWORK_CHANGED') {
      attempts.push({path: '/v1/session/guest', attempt, result: 'ERR_NETWORK_CHANGED'});
      if (attempt === 3) throw Error('Guest submit interrupted by net::ERR_NETWORK_CHANGED after 3 attempts');
      if (retryDelayMs > 0) await new Promise(ok => setTimeout(ok, retryDelayMs));
      continue;
    }
    const code = /^net::ERR_[A-Z_]+$/.test(outcome.code) ? outcome.code : 'OTHER_FAILURE';
    attempts.push({path: '/v1/session/guest', attempt, result: code});
    throw Error('Guest submit failed: ' + code);
  }
}
