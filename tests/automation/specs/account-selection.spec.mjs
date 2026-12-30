import assert from 'node:assert/strict';
import { sessionField, ensureAuthenticated } from '../support/authentication.mjs';
import { startAccountSelectionFixture } from '../support/account-selection-fixture.mjs';
import { captureEvidence } from '../support/evidence.mjs';
import { exitStarfin, relaunchStarfin, waitFor, waitForMainScene, waitForStartup } from '../support/lifecycle.mjs';
import { categories, openSettings, selectRadioOption, closeAndSaveSettings } from '../support/settings.mjs';
import { focusHomeItem, page } from '../support/remote-keys.mjs';

const picker = '#startupAccountHost.0';
const homePaths = new Set(['/userviews', '/items/latest', '/useritems/resume', '/shows/nextup']);
const keyFor = (server, userId) => `${server.trim().toLowerCase().replace(/^https?:\/\//, '').split(/[/?#]/)[0]}/${userId}`;

describe('Starfin startup account selection and switching', function () {
  this.timeout(120000);
  let environment;
  let fixture;
  let snapshot;
  const value = async keyPath => (await environment.odc.getValue({ base: 'scene', keyPath })).value;
  const set = (keyPath, value) => environment.odc.setValue({ base: 'scene', keyPath, value });
  const press = key => environment.ecp.sendKeypress(key);
  const focused = keyPath => environment.odc.isInFocusChain({ base: 'scene', keyPath });
  const visible = path => waitFor(async () => await value(`${path}.visible`) === true, `${path} visible`);
  const ready = () => waitFor(async () => await value('#homePage.visible') === true && await value('#homePage.ready') === true, 'fixture Home ready', 45000);
  const account = (server = 'a', index = 0) => ({ server: fixture.url(server), userId: `u${index}`, username: `User u${index}`, token: `${server}-token` });

  async function deleteStarfinSections() {
    const registry = await environment.odc.readRegistry();
    const sections = Object.keys(registry.values ?? {}).filter(name => name.toUpperCase().startsWith('STARFIN_'));
    if (sections.length) await environment.odc.deleteRegistrySections({ sections });
  }

  async function seed(accounts, enabled = true, launchParams = undefined) {
    await deleteStarfinSections();
    const values = { STARFIN_ROKU: { 'select-account-at-startup': enabled ? 'on' : 'off' } };
    for (const [index, entry] of accounts.entries()) {
      const key = keyFor(entry.server, entry.userId);
      values[`STARFIN_ACCOUNT_${key}`] = {
        server: entry.server, 'user-id': entry.userId, username: entry.username,
        token: entry.token, theme: index === 0 ? 'blue' : 'grey', 'theme-music': 'off'
      };
      if (index === 0) Object.assign(values.STARFIN_ROKU, { 'active-account-key': key, server: entry.server });
    }
    await environment.odc.writeRegistry({ values });
    fixture.requests.length = 0;
    if (launchParams) {
      await exitStarfin(environment);
      await environment.ecp.sendLaunchChannel({ channelId: 'dev', params: launchParams, verifyLaunch: true, verifyLaunchTimeOut: 15000 });
      await waitForMainScene(environment);
    } else await relaunchStarfin(environment);
    await waitForStartup(environment);
  }

  async function openSwitcher() {
    await set('#header.switchAccountSelected', true);
    await waitFor(async () => await value('#overlayHost.0.subtype()') === 'AccountPickerDialog', 'account switcher');
  }

  async function signInFromPicker() {
    await set(`${picker}.#signInButton.buttonSelected`, true);
    await visible('#login');
  }

  async function assertGate() {
    assert.equal(await value('#authenticatedContent.visible'), false);
    assert.equal(await value('#header.visible'), false);
    assert.equal(await value('#homePage.visible'), false);
    assert.ok(await value('#homePage.loadRequest') == null);
    assert.equal(fixture.requests.filter(request => homePaths.has(request.path)).length, 0);
    assert.equal(fixture.requests.filter(request => /^\/users\/u\d+$/.test(request.path)).length, 0);
  }

  before(async () => {
    environment = await ensureAuthenticated();
    await ready();
    fixture = await startAccountSelectionFixture(environment.selectedDevice.host);
  });
  beforeEach(async () => {
    const registry = await environment.odc.readRegistry();
    snapshot = Object.fromEntries(Object.entries(registry.values ?? {}).filter(([name]) => name.toUpperCase().startsWith('STARFIN_')));
    for (const id of ['a', 'b']) Object.assign(fixture.state(id), {
      authStatus: 200, holdAuth: false, holdHome: false, approved: false, homeDismissals: {}, resumeItems: [], resumeStatus: 200, homeDismissalWriteStatus: 200,
      liveTv: undefined, holdQuickConnectAuthentication: false
    });
  });
  afterEach(async () => {
    // Restore all Starfin sections, including any accounts created by sign-in.
    // No fixture credentials or startup preference may leak into later suites.
    for (const id of ['a', 'b']) {
      fixture.release(id, 'auth');
      fixture.release(id, 'home');
      fixture.release(id, 'timers');
      fixture.release(id, 'folders');
      fixture.release(id, 'guideChannels');
      fixture.release(id, 'quickConnectAuthentication');
    }
    await set('#authController.quickConnectCancelRequested', true);
    await waitFor(async () => await value('#loadingSpinner.blockInteraction') !== true, 'authentication to settle before restoring registry', 45000);
    await deleteStarfinSections();
    await environment.odc.writeRegistry({ values: snapshot });
    await relaunchStarfin(environment);
    await waitForStartup(environment);
  });
  after(async () => { if (fixture) await fixture.close(); });

  it('opens Login for zero signed-in accounts', async () => {
    await seed([]);
    await visible('#login');
    assert.equal(fixture.requests.length, 0);
  });

  it('authorizes a sole account without showing the picker', async () => {
    await seed([account()]);
    await ready();
    assert.notEqual(await value(`${picker}.visible`), true);
    assert.equal(await sessionField(environment, 'server'), fixture.url('a'));
  });

  it('opens the upload confirmation from App Log in the System menu', async () => {
    await seed([account()]);
    await ready();
    const { odc, ecp } = environment;
    const log = '#overlayHost.0';
    const confirmation = '#confirmationOverlayHost.0';
    await odc.callFunc({ base: 'scene', keyPath: '#header', funcName: 'focusSystemMenuButton' });
    await press(ecp.Key.Ok);
    await waitFor(() => focused('#systemDropdownMenu.#dropdownItem0'), 'System menu focused');
    await press(ecp.Key.Down);
    await press(ecp.Key.Down);
    await waitFor(() => focused('#systemDropdownMenu.#dropdownItem2'), 'App Log focused');
    await press(ecp.Key.Ok);
    await waitFor(async () => await value(log + '.subtype()') === 'LogDialog', 'Application Log opened');
    await waitFor(async () => fixture.requests.some(req => req.server === 'a' && req.path === '/system/configuration')
      && await value(log + '.#availabilityTask.request') == null, 'log upload availability check completed');

    await press(ecp.Key.Right);
    await waitFor(() => focused(log + '.#content.0.#sendLog'), 'Send Log focused');
    await press(ecp.Key.Ok);
    await waitFor(async () => await value(confirmation + '.subtype()') === 'LogUploadConfirmationDialog'
      && await focused(confirmation + '.#content.0.#cancel'), 'upload confirmation focused on Cancel');
    assert.equal(await value(log + '.subtype()'), 'LogDialog');

    await press(ecp.Key.Back);
    await waitFor(() => focused(log + '.#content.0.#sendLog'), 'focus returned to Send Log');
    assert.equal(fixture.requests.some(req => req.path === '/clientlog/document'), false);
  });

  async function openUpcomingLiveTvAiring({ scheduled = false, series = false, ...recordingState } = {}) {
    const now = Date.now();
    const minute = 60_000;
    const channel = { Id: 'fixture-channel', Name: 'Fixture Channel', Number: '1', Type: 'TvChannel' };
    const program = (id, name, start, end) => ({
      Id: id, Name: name, Type: 'Program', ChannelId: channel.Id,
      StartDate: new Date(now + start * minute).toISOString(),
      EndDate: new Date(now + end * minute).toISOString()
    });
    const recording = {
      channel,
      programs: [program('fixture-current', 'Current Program', -60, 45), program('fixture-upcoming', 'Upcoming Program', 45, 105)],
      failedReads: 0,
      ...recordingState
    };
    if (series) recording.programs[1].IsSeries = true;
    if (scheduled) {
      const upcoming = recording.programs[1];
      recording.timer = { Id: 'fixture-timer', ProgramId: upcoming.Id, Name: upcoming.Name, StartDate: upcoming.StartDate, EndDate: upcoming.EndDate, Status: 'New' };
    }
    fixture.state('a').liveTv = recording;
    await seed([account()]);
    await ready();
    await focusHomeItem(environment, 'libraries', 'fixture-live-tv');
    await press('Select');
    const guide = await page(environment, 'LiveTV');
    const grid = `${guide}.#guideGrid`;
    await waitFor(async () => await value(`${grid}.selection.programId`) === 'fixture-current'
      && await environment.odc.hasFocus({ base: 'scene', keyPath: grid }), 'the current program focused in the guide');
    await press('Right');
    await waitFor(async () => await value(`${grid}.selection.programId`) === 'fixture-upcoming', 'the upcoming airing focused');
    return { recording, guide, grid };
  }

  it('shows My Media while recording-folder discovery is pending', async () => {
    fixture.state('a').liveTv = { recordings: [], programs: [], holdFolders: true };
    await seed([account()]);
    await ready();
    await waitFor(() => fixture.pendingCount('a', 'folders') === 1, 'held DVR discovery');

    await focusHomeItem(environment, 'libraries', 'fixture-dvr');
    fixture.release('a', 'folders');
    assert.equal(await value('#homePage.visible'), true);
    assert.equal(fixture.requests.filter(request => request.path === '/livetv/recordings/folders').length, 1);
  });

  it('shares recording-folder discovery across Home and the guide and returns to the recorded show', async () => {
    const recordings = [1, 2].map(index => ({
      Id: 'episode-' + index, Type: 'Episode', Name: 'Episode ' + index,
      SeriesId: 'fixture-series', SeriesName: 'Fixture Series', ParentIndexNumber: 1, IndexNumber: index
    }));
    const { guide } = await openUpcomingLiveTvAiring({ recordings });
    for (const [key, button] of [['Up', 'browseButton'], ['Right', 'scheduledButton'], ['Right', 'recordingsButton']]) {
      await press(key);
      await waitFor(() => focused(guide + '.#' + button), button + ' focused');
    }
    await press('Select');
    const library = await page(environment, 'VideoLibrary');
    const grid = library + '.#itemsGrid';
    await waitFor(async () => await focused(grid) && await value(grid + '.content.0.raw.Id') === 'fixture-series', 'grouped show');
    await press('Select');
    await waitFor(async () => await value(grid + '.content.0.raw.Id') === 'episode-1', 'recorded episodes');
    await press('Select');
    const episode = await page(environment, 'TVEpisode');
    assert.equal(await value(episode + '.loadRequest.itemId'), 'episode-1');
    await press('Back');
    await waitFor(() => focused(grid), 'episode list focus restored');
    await press('Back');
    await waitFor(async () => await value(grid + '.content.0.raw.Id') === 'fixture-series', 'show card restored');
    await press('Back');
    await ready();

    await focusHomeItem(environment, 'libraries', 'fixture-dvr');
    await press('Select');
    const reopened = await page(environment, 'VideoLibrary');
    await waitFor(async () => await value(reopened + '.#itemsGrid.content.0.raw.Id') === 'fixture-series', 'same Home recording group');
    assert.equal(fixture.requests.filter(request => request.path === '/livetv/recordings/folders').length, 1);
  });

  async function recordingTaskFinished(guide) {
    const childCount = await value(`${guide}.getChildCount()`);
    for (let index = 0; index < childCount; index++) {
      if (await value(`${guide}.${index}.subtype()`) === 'LiveTvRecordingTask') return false;
    }
    return true;
  }

  it('creates a new-episodes series rule, backs out of cancellation, then removes it', async () => {
    const { recording, guide, grid } = await openUpcomingLiveTvAiring({ series: true });
    const focused = id => environment.odc.hasFocus({ base: 'scene', keyPath: '#overlayHost.0.#' + id });
    const focusSeriesAction = async id => {
      await press('Select');
      if (id === 'cancelSeries') {
        await waitFor(() => focused('watch'), 'Watch focused before cancelling a series');
        await press('Right');
      }
      await waitFor(() => focused('record'), 'upcoming episode recording action');
      await press('Right');
      await waitFor(() => focused(id), 'series action for the selected program');
    };
    await waitFor(() => recordingTaskFinished(guide), 'confirmed recording status');
    await focusSeriesAction('recordSeries');
    await press('Select');
    await waitFor(() => focused('allEpisodes'), 'series episode chooser');
    await press('Back');
    await waitFor(() => environment.odc.hasFocus({ base: 'scene', keyPath: grid }), 'returned to the guide');
    assert.equal(recording.seriesRule, undefined);

    await focusSeriesAction('recordSeries');
    await press('Select');
    await waitFor(() => focused('allEpisodes'), 'series episode chooser reopened');
    await press('Down');
    await waitFor(() => focused('missingEpisodes'), 'episodes missing from library');
    await press('Down');
    await waitFor(() => focused('newEpisodesOnly'), 'new episodes only');
    await press('Up');
    await waitFor(async () => await focused('missingEpisodes')
      && await value('#overlayHost.0.#missingEpisodes.#focusSurface.visible'), 'focus and highlight moved up together');
    await press('Down');
    await waitFor(() => focused('newEpisodesOnly'), 'returned to new episodes only');
    await press('Select');
    await waitFor(async () => recording.seriesRule?.RecordNewOnly === true
      && await recordingTaskFinished(guide) && await value(grid + '.content.0.guideScheduleReady'), 'series rule and refreshed schedule');

    await focusSeriesAction('cancelSeries');
    await press('Back');
    await waitFor(() => environment.odc.hasFocus({ base: 'scene', keyPath: grid }), 'Back kept the recording rule');
    assert.ok(recording.seriesRule);
    await focusSeriesAction('cancelSeries');
    await press('Select');
    await waitFor(async () => !recording.seriesRule && await recordingTaskFinished(guide), 'series rule removed');
    assert.equal(fixture.requests.filter(request => request.method === 'DELETE'
      && request.path === '/livetv/seriestimers/fixture-series-rule').length, 1);
    assert.equal(await value(grid + '.selection.programId'), 'fixture-upcoming');
  });

  it('cancels a scheduled airing directly after moving focus from Back', async () => {
    const { guide } = await openUpcomingLiveTvAiring({ scheduled: true });
    const focused = keyPath => environment.odc.hasFocus({ base: 'scene', keyPath });
    const inDialog = id => focused('#overlayHost.0.#' + id);
    const cancellations = () => fixture.requests.filter(request =>
      request.method === 'DELETE' && request.path === '/livetv/timers/fixture-timer');

    await press('Up');
    await waitFor(() => focused(guide + '.#browseButton'), 'Browse focused');
    await press('Right');
    await waitFor(() => focused(guide + '.#scheduledButton'), 'Scheduled focused');
    await press('Select');
    await waitFor(() => inDialog('entries'), 'scheduled airing list');
    const panelHeight = () => value('#overlayHost.0.dialogHeight');
    assert.equal(await panelHeight(), 736);
    await press('Select');
    await waitFor(() => inDialog('returnButton'), 'Back focused in details');
    assert.ok(await panelHeight() < 736);
    await press('Select');
    await waitFor(() => inDialog('entries'), 'Back returned to the schedule');
    assert.equal(cancellations().length, 0);

    await press('Select');
    await waitFor(() => inDialog('returnButton'), 'details reopened');
    await press('Right');
    await waitFor(() => inDialog('recordingAction'), 'Cancel recording focused');
    await press('Select');
    await waitFor(async () => await value('#overlayHost.0.#notice.text') === 'No scheduled recordings.', 'schedule refreshed');
    assert.equal(await panelHeight(), 736);
    assert.equal(cancellations().length, 1);
  });

  it('schedules and stops a Live TV airing through the shared options menu', async () => {
    const { recording, guide, grid } = await openUpcomingLiveTvAiring();
    await waitFor(() => recordingTaskFinished(guide), 'the initial timer read to finish');
    const nodeRefKey = 'liveTvRecordingDots';
    const visibleDotCount = async () => {
      await environment.odc.storeNodeReferences({ nodeRefKey });
      const { nodeRefs } = await environment.odc.getNodesWithProperties({ nodeRefKey, properties: [
        { field: 'uri', value: 'pkg:/images/icons/live-tv-recording-dot.png' },
        { field: 'visible', value: true }
      ] });
      return nodeRefs.length;
    };
    try {
      assert.equal(await visibleDotCount(), 0);
      await press('Select');
      const menu = '#overlayHost.0';
      await waitFor(async () => await value(`${menu}.subtype()`) === 'LiveTvProgramActionsDialog', 'the program actions dialog');
      const focused = id => environment.odc.hasFocus({ base: 'scene', keyPath: `${menu}.#${id}` });
      await waitFor(() => focused('record'), 'Record focused through the remote');
      await press('Select');
      await waitFor(async () => recording.timer?.ProgramId === 'fixture-upcoming'
        && await visibleDotCount() === 1, 'the scheduled airing and its visible dot after a timer read retry');
      assert.equal(fixture.requests.filter(request => request.method === 'POST' && request.path === '/livetv/timers').length, 1);
      assert.equal(await value(`${grid}.selection.programId`), 'fixture-upcoming');

      await press('Select');
      await waitFor(() => focused('watch'), 'Watch focused for the scheduled recording');
      await press('Right');
      await waitFor(() => focused('cancelRecording'), 'Cancel recording focused');
      // Jellyfin starts the recording after the menu captured its scheduled state.
      recording.timer.Status = 'InProgress';
      await press('Select');
      await visible('#messageOverlayHost');
      assert.equal(recording.timer.Status, 'InProgress');
      assert.equal(fixture.requests.filter(request => request.method === 'DELETE' && request.path.startsWith('/livetv/timers')).length, 0);
      await press('Select');
      await waitFor(() => environment.odc.hasFocus({ base: 'scene', keyPath: grid }), 'guide focus after the recording changed');
      await press('Select');
      await waitFor(() => focused('watch'), 'Watch focused for the in-progress recording');
      assert.equal(await value(`${menu}.subtype()`), 'LiveTvProgramActionsDialog');
      assert.equal(await value(`${menu}.showTitle`), false);
      assert.equal(await value(`${menu}.#programName.text`), 'Upcoming Program');
      await press('Back');
      await waitFor(() => environment.odc.hasFocus({ base: 'scene', keyPath: grid }), 'focus returned to the guide');
      assert.ok(recording.timer);
      assert.equal(fixture.requests.filter(request => request.method === 'DELETE' && request.path === '/livetv/timers/fixture-timer').length, 0);

      await press('Select');
      await waitFor(() => focused('watch'), 'Watch focused when reopening the recording menu');
      await press('Right');
      await waitFor(() => focused('stopRecording'), 'Stop recording beside Watch');
      await press('Select');
      await waitFor(async () => !recording.timer && await visibleDotCount() === 0, 'the active timer and its dot removed');
      assert.equal(fixture.requests.filter(request => request.method === 'DELETE' && request.path === '/livetv/timers/fixture-timer').length, 1);
      assert.equal(await value(`${grid}.selection.programId`), 'fixture-upcoming');
    } finally {
      await environment.odc.deleteNodeReferences({ nodeRefKey });
    }
  });

  it('keeps the program menu available through a failed timer read and recovers a scheduled airing', async () => {
    const { recording, guide, grid } = await openUpcomingLiveTvAiring({
      scheduled: true, failedReads: 1, holdTimerReads: true
    });
    const menu = '#overlayHost.0';
    const menuFocused = id => environment.odc.hasFocus({ base: 'scene', keyPath: `${menu}.#${id}` });
    const timerWrites = () => fixture.requests.filter(request => request.path.startsWith('/livetv/timers') && request.method !== 'GET');

    await waitFor(() => fixture.pendingCount('a', 'timers') === 1, 'the initial timer read held by the fixture');
    await press('Select');
    await waitFor(() => menuFocused('watch'), 'Watch available while the first timer read is pending');
    assert.equal(await value(`${menu}.recordingAction`), '');
    // Finish the initial read with an error while the viewer is still in the menu.
    fixture.release('a', 'timers');
    await waitFor(() => recordingTaskFinished(guide), 'the failed initial timer read to finish');
    assert.equal(await menuFocused('watch'), true);
    await press('Back');
    await waitFor(() => environment.odc.hasFocus({ base: 'scene', keyPath: grid }), 'guide focus after Back');

    await press('Select');
    await waitFor(() => menuFocused('watch'), 'Watch available after the failed read');
    assert.equal(await value(`${menu}.recordingAction`), '');
    await press('Right');
    await waitFor(() => menuFocused('channelFavorite'), 'Favorite beside Watch while recording status is unknown');
    await waitFor(() => fixture.pendingCount('a', 'timers') === 1, 'the timer retry started in the background');
    recording.holdTimerReads = false;
    fixture.release('a', 'timers');
    await waitFor(async () => (await value(`${grid}.recordingTimers`))?.['fixture-upcoming']?.id === 'fixture-timer',
      'the existing schedule recovered from Jellyfin');
    assert.equal(await menuFocused('channelFavorite'), true);
    assert.equal(await value(`${menu}.recordingAction`), '');
    assert.equal(timerWrites().length, 0);

    await press('Back');
    await waitFor(() => environment.odc.hasFocus({ base: 'scene', keyPath: grid }), 'guide focus before canceling the scheduled timer');
    await press('Select');
    await waitFor(() => menuFocused('watch'), 'Watch focused on the scheduled airing');
    await press('Right');
    await waitFor(() => menuFocused('cancelRecording'), 'Cancel recording available');
    await press('Back');
    await waitFor(() => environment.odc.hasFocus({ base: 'scene', keyPath: grid }), 'guide focus after dismissing Cancel');
    assert.equal(timerWrites().length, 0);
    assert.equal(recording.timer.Id, 'fixture-timer');

    await press('Select');
    await waitFor(() => menuFocused('watch'), 'scheduled program menu reopened');
    await press('Right');
    await press('Right');
    await waitFor(() => menuFocused('channelFavorite'), 'Favorite channel focused');
    await press('Select');
    await waitFor(async () => await value(`${grid}.content.0.guideIsFavorite`) === true, 'favorite confirmed on the channel');
    assert.equal(timerWrites().length, 0);
    assert.equal(recording.timer.Id, 'fixture-timer');

    await press('Select');
    await waitFor(() => menuFocused('watch'), 'scheduled program menu after favoriting');
    await press('Right');
    await waitFor(() => menuFocused('cancelRecording'), 'explicit cancellation focused');
    await press('Select');
    await waitFor(async () => {
      const timers = await value(`${grid}.recordingTimers`);
      return !recording.timer && !timers?.['fixture-upcoming'];
    }, 'the scheduled timer canceled by the selected action');
    assert.deepEqual(timerWrites().map(request => request.method), ['DELETE']);
  });

  it('returns to sign-in when channel discovery and recording timers both reject the startup session', async () => {
    fixture.state('a').liveTv = {
      channel: { Id: 'fixture-channel', Type: 'TvChannel' }, programs: [],
      channelStatus: 401, timerReadStatus: 401, holdChannelReads: true, holdTimerReads: true
    };
    await seed([account()]);
    await ready();
    await focusHomeItem(environment, 'libraries', 'fixture-live-tv');
    await press('Select');
    await waitFor(() => fixture.pendingCount('a', 'guideChannels') === 1
      && fixture.pendingCount('a', 'timers') === 1, 'both authenticated guide requests');

    fixture.release('a', 'guideChannels');
    fixture.release('a', 'timers');

    await visible('#login');
    assert.equal(await sessionField(environment, 'token'), '');
    assert.equal(await value('#authenticatedContent.visible'), false);
  });

  it('returns to sign-in when Live TV timer discovery rejects the active token', async () => {
    const { recording } = await openUpcomingLiveTvAiring({ timerReadStatus: 401, holdTimerReads: true });
    await waitFor(() => fixture.pendingCount('a', 'timers') === 1, 'held recording timer request');

    recording.holdTimerReads = false;
    fixture.release('a', 'timers');

    await visible('#login');
    assert.equal(await value('#homePage.visible'), false);
    assert.ok(!fixture.requests.some(request => request.path.startsWith('/livetv/timers') && request.method !== 'GET'));
  });

  it('resumes the active account with startup selection off', async () => {
    await seed([account(), account('b')], false);
    await ready();
    assert.equal(fixture.requests.some(request => request.server === 'b'), false);
  });

  it('persists the General setting and gates the next launch', async () => {
    await seed([account(), account('b')], false);
    await ready();
    await openSettings(categories.general);
    await selectRadioOption(environment, 'selectAccountAtStartupOptions', 1);
    await closeAndSaveSettings(environment);
    assert.equal(await value('#homePage.visible'), true);
    await relaunchStarfin(environment);
    await visible(picker);
  });

  it('makes no Home or authorization requests until selection and blocks duplicate remote selections', async () => {
    await seed([account(), account('b')]);
    await visible(picker);
    await assertGate();
    fixture.state('a').holdAuth = true;
    await press('Select');
    await waitFor(() => fixture.pendingCount('a', 'auth') === 1, 'held authorization');
    await press('Select');
    await press('Down');
    await press('Select');
    assert.equal(fixture.requests.filter(request => /^\/users\/u\d+$/.test(request.path)).length, 1);
    assert.equal(fixture.requests.filter(request => homePaths.has(request.path)).length, 0);
    assert.equal(await value('#homePage.visible'), false);
    assert.equal(await value('#header.visible'), false);
    assert.ok(await value('#homePage.loadRequest') == null);
    fixture.release('a', 'auth');
    await ready();
  });

  it('loads distinct Home dismissal preferences for two accounts on one server', async () => {
    const movie = { Id: 'fixture-movie', Name: 'Fixture Movie', Type: 'Movie', UserData: { PlaybackPositionTicks: 3000000000 } };
    const visibleMovie = { ...movie, Id: 'fixture-visible-movie', Name: 'Visible Fixture Movie' };
    Object.assign(fixture.state('a'), {
      resumeItems: [movie, visibleMovie],
      homeDismissals: { u0: { hiddenContinueWatching: JSON.stringify({ [movie.Id]: 0 }) } }
    });
    const watchingIds = async () => {
      const count = await value('#shelvesGroup.getChildCount()');
      for (let i = 0; i < count; i++) {
        const row = `#shelvesGroup.${i}.rowContent`;
        if (await value(`${row}.rowKey`) !== 'continueWatching') continue;
        const size = await value(`${row}.getChildCount()`);
        return Promise.all(Array.from({ length: size }, (_, index) => value(`${row}.${index}.raw.Id`)));
      }
      return [];
    };

    await seed([account(), account('a', 1)]);
    await visible(picker);
    await press('Select');
    await ready();
    const firstAccountIds = await waitFor(async () => {
      const ids = await watchingIds();
      return ids.includes(visibleMovie.Id) ? ids : false;
    }, 'first account Continue Watching projected');
    assert.ok(!firstAccountIds.includes(movie.Id), 'the first account hid the target movie');
    assert.ok(fixture.requests.some(request => request.userId === 'u0'
      && request.path === '/displaypreferences/00000000-0000-0000-0000-000000000000'));

    await openSwitcher();
    await press('Right');
    const row = '#overlayHost.0.#accountRows';
    await waitFor(async () => (await value(`${row}.rowItemFocused`))?.[1] === 1, 'second account focused');
    await press('Select');
    await waitFor(async () => await sessionField(environment, 'userId') === 'u1', 'second account authenticated');
    await ready();
    await waitFor(async () => (await watchingIds()).includes(movie.Id), 'movie available for the second account');
  });

  it('reopens sign-in when Continue Watching discovers an expired token', async () => {
    fixture.state('a').resumeStatus = 401;

    await seed([account()], false);
    await visible('#login');

    assert.ok(fixture.requests.some(request => request.method === 'GET' && request.path === '/useritems/resume'));
    assert.equal(await value('#homePage.visible'), false);
  });

  it('reopens sign-in when a Home hide write discovers an expired token', async () => {
    const movie = { Id: 'fixture-movie', Name: 'Fixture Movie', Type: 'Movie', UserData: { PlaybackPositionTicks: 3000000000 } };
    Object.assign(fixture.state('a'), { resumeItems: [movie], homeDismissalWriteStatus: 401 });
    await seed([account()], false);
    await ready();
    await focusHomeItem(environment, 'continueWatching', movie.Id);
    await press('Info');
    const dialog = '#overlayHost.0';
    const firstAction = `${dialog}.#actionCard-0`;
    const hideAction = `${dialog}.#actionCard-2`;
    await waitFor(async () => await value(`${dialog}.subtype()`) === 'MediaActionsDialog'
      && await focused(firstAction), 'Home Options menu');
    assert.equal(await value(`${dialog}.options.2.label`), 'Hide from Continue Watching');
    await press('Down');
    await press('Down');
    await waitFor(() => focused(hideAction), 'hide action focused');
    await press('Select');

    await visible('#login');
    assert.ok(fixture.requests.some(request => request.method === 'POST' && request.userId === 'u0'
      && request.path === '/displaypreferences/00000000-0000-0000-0000-000000000000'));
    assert.equal(await value('#homePage.visible'), false);
  });

  it('scrolls six horizontal startup accounts and returns from the footer', async function () {
    await seed(Array.from({ length: 6 }, (_, index) => account('a', index)));
    assert.equal(await value(`${picker}.#accountRows.translation.0`), 74);
    for (let i = 0; i < 5; i++) await press('Right');
    await waitFor(async () => (await value(`${picker}.#accountRows.rowItemFocused`))?.[1] === 5, 'sixth horizontal account');
    assert.equal(await value(`${picker}.#rightChevron.visible`), false);
    assert.equal(await value(`${picker}.#leftChevron.visible`), true);
    await captureEvidence(this, 'startup-horizontal-sixth-account');
    await press('Down');
    assert.equal(await focused(`${picker}.#signInButton`), true);
    await press('Up');
    assert.deepEqual(await value(`${picker}.#accountRows.rowItemFocused`), [0, 5]);
  });

  it('scrolls six vertical accounts and preserves focus after forget cancellation', async function () {
    await seed(Array.from({ length: 6 }, (_, index) => account(index % 2 ? 'b' : 'a', index)));
    assert.equal(await value(`${picker}.#verticalAccounts.numRows`), 5);
    for (let i = 0; i < 5; i++) await press('Down');
    await waitFor(async () => await value(`${picker}.#verticalAccounts.itemFocused`) === 5, 'sixth vertical account');
    await captureEvidence(this, 'startup-vertical-sixth-account');
    await press('Info');
    await visible(`${picker}.#removalPreview`);
    await press('Back');
    assert.equal(await value(`${picker}.#verticalAccounts.itemFocused`), 5);
    await press('Down');
    assert.equal(await focused(`${picker}.#signInButton`), true);
    await press('Up');
    assert.equal(await value(`${picker}.#verticalAccounts.itemFocused`), 5);
  });

  it('forgets the other-server account without automatically authenticating the remaining user', async () => {
    await seed([account(), account('b')]);
    await press('Down');
    await waitFor(async () => await value(`${picker}.#verticalAccounts.itemFocused`) === 1, 'inactive account focus before forgetting');
    await press('Info');
    await visible(`${picker}.#removalPreview`);
    await press('Select');
    await visible(`${picker}.#accountRows`);
    assert.equal((await value(`${picker}.accounts`)).length, 1);
    await assertGate();
  });

  it('lets the last-used startup account open and cancel forgetting without clearing its reference', async () => {
    await seed([account(), account('b')]);
    assert.equal(await value(`${picker}.#verticalAccounts.content.0.accountStatus`), '* to forget');
    await press('Info');
    await visible(`${picker}.#removalPreview`);
    await press('Back');
    assert.equal(await value(`${picker}.#removalPreview.visible`), false);
    assert.equal((await value(`${picker}.accounts`)).length, 2);
    assert.equal((await environment.odc.readRegistry()).values.STARFIN_ROKU['active-account-key'], keyFor(fixture.url('a'), 'u0'));
  });

  it('clears the last-used reference only after confirmed startup forgetting', async () => {
    await seed([account(), account('b')]);
    await press('Info');
    await visible(`${picker}.#removalPreview`);
    await press('Select');
    await waitFor(async () => (await value(`${picker}.accounts`)).length === 1, 'last-used account removed');
    const registry = (await environment.odc.readRegistry()).values;
    assert.equal(registry.STARFIN_ROKU['active-account-key'], undefined);
    assert.equal(registry[`STARFIN_ACCOUNT_${keyFor(fixture.url('a'), 'u0')}`], undefined);
    await assertGate();
  });

  it('keeps the authenticated account protected in the switcher dialog', async () => {
    await seed([account(), account('b')], false);
    await ready();
    await openSwitcher();
    assert.equal(await value('#overlayHost.0.#verticalAccounts.content.0.accountStatus'), 'Active');
    await press('Info');
    assert.equal(await value('#overlayHost.0.#removalPreview.visible'), false);
    await press('Back');
  });

  it('returns a connection failure to the selected startup account', async () => {
    fixture.state('b').authStatus = 503;
    await seed([account(), account('b')]);
    await press('Down');
    await press('Select');
    await visible('#messageOverlayHost');
    await press('Select');
    await waitFor(async () => await focused(`${picker}.#verticalAccounts`), 'picker focus after error');
    assert.equal(await value(`${picker}.#verticalAccounts.itemFocused`), 1);
    assert.equal(fixture.requests.filter(request => homePaths.has(request.path)).length, 0);
  });

  it('clears the active session when Login reselects the same expired account', async () => {
    await seed([account()]);
    await ready();
    const generation = await sessionField(environment, 'sessionGeneration');
    const accountKey = keyFor(fixture.url('a'), 'u0');
    const row = '#overlayHost.0.#accountRows';
    await press('Up');
    await waitFor(() => focused('#header.#homeButton'), 'Home button focused');
    await press('Left');
    await waitFor(() => focused('#header.#userMenuButton'), 'Account button focused');
    await press('Select');
    await waitFor(() => focused('#accountDropdownMenu.#dropdownItem0'), 'Switch focused');
    await press('Select');
    await waitFor(() => focused(row), 'active account focused in Switch Account');
    await press('Down');
    await waitFor(() => focused('#overlayHost.0.#signInButton'), 'additional sign-in focused');
    await press('Select');
    await waitFor(() => focused('#login.#serverInput'), 'Login ready');
    for (const target of ['usernameInput', 'passwordInput', 'loginButton', 'savedAccountsButton']) {
      await press('Down');
      await waitFor(() => focused('#login.#' + target), target + ' focused');
    }
    await press('Select');
    await waitFor(() => focused(row), 'saved account focused in Login');
    assert.equal(await sessionField(environment, 'accountKey'), accountKey);
    fixture.state('a').authStatus = 401;
    await press('Select');

    await waitFor(async () => await sessionField(environment, 'isAuthenticated') === false
      && await focused('#login.#serverInput'), 'expired session cleared and Login focused');
    assert.equal(await sessionField(environment, 'sessionGeneration'), generation + 1);
    assert.equal(await sessionField(environment, 'token'), '');
    assert.equal(await value('#authenticatedContent.visible'), false);
    assert.equal(await value('#login.usernameValue'), 'User u0');
    assert.equal(await value('#login.#savedAccountsButton.visible'), false);
    const { values } = await environment.odc.readRegistry();
    assert.equal(values['STARFIN_ACCOUNT_' + accountKey].token, undefined);
    assert.equal(values.STARFIN_ROKU['active-account-key'], undefined);
  });

  it('removes an expired token and refreshes eligibility when Login is cancelled', async () => {
    fixture.state('b').authStatus = 401;
    await seed([account(), account('b')]);
    await press('Down');
    await press('Select');
    await visible('#login');
    assert.equal(await value('#login.serverValue'), fixture.url('b'));
    assert.equal(await value('#login.usernameValue'), 'User u0');
    await press('Back');
    await visible(`${picker}.#accountRows`);
    assert.equal((await value(`${picker}.accounts`)).length, 1);
    const registry = await environment.odc.readRegistry();
    assert.equal(registry.values[`STARFIN_ACCOUNT_${keyFor(fixture.url('b'), 'u0')}`].token, undefined);
  });

  for (const nested of ['keyboard', 'discovery', 'quick-connect']) {
    it(`lets ${nested} consume Back before returning from Login to startup`, async () => {
      await seed([account(), account('b')]);
      await signInFromPicker();
      if (nested === 'keyboard') {
        await press('Down');
        await press('Select');
        await waitFor(async () => await value('dialog.subtype()') === 'StandardKeyboardDialog', 'username keyboard');
      } else if (nested === 'discovery') {
        await press('Select');
        await waitFor(async () => await value('#overlayHost.0.subtype()') === 'ServerDiscoveryDialog', 'server discovery');
      } else {
        await set('#login.quickConnectRequested', { server: fixture.url('a') });
        await visible('#quickConnectPanel');
      }
      await press('Back');
      assert.equal(await value('#login.visible'), true);
      assert.equal(await value(`${picker}.visible`), false);
      await press('Back');
      await visible(picker);
    });
  }

  it('completes startup through Quick Connect', async () => {
    await seed([account(), account('b')]);
    await signInFromPicker();
    fixture.state('b').approved = true;
    await set('#login.quickConnectRequested', { server: fixture.url('b') });
    await ready();
    assert.equal(await sessionField(environment, 'server'), fixture.url('b'));
  });

  it('completes startup through additional password sign-in', async () => {
    await seed([account(), account('b')]);
    await signInFromPicker();
    await set('#login.serverValue', fixture.url('b'));
    await set('#login.usernameValue', 'u2');
    await set('#login.passwordValue', 'fixture-password');
    await environment.odc.callFunc({ base: 'scene', keyPath: '#login', funcName: 'focusLoginButton' });
    await press('Select');
    await ready();
    assert.equal(await sessionField(environment, 'userId'), 'u2');
  });

  it('keeps the password session when a canceled Quick Connect exchange succeeds late', async () => {
    await seed([]);
    await visible('#login');
    Object.assign(fixture.state('b'), { approved: true, holdQuickConnectAuthentication: true });
    await set('#login.serverValue', fixture.url('b'));
    await set('#login.usernameValue', 'u2');
    await set('#login.passwordValue', 'fixture-password');
    await environment.odc.callFunc({ base: 'scene', keyPath: '#login', funcName: 'focusLoginButton' });
    await press('Right');
    await press('Select');
    await waitFor(() => fixture.pendingCount('b', 'quickConnectAuthentication') === 1, 'pending credential exchange');

    await press('Back');
    await waitFor(() => focused('#quickConnectButton'), 'Quick Connect canceled');
    await press('Left');
    await press('Select');
    await ready();

    fixture.release('b', 'quickConnectAuthentication');
    await waitFor(async () => {
      for (const task of ['taskA', 'taskB']) {
        const response = await value(`#authController.#quickConnect.#${task}.response`);
        if (response?.action === 'authenticate' && response.ok) return true;
      }
      return false;
    }, 'late Quick Connect credentials delivered');
    assert.equal(await sessionField(environment, 'userId'), 'u2');
    const registry = await environment.odc.readRegistry();
    assert.equal(registry.values.STARFIN_ROKU['active-account-key'], keyFor(fixture.url('b'), 'u2'));
    assert.equal(registry.values[`STARFIN_ACCOUNT_${keyFor(fixture.url('b'), 'u0')}`], undefined);
  });

  it('retains a cold deep link until selection and resolves it against the selected server', async () => {
    await seed([account(), account('b')], true, { contentId: 'missing-item', mediaType: 'movie' });
    await assertGate();
    assert.equal(fixture.requests.some(request => request.path === '/items/missing-item'), false);
    await press('Down');
    await press('Select');
    await waitFor(async () => await value('#deepLinkController.destinationRequested.type') === 'homeFallback', 'deep-link fallback');
    await ready();
    assert.deepEqual(fixture.requests.filter(request => request.path === '/items/missing-item').map(request => request.server), ['b']);
  });

  it('reopens a failed dialog selection and leaves Home usable after cancellation', async () => {
    await seed([account(), account('b')], false);
    await ready();
    fixture.state('b').authStatus = 503;
    await openSwitcher();
    await press('Down');
    await press('Select');
    await visible('#messageOverlayHost');
    await press('Select');
    await waitFor(async () => await focused('#overlayHost.0.#verticalAccounts'), 'restored dialog focus');
    assert.equal(await value('#overlayHost.0.#verticalAccounts.itemFocused'), 1);
    await press('Back');
    assert.equal(await value('#homePage.visible'), true);
    assert.equal(await sessionField(environment, 'server'), fixture.url('a'));
  });

  it('changes server and settings together while discarding delayed outgoing Home results', async () => {
    await seed([account(), account('b')], false);
    await ready();
    fixture.state('a').holdHome = true;
    await environment.odc.callFunc({ base: 'scene', keyPath: '#homePage', funcName: 'activate', funcParams: [true] });
    await waitFor(() => fixture.pendingCount('a', 'home') > 0, 'delayed old Home requests');
    await openSwitcher();
    await press('Down');
    await press('Select');
    await waitFor(async () => await sessionField(environment, 'server') === fixture.url('b'), 'new session committed');
    await ready();
    fixture.release('a', 'home');
    assert.equal(await value('#homePage.loadRequest.server'), fixture.url('b'));
    assert.equal(await value('#homePage.loadRequest.token'), 'b-token');
    assert.equal(await value('#homePage.settings.theme'), 'grey');
    assert.equal(await sessionField(environment, 'accountKey'), keyFor(fixture.url('b'), 'u0'));
    await openSwitcher();
    assert.equal(await value('#shelvesGroup.0.rowContent.0.raw.Id'), 'b-library');
    assert.equal(await value('#overlayHost.0.#verticalAccounts.content.0.description'), fixture.url('b'));
    await press('Back');
  });

  it('scrolls the fourth horizontal dialog account within three visible slots', async function () {
    await seed(Array.from({ length: 4 }, (_, index) => account('a', index)), false);
    await ready();
    await openSwitcher();
    assert.deepEqual(await value('#overlayHost.0.#accountRows.itemSize'), [693, 264]);
    for (let index = 0; index < 3; index++) await press('Right');
    await waitFor(async () => (await value('#overlayHost.0.#accountRows.rowItemFocused'))?.[1] === 3, 'fourth dialog account');
    assert.equal(await value('#overlayHost.0.#rightChevron.visible'), false);
    await captureEvidence(this, 'dialog-horizontal-fourth-account');
    await press('Back');
  });

  it('keeps long addresses within fixed vertical rows', async function () {
    const long = { ...account('b'), server: `${fixture.url('b')}/${'long-segment/'.repeat(8)}endpoint` };
    await seed([account(), long]);
    assert.deepEqual(await value(`${picker}.#verticalAccounts.itemSize`), [640, 120]);
    assert.equal(await value(`${picker}.#verticalAccounts.content.1.description`), long.server);
    await press('Down');
    await captureEvidence(this, 'startup-long-address');
    assert.equal(await focused(`${picker}.#verticalAccounts`), true);
    assert.equal(await value(`${picker}.#signInButton.translation.1`), 288);
  });

  it('keeps failed additional password sign-in on Login and permits returning to startup', async () => {
    await seed([account(), account('b')]);
    await signInFromPicker();
    await set('#login.serverValue', fixture.url('b'));
    await set('#login.usernameValue', 'u0');
    await set('#login.passwordValue', 'wrong-password');
    await environment.odc.callFunc({ base: 'scene', keyPath: '#login', funcName: 'focusLoginButton' });
    await press('Select');
    await waitFor(async () => String(await value('#login.statusMessage')).startsWith('Login failed:'), 'password rejection');
    assert.equal(await value('#homePage.visible'), false);
    await press('Back');
    await visible(picker);
    assert.equal((await value(`${picker}.accounts`)).length, 2);
  });

  it('exits on Back from the startup picker without authorizing an account', async () => {
    await seed([account(), account('b')]);
    await press('Back');
    await waitFor(async () => (await environment.ecp.getActiveApp()).app?.id !== 'dev', 'startup Back exit');
    assert.equal(fixture.requests.filter(request => /^\/users\/u\d+$/.test(request.path)).length, 0);
    // Reattach RTA so afterEach can restore the saved registry snapshot.
    await environment.ecp.sendLaunchChannel({ channelId: 'dev', verifyLaunch: true, verifyLaunchTimeOut: 15000 });
    await waitForMainScene(environment);
    await visible(picker);
  });

});
