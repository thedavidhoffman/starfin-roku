import assert from 'node:assert/strict';
import test from 'node:test';
import { startHttpFixture } from '../../../scripts/rooibos-http-fixture.mjs';

test('captures an authenticated tile request', async () => {
  const fixture = await startHttpFixture('127.0.0.1');
  try {
    const authorization = `MediaBrowser Client="Fixture", Token="${fixture.config.token}"`;
    const response = await fetch(fixture.config.server + fixture.config.tilePath, {
      headers: { Authorization: authorization }
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      accepted: true, method: 'GET', path: fixture.config.tilePath,
      authorization, itemId: fixture.config.itemId
    });
    assert.equal(fixture.requests.length, 1);
  } finally {
    await fixture.close();
  }
});

for (const [kind, status, body] of [['empty', 200, ''], ['partial', 206, 'part']]) {
  test(`serves a ${kind} trickplay sheet`, async () => {
    const fixture = await startHttpFixture('127.0.0.1');
    try {
      const itemId = fixture.config.sheetItems[kind];
      const response = await fetch(`${fixture.config.server}/Videos/${itemId}/Trickplay/320/0.jpg`, {
        headers: { Authorization: `MediaBrowser Client="Fixture", Token="${fixture.config.token}"` }
      });
      assert.equal(response.status, status);
      assert.equal(await response.text(), body);
    } finally {
      await fixture.close();
    }
  });
}

test('keeps the trickplay transfer open after sending its first bytes', async () => {
  const fixture = await startHttpFixture('127.0.0.1');
  const controller = new AbortController();
  try {
    const response = await fetch(`${fixture.config.server}/Videos/${fixture.config.sheetItems.held}/Trickplay/320/0.jpg`, {
      headers: { Authorization: `MediaBrowser Client="Fixture", Token="${fixture.config.token}"` },
      signal: controller.signal
    });
    assert.equal(response.status, 200);
    const reader = response.body.getReader();
    const chunk = await reader.read();
    assert.ok(chunk.value.length > 0 && chunk.value.length < Number(response.headers.get('content-length')));
    controller.abort();
    await assert.rejects(reader.closed, { name: 'AbortError' });
  } finally {
    controller.abort();
    await fixture.close();
  }
});

test('rejects a download without the replacement header', async () => {
  const fixture = await startHttpFixture('127.0.0.1');
  try {
    const response = await fetch(fixture.config.server + fixture.config.tilePath);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).accepted, false);
  } finally {
    await fixture.close();
  }
});

test('rejects query authentication even with a valid header', async () => {
  const fixture = await startHttpFixture('127.0.0.1');
  try {
    const response = await fetch(fixture.config.server + fixture.config.tilePath + '?ApiKey=old', {
      headers: { Authorization: `MediaBrowser Client="Fixture", Token="${fixture.config.token}"` }
    });
    assert.equal(response.status, 401);
    assert.equal((await response.json()).accepted, false);
  } finally {
    await fixture.close();
  }
});


test('echoes an authenticated synthetic text post', async () => {
  const fixture = await startHttpFixture('127.0.0.1');
  try {
    const body = 'synthetic log ?\nsecond line';
    const response = await fetch(fixture.config.server + fixture.config.postPath, {
      method: 'POST',
      headers: { Authorization: `MediaBrowser Client="Fixture", Token="${fixture.config.token}"`, 'Content-Type': 'text/plain; charset=utf-8' },
      body
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { accepted: true, method: 'POST', contentType: 'text/plain; charset=utf-8', body });
  } finally {
    await fixture.close();
  }
});
