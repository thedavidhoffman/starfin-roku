import dgram from 'node:dgram';
import http from 'node:http';
import { once } from 'node:events';

export async function startHomeRefreshFixture(rokuHost, movie, initialLatestItems = [movie]) {
  const route = dgram.createSocket('udp4');
  let address;
  try {
    route.connect(8060, rokuHost);
    await once(route, 'connect');
    address = route.address().address;
  } finally {
    route.close();
  }

  const account = { userId: 'delete-fixture-user', token: 'fixture-only-token' };
  let hold = false;
  let homePreferences = {};
  const requests = [];
  const sectionItems = {};
  let latestItems = initialLatestItems;
  let latestRequestCount = 0;
  const pending = new Map();
  const send = (response, status, body) => {
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(body));
  };
  const server = http.createServer((request, response) => {
    request.resume();
    const url = new URL(request.url, 'http://fixture');
    const path = url.pathname.toLowerCase();
    const query = Object.fromEntries([...url.searchParams].map(([key, entry]) => [key.toLowerCase(), entry]));
    const section = path === '/shows/nextup' ? 'nextUp'
      : path === '/useritems/resume' ? (query.mediatypes === 'Audio' ? 'continueListening' : 'continueWatching')
      : path === '/items' && query.filters === 'IsPlayed' ? 'recentPlayedEpisodes'
      : path === '/livetv/programs/recommended' ? 'liveTvOnNow' : undefined;
    requests.push({ method: request.method, path, query: Object.fromEntries(url.searchParams), section });
    if (request.method === 'GET' && path === '/users/' + account.userId) {
      if (!request.headers.authorization?.includes('Token="' + account.token + '"')) return send(response, 401, {});
      return send(response, 200, { Id: account.userId, Name: 'Delete fixture', Configuration: { LatestItemsExcludes: [] } });
    }
    if (request.method === 'GET' && path === '/items' && query.fields === 'CanDelete' && query.ids) {
      const item = latestItems.find(entry => entry.Id === query.ids);
      return send(response, 200, { Items: item ? [{ Id: item.Id, CanDelete: true }] : [] });
    }
    if (request.method === 'DELETE' && ['/items/delete-fixture-movie', '/items/surviving-fixture-movie'].includes(path)) {
      if (pending.has(path)) return send(response, 409, {});
      pending.set(path, response);
      return;
    }
    if (hold && ['continueWatching', 'nextUp'].includes(section)) {
      pending.set(section, response);
      response.on('close', () => {
        if (pending.get(section) === response) pending.delete(section);
      });
      return;
    }
    if (path === '/displaypreferences/usersettings') {
      send(response, 200, { CustomPrefs: homePreferences });
    } else if (path === '/userviews') {
      send(response, 200, { Items: [{ Id: 'fixture-movies', Name: 'Movies', Type: 'CollectionFolder', CollectionType: 'movies' }] });
    } else if (path === '/items/latest') {
      latestRequestCount++;
      send(response, 200, latestItems);
    } else if (section) {
      send(response, 200, { Items: sectionItems[section] || [] });
    } else {
      send(response, 404, {});
    }
  });
  server.listen(0, address);
  await once(server, 'listening');
  return {
    url: `http://${address}:${server.address().port}`,
    account,
    requests,
    setSectionItems(section, items) { sectionItems[section] = items; },
    setHomePreferences(preferences) { homePreferences = preferences; },
    setLatestItems(items) { latestItems = items; },
    get latestRequestCount() { return latestRequestCount; },
    holdRefresh() { hold = true; },
    hasPending(section) { return pending.has(section); },
    release(section, status) {
      const response = pending.get(section);
      if (!response) throw new Error(`Home fixture has no pending ${section} request`);
      pending.delete(section);
      send(response, status, status === 200 ? { Items: [] } : { error: 'Controlled Home refresh failure' });
    },
    finishDelete(status, itemId = 'delete-fixture-movie') {
      const path = '/items/' + itemId;
      const response = pending.get(path);
      if (!response) throw new Error('No pending fixture deletion');
      pending.delete(path);
      if (status === 204) latestItems = latestItems.filter(item => item.Id !== itemId);
      send(response, status, {});
    },
    async close() {
      server.closeAllConnections();
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  };
}
