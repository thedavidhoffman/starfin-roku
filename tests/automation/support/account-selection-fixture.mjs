import dgram from 'node:dgram';
import http from 'node:http';
import { once } from 'node:events';

// Two ports host separate servers with shared user IDs. This exercises
// server identity without creating users or changing data on a real Jellyfin.
export async function startAccountSelectionFixture(rokuHost) {
  const route = dgram.createSocket('udp4');
  let address;
  try {
    route.connect(8060, rokuHost);
    await once(route, 'connect');
    address = route.address().address;
  } finally {
    route.close();
  }
  const requests = [];
  const pending = [];
  const states = new Map(['a', 'b'].map(id => [id, { authStatus: 200, holdAuth: false, holdHome: false, approved: false }]));
  const user = (id, liveTv) => ({
    Id: id,
    Name: `User ${id}`,
    Policy: { EnableLiveTvAccess: Boolean(liveTv), EnableLiveTvManagement: Boolean(liveTv) },
    Configuration: { LatestItemsExcludes: [] }
  });
  const send = (res, status, body) => {
    if (res.destroyed) return;
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(status === 204 ? undefined : JSON.stringify(body));
  };
  const servers = new Map();
  const createServer = id => http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const url = new URL(req.url, 'http://fixture');
    const parts = url.pathname.slice(1).split('/');
    const path = `/${parts.join('/')}`.toLowerCase();
    const state = states.get(id);
    const query = new Map([...url.searchParams].map(([key, value]) => [key.toLowerCase(), value]));
    const userId = query.get('userid');
    requests.push({ server: id, path, method: req.method, userId });
    if (!state) return send(res, 404, {});
    let status = 200;
    let body;
    let kind;
    if (/^\/users\/u\d+$/.test(path)) {
      kind = 'auth';
      status = state.authStatus;
      body = user(parts[1], state.liveTv);
    } else if (path === '/users/authenticatebyname') {
      const credentials = JSON.parse(Buffer.concat(chunks).toString() || '{}');
      status = credentials.Pw === 'fixture-password' ? 200 : 401;
      body = { AccessToken: `${id}-token`, User: user(credentials.Username || 'u0', state.liveTv) };
    } else if (path === '/quickconnect/initiate') {
      body = { Secret: 'fixture-secret', Code: '123456' };
    } else if (path === '/quickconnect/connect') {
      body = { Authenticated: state.approved };
    } else if (path === '/users/authenticatewithquickconnect') {
      kind = 'quickConnectAuthentication';
      body = { AccessToken: `${id}-token`, User: user('u0', state.liveTv) };
    } else if (path === '/system/configuration' && req.method === 'GET') {
      body = { AllowClientLogUpload: true };
    } else if (path === '/displaypreferences/usersettings') {
      body = { CustomPrefs: {} };
    } else if (path === '/displaypreferences/00000000-0000-0000-0000-000000000000'
      && url.searchParams.get('client') === 'starfin-home-dismissals') {
      if (req.method === 'POST') status = state.homeDismissalWriteStatus ?? 200;
      body = { CustomPrefs: state.homeDismissals?.[userId] ?? {} };
    } else if (path === '/userviews') {
      kind = 'home';
      body = { Items: [{ Id: `${id}-library`, Name: `Library ${id}`, Type: 'CollectionFolder', CollectionType: 'movies' }] };
      if (state.liveTv) body.Items.push({ Id: 'fixture-live-tv', Name: 'Live TV', Type: 'CollectionFolder', CollectionType: 'livetv' });
      if (state.liveTv?.recordings) body.Items.push({ Id: 'fixture-dvr', Name: 'Family TV', Type: 'CollectionFolder', CollectionType: 'tvshows' });
    } else if (state.liveTv && path === '/livetv/recordings/folders') {
      kind = 'folders';
      body = { Items: state.liveTv.recordings ? [{ Id: 'fixture-dvr', Name: 'Family TV', CollectionType: 'tvshows' }] : [] };
    } else if (state.liveTv?.recordings && path === '/users/u0/items' && query.get('parentid') === 'fixture-dvr') {
      body = { Items: state.liveTv.recordings, TotalRecordCount: state.liveTv.recordings.length };
    } else if (state.liveTv?.recordings && path === '/items/filters') {
      body = { Years: [], Genres: [] };
    } else if (state.liveTv?.recordings && path === '/items/fixture-series') {
      body = { Id: 'fixture-series', Name: 'Fixture Series', Type: 'Series' };
    } else if (state.liveTv?.recordings && path === '/shows/fixture-series/episodes') {
      body = { Items: state.liveTv.recordings };
    } else if (state.liveTv?.recordings?.some(item => path === '/items/' + item.Id)) {
      body = state.liveTv.recordings.find(item => path === '/items/' + item.Id);
    } else if (state.liveTv && path === '/items' && query.get('includeitemtypes') === 'LiveTvChannel') {
      kind = 'guideChannels';
      status = state.liveTv.channelStatus ?? 200;
      body = { Items: [state.liveTv.channel] };
    } else if (state.liveTv && path === '/userfavoriteitems/fixture-channel' && req.method === 'POST') {
      body = { IsFavorite: true };
      state.liveTv.channel.UserData = body;
    } else if (state.liveTv && path === '/livetv/programs') {
      body = { Items: state.liveTv.programs };
    } else if (state.liveTv && path === '/livetv/programs/recommended') {
      body = { Items: state.liveTv.programs.slice(0, 1) };
    } else if (state.liveTv && path.startsWith('/livetv/programs/') && req.method === 'GET') {
      body = state.liveTv.programs.find(item => path === '/livetv/programs/' + item.Id.toLowerCase());
      status = body ? 200 : 404;
    } else if (state.liveTv && path === '/livetv/seriestimers' && req.method === 'POST') {
      const rule = JSON.parse(Buffer.concat(chunks).toString());
      const program = state.liveTv.programs.find(item => item.Id === rule.ProgramId);
      status = program?.IsSeries && !program.SeriesTimerId ? 204 : 409;
      if (status === 204) {
        program.SeriesTimerId = 'fixture-series-rule';
        state.liveTv.seriesRule = rule;
      }
    } else if (state.liveTv && path === '/livetv/seriestimers/fixture-series-rule' && req.method === 'DELETE') {
      status = state.liveTv.seriesRule ? 204 : 404;
      if (status === 204) {
        for (const program of state.liveTv.programs) delete program.SeriesTimerId;
        delete state.liveTv.seriesRule;
      }
    } else if (state.liveTv && path.startsWith('/livetv/timers')) {
      const recording = state.liveTv;
      if (path === '/livetv/timers' && req.method === 'GET') {
        kind = 'timers';
        if (recording.timerReadStatus !== undefined) {
          status = recording.timerReadStatus;
        } else if (recording.failedReads > 0) {
          recording.failedReads--;
          status = 503;
        } else body = { Items: recording.timer ? [recording.timer] : [] };
      } else if (path === '/livetv/timers/defaults' && req.method === 'GET') {
        const programId = query.get('programid');
        const program = recording.programs.find(item => item.Id === programId);
        status = program ? 200 : 404;
        body = program && { ProgramId: programId, StartDate: program.StartDate, PrePaddingSeconds: 0 };
      } else if (path === '/livetv/timers' && req.method === 'POST') {
        const request = JSON.parse(Buffer.concat(chunks).toString());
        const program = recording.programs.find(item => item.Id === request.ProgramId);
        status = program && !recording.timer ? 204 : 409;
        if (status === 204) {
          recording.timer = { Id: 'fixture-timer', ProgramId: program.Id, StartDate: program.StartDate, Status: 'New' };
          recording.failedReads = 1;
        }
      } else if (path === '/livetv/timers/fixture-timer' && req.method === 'GET' && recording.timer) {
        body = recording.timer;
      } else if (path === '/livetv/timers/fixture-timer' && req.method === 'DELETE' && recording.timer) {
        delete recording.timer;
        status = 204;
      } else status = 404;
    } else if (path === '/items/latest') {
      kind = 'home';
      body = [];
    } else if (path.startsWith('/items/') && state.resumeItems?.some(item => `/items/${item.Id.toLowerCase()}` === path)) {
      body = state.resumeItems.find(item => `/items/${item.Id.toLowerCase()}` === path);
    } else if (path === '/useritems/resume' || path === '/shows/nextup') {
      kind = 'home';
      if (path === '/useritems/resume') status = state.resumeStatus ?? 200;
      body = { Items: path === '/useritems/resume' ? state.resumeItems ?? [] : [] };
    } else {
      // Deep-link tests intentionally request an unavailable item, exercising
      // resolution and the final Home fallback without needing video media.
      status = 404;
      body = {};
    }
    if ((kind === 'auth' && state.holdAuth) || (kind === 'home' && state.holdHome)
      || (kind === 'quickConnectAuthentication' && state.holdQuickConnectAuthentication)
      || (kind === 'guideChannels' && state.liveTv?.holdChannelReads)
      || (kind === 'folders' && state.liveTv?.holdFolders)
      || (kind === 'timers' && state.liveTv?.holdTimerReads)) {
      pending.push({ id, kind, res, status, body });
    } else send(res, status, body);
  });
  try {
    for (const id of states.keys()) {
      const server = createServer(id);
      servers.set(id, server);
      server.listen(0, address);
      await once(server, 'listening');
    }
  } catch (error) {
    await Promise.all([...servers.values()].map(server => {
      server.closeAllConnections();
      return new Promise(resolve => server.close(() => resolve()));
    }));
    throw error;
  }
  return {
    requests,
    url: id => `http://${address}:${servers.get(id).address().port}`,
    state: id => states.get(id),
    pendingCount: (id, kind) => pending.filter(entry => entry.id === id && entry.kind === kind && !entry.res.destroyed).length,
    release(id, kind) {
      for (let i = pending.length - 1; i >= 0; i--) {
        const entry = pending[i];
        if (entry.id === id && entry.kind === kind) {
          pending.splice(i, 1);
          send(entry.res, entry.status, entry.body);
        }
      }
    },
    async close() {
      await Promise.all([...servers.values()].map(server => {
        server.closeAllConnections();
        return new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      }));
    }
  };
}
