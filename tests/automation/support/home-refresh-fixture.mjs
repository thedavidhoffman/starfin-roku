import dgram from 'node:dgram';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { once } from 'node:events';

export async function startHomeRefreshFixture(rokuHost, movie, initialLatestItems = [movie], { artwork, posterCount = 0, tv } = {}) {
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
  const remoteImages = artwork && '/items/' + movie.Id.toLowerCase() + '/remoteimages';
  const previewImage = artwork && readFileSync(new URL('../../../images/media-actions/manage-artwork.png', import.meta.url));
  let delayMoveInventory = false;
  let holdMove = false;
  let moveInventoryReads = 0;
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
      return send(response, 200, { Id: account.userId, Name: 'Delete fixture', Policy: { IsAdministrator: Boolean(artwork) }, Configuration: { LatestItemsExcludes: [] } });
    }
    const backdropPath = '/items/' + movie.Id.toLowerCase() + '/images/backdrop/';
    if (artwork && path.startsWith(backdropPath) && ['POST', 'DELETE'].includes(request.method)) {
      if (!request.headers.authorization?.includes('Token="' + account.token + '"')) return send(response, 401, {});
      const [index, operation] = path.slice(backdropPath.length).split('/');
      const source = artwork.findIndex(asset => asset.ImageType === 'Backdrop' && asset.ImageIndex === Number(index));
      if (source < 0) return send(response, 404, {});
      if (operation === 'index' && request.method === 'POST') {
        const target = artwork.findIndex(asset => asset.ImageType === 'Backdrop' && asset.ImageIndex === Number(query.newindex));
        if (target < 0) return send(response, 404, {});
        [artwork[source], artwork[target]] = [artwork[target], artwork[source]];
        if (delayMoveInventory) moveInventoryReads = 2;
      } else if (request.method === 'DELETE' && !operation) {
        artwork.splice(source, 1);
      } else return send(response, 400, {});
      artwork.filter(asset => asset.ImageType === 'Backdrop').forEach((asset, i) => { asset.ImageIndex = i; });
      movie.BackdropImageTags = artwork.filter(asset => asset.ImageType === 'Backdrop').map(asset => asset.ImageTag);
      if (holdMove && operation === 'index') {
        holdMove = false;
        pending.set('backdropMove', response);
        return;
      }
      response.writeHead(204);
      return response.end();
    }
    const imageType = { thumb: 'Thumb', logo: 'Logo' }[path.split('/').at(-1)] ?? 'Primary';
    if (artwork && request.method === 'DELETE' && path === '/items/' + movie.Id.toLowerCase() + '/images/' + imageType.toLowerCase()) {
      if (!request.headers.authorization?.includes('Token="' + account.token + '"')) return send(response, 401, {});
      const primary = artwork.findIndex(asset => asset.ImageType === imageType);
      if (primary < 0) return send(response, 404, {});
      artwork.splice(primary, 1);
      delete movie.ImageTags[imageType];
      response.writeHead(204);
      return response.end();
    }
    if (artwork && (path === remoteImages || path === remoteImages + '/download')) {
      if (!['Primary', 'Thumb', 'Backdrop', 'Logo'].includes(query.type)) return send(response, 400, {});
      const base = 'http://' + request.headers.host;
      const candidates = Array.from({ length: posterCount }, (_, i) => ({
        Url: base + '/poster-fixture/' + i + '?source=original&lang=en',
        ThumbnailUrl: base + '/poster-fixture/' + i + '?source=preview',
        Width: ({ Thumb: 1920, Backdrop: 1920, Logo: 1200 }[query.type] ?? (movie.Type === 'Episode' ? 1920 : 1000)) + i,
        Height: ({ Thumb: 1080, Backdrop: 1080, Logo: 300 }[query.type] ?? (movie.Type === 'Episode' ? 1080 : 1500)) + i
      }));
      if (request.method === 'GET' && path === remoteImages) {
        const start = Number(query.startindex);
        return send(response, 200, { Images: candidates.slice(start, start + Number(query.limit)), TotalRecordCount: candidates.length });
      }
      if (request.method === 'POST' && path === remoteImages + '/download') {
        const selected = candidates.find(candidate => candidate.Url === query.imageurl);
        if (!selected) return send(response, 400, {});
        if (query.type === 'Backdrop') {
          const index = artwork.filter(asset => asset.ImageType === 'Backdrop').length;
          artwork.push({ ImageType: 'Backdrop', ImageIndex: index, ImageTag: 'added-backdrop', Width: selected.Width, Height: selected.Height });
          response.writeHead(204);
          return response.end();
        }
        const tag = { Thumb: 'updated-thumbnail', Logo: 'updated-logo', Primary: 'updated-poster' }[query.type];
        let asset = artwork.find(entry => entry.ImageType === query.type);
        if (!asset) {
          asset = { ImageType: query.type };
          artwork.push(asset);
        }
        Object.assign(asset, { Width: selected.Width, Height: selected.Height, ImageTag: tag });
        movie.ImageTags[query.type] = tag;
        response.writeHead(204);
        return response.end();
      }
    }
    if (artwork && request.method === 'GET' && (path.startsWith('/poster-fixture/') || path.startsWith('/items/' + movie.Id.toLowerCase() + '/images/'))) {
      response.writeHead(200, { 'Content-Type': 'image/png' });
      return response.end(previewImage);
    }
    if (artwork && request.method === 'GET' && path === '/items/' + movie.Id.toLowerCase() + '/images') {
      if (moveInventoryReads === 2) {
        moveInventoryReads--;
        return send(response, 503, {});
      }
      if (moveInventoryReads === 1) {
        moveInventoryReads--;
        pending.set('backdropInventory', response);
        return;
      }
      return send(response, 200, artwork);
    }
    if (tv && request.method === 'GET') {
      const items = [tv.series, ...tv.seasons, tv.episode];
      const item = items.find(entry => path === '/items/' + entry.Id);
      if (item) return send(response, 200, item);
      if (path === '/shows/' + tv.series.Id + '/seasons') return send(response, 200, { Items: tv.seasons });
      if (path === '/shows/' + tv.series.Id + '/episodes') {
        const episodes = !query.seasonid || query.seasonid === tv.episode.SeasonId ? [tv.episode] : [];
        return send(response, 200, { Items: episodes, TotalRecordCount: episodes.length });
      }
      if (path === '/items' && query.parentid === tv.series.Id) return send(response, 200, { Items: [] });
      if (path.startsWith('/items/' + tv.series.Id + '/images/')) {
        response.writeHead(200, { 'Content-Type': 'image/png' });
        return response.end(previewImage);
      }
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
      const library = tv ? { Id: 'fixture-tv', Name: 'TV Shows', CollectionType: 'tvshows' }
        : { Id: 'fixture-movies', Name: 'Movies', CollectionType: 'movies' };
      send(response, 200, { Items: [{ ...library, Type: 'CollectionFolder' }] });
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
    delayInventoryAfterMove() { delayMoveInventory = true; },
    holdNextBackdropMove() { holdMove = true; },
    finishBackdropMove() {
      const response = pending.get('backdropMove');
      if (!response) throw new Error('No pending backdrop move');
      pending.delete('backdropMove');
      response.writeHead(204);
      response.end();
    },
    releaseBackdropInventory() {
      const response = pending.get('backdropInventory');
      if (!response) throw new Error('No pending backdrop inventory retry');
      pending.delete('backdropInventory');
      send(response, 200, artwork);
    },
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
