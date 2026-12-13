import dgram from 'node:dgram';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';

export async function startHttpFixture(rokuHost) {
  const route = dgram.createSocket('udp4');
  let address;
  try {
    route.connect(8060, rokuHost);
    await once(route, 'connect');
    address = route.address().address;
  } finally {
    route.close();
  }

  const itemId = `auth-fixture-${randomUUID()}`;
  const token = `fixture-${randomUUID()}`;
  const tilePath = `/Videos/${itemId}/Trickplay/320/0.jpg`;
  const sheetItems = { empty: `${itemId}-empty`, partial: `${itemId}-partial`, held: `${itemId}-held` };
  const sheetPaths = new Map(Object.entries(sheetItems).map(([kind, id]) => [`/Videos/${id}/Trickplay/320/0.jpg`, kind]));
  const exceptionPath = `/http-exception-${randomUUID()}`;
  const postPath = `/http-post-${randomUUID()}`;
  const requests = [];
  const server = http.createServer((request, response) => {
    if (request.url === postPath && request.method === 'POST') {
      const chunks = [];
      request.on('data', chunk => chunks.push(chunk));
      request.on('end', () => {
        const authorization = request.headers.authorization ?? '';
        const accepted = authorization.startsWith('MediaBrowser ')
          && authorization.split(/,\s*/).some(part => part === `Token="${token}"`);
        const record = { accepted, method: request.method, contentType: request.headers['content-type'], body: Buffer.concat(chunks).toString('utf8') };
        requests.push(record);
        response.writeHead(accepted ? 200 : 401, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify(record));
      });
      return;
    }
    if (request.url === exceptionPath) {
      response.writeHead(503, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: {} }));
      return;
    }
    const sheetKind = sheetPaths.get(request.url);
    if (!sheetKind && request.url?.split('?')[0] !== tilePath) {
      response.writeHead(404).end();
      return;
    }
    const authorization = request.headers.authorization ?? '';
    const accepted = request.method === 'GET'
      && (request.url === tilePath || sheetKind !== undefined)
      && authorization.startsWith('MediaBrowser ')
      && authorization.split(/,\s*/).some(part => part === `Token="${token}"`);
    const record = { accepted, method: request.method, path: request.url, authorization, itemId: sheetItems[sheetKind] ?? itemId };
    requests.push(record);
    if (accepted && sheetKind === 'empty') {
      response.writeHead(200, { 'Content-Length': 0 }).end();
      return;
    }
    if (accepted && sheetKind === 'partial') {
      response.writeHead(206, { 'Content-Range': 'bytes 0-3/8', 'Content-Length': 4 }).end('part');
      return;
    }
    if (accepted && sheetKind === 'held') {
      // Leave the transfer open until the client cancels after observing bytes on disk.
      response.writeHead(200, { 'Content-Length': 262144 });
      response.write(Buffer.alloc(131072, 1));
      return;
    }
    response.writeHead(accepted ? 200 : 401, { 'Content-Type': 'application/json' });
    // The task downloads bytes; echoing the wire request lets the device assert them.
    response.end(JSON.stringify(record));
  });
  server.listen(0, address);
  await once(server, 'listening');
  return {
    config: { server: `http://${address}:${server.address().port}`, token, itemId, tilePath, exceptionPath, postPath, sheetItems },
    requests,
    server,
    async close() {
      server.closeAllConnections();
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  };
}
