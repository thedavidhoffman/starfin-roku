import assert from 'node:assert/strict';
import { ensureAuthenticated, relaunchAuthenticatedStarfin } from '../support/authentication.mjs';
import { waitFor } from '../support/lifecycle.mjs';
import { focusHomeItem, page, press, value } from '../support/remote-keys.mjs';

async function findLiveTvLibrary(environment) {
  const count = await value(environment, '#shelvesGroup.getChildCount()');
  for (let index = 0; index < count; index++) {
    const row = '#shelvesGroup.' + index + '.rowContent';
    if (await value(environment, row + '.rowKey') !== 'libraries') continue;
    const itemCount = await value(environment, row + '.getChildCount()');
    for (let itemIndex = 0; itemIndex < itemCount; itemIndex++) {
      const item = await value(environment, row + '.' + itemIndex + '.raw');
      if (item?.Id && (String(item.CollectionType).toLowerCase() === 'livetv'
        || String(item.Name).toLowerCase() === 'live tv')) return item;
    }
  }
  return undefined;
}

describe('Live TV guide playback', function () {
  this.timeout(240000);
  let restoreHome = false;

  afterEach(async function () {
    if (restoreHome) await relaunchAuthenticatedStarfin();
  });

  it('keeps the same channel playing through guide browsing and back to fullscreen', async function () {
    const environment = await ensureAuthenticated();
    await waitFor(() => value(environment, '#homePage.ready'), 'Home shelves to finish loading');
    const library = await findLiveTvLibrary(environment);
    if (!library) this.skip();

    await focusHomeItem(environment, 'libraries', library.Id);
    restoreHome = true;
    await press(environment, 'Ok');
    const guide = await page(environment, 'LiveTV');
    const grid = guide + '.#guideGrid';
    const selectedChannel = grid + '.selection.channelId';
    const hasFocus = keyPath => environment.odc.hasFocus({ base: 'scene', keyPath });
    const channelId = await waitFor(async () => {
      return await hasFocus(grid) && await value(environment, selectedChannel);
    }, 'a focused Live TV channel', 60000);
    assert.equal(await value(environment, grid + '.#rowsViewport.clippingRect.height'), 520);
    assert.deepEqual(await value(environment, grid + '.translation'), [0, 503]);
    assert.deepEqual(await value(environment, guide + '.#guideActions.translation'), [1888, 434]);

    const player = '#playbackController.0';
    const playSession = player + '.#playbackInfoTask.response.playSessionId';
    const isPlaying = async () => (await value(environment, player + '.playRequest.itemId')) === channelId
      && (await value(environment, '#videoPlayer.state')) === 'playing';

    const programId = await value(environment, grid + '.selection.programId');
    await press(environment, 'Ok');
    if (programId) {
      const watch = '#overlayHost.0.#watch';
      const initialAction = await waitFor(async () => {
        if (await hasFocus(watch)) return 'watch';
        if (await hasFocus('#overlayHost.0.#record')) return 'record';
      }, 'initial focus in the program actions dialog');
      if (initialAction === 'record') {
        await press(environment, 'Left');
        await waitFor(() => hasFocus(watch), 'Watch channel now to receive focus');
      }
      await press(environment, 'Ok');
    }
    await waitFor(isPlaying, 'fullscreen Live TV playback', 60000);
    assert.equal(await value(environment, player + '.subtype()'), 'LiveTvPlayer');
    const sessionId = await value(environment, playSession);
    assert.ok(sessionId, 'Jellyfin must report an active playback session.');

    const controls = player + '.#playbackControls.visible';
    if (await value(environment, controls)) {
      await press(environment, 'Back');
      await waitFor(async () => (await value(environment, controls)) === false,
        'fullscreen playback controls to close');
    }
    await press(environment, 'Back');
    await waitFor(async () => (await value(environment, guide + '.windowedPlayback')) === true
      && await hasFocus(grid), 'the windowed guide with schedule focus');
    assert.equal(await value(environment, grid + '.#rowsViewport.clippingRect.height'), 488);
    assert.deepEqual(await value(environment, grid + '.translation'), [0, 535]);
    assert.equal(await value(environment, selectedChannel), channelId);
    assert.equal(await value(environment, '#videoPlayer.width'), 800);
    assert.equal(await value(environment, '#videoPlayer.height'), 450);
    assert.deepEqual(await value(environment, '#videoPlayer.translation'), [1088, 8]);
    assert.deepEqual(await value(environment, guide + '.#guideActions.translation'), [1888, 466]);
    assert.equal(await value(environment, guide + '.#guideClock.visible'), false);
    await waitFor(async () => {
      const position = await value(environment, guide + '.#previewText.translation');
      const titleWidth = await value(environment, guide + '.#previewTitle.width');
      return Math.abs(position[0] + titleWidth - 992) < 1;
    }, 'program text to fit the left overview with or without artwork');
    assert.equal(await isPlaying(), true);
    assert.equal(await value(environment, playSession), sessionId);

    const browse = guide + '.#browseButton';
    await press(environment, 'Up');
    await waitFor(() => hasFocus(browse), 'remote focus on Browse');
    await press(environment, 'Ok');
    await waitFor(async () => (await value(environment, '#overlayHost.0.subtype()')) === 'LiveTvBrowseDialog',
      'the Live TV Browse dialog');
    await press(environment, 'Back');
    await waitFor(() => hasFocus(grid), 'focus returned to the selected airing after Browse');
    await press(environment, 'Up');
    await waitFor(() => hasFocus(browse), 'toolbar ready for navigation');
    for (const button of ['scheduledButton', 'recordingsButton']) {
      await press(environment, 'Right');
      const target = guide + '.#' + button;
      await waitFor(() => hasFocus(target), 'focused ' + button);
      if (button === 'scheduledButton') {
        await press(environment, 'Ok');
        await waitFor(async () => (await value(environment, '#overlayHost.0.subtype()')) === 'LiveTvScheduledDialog',
          'the scheduled recordings dialog');
        assert.equal(await isPlaying(), true);
        assert.equal(await value(environment, playSession), sessionId);
        await press(environment, 'Back');
        await waitFor(() => hasFocus(target), 'focus returned to Scheduled');
      }
      assert.equal(await isPlaying(), true);
    }
    await press(environment, 'Down');
    await waitFor(() => hasFocus(grid), 'focus returned to the guide');
    assert.equal(await value(environment, selectedChannel), channelId);

    const playbackWindow = guide + '.#playbackWindowFocus';
    await press(environment, 'Up');
    await waitFor(() => hasFocus(browse), 'remote focus on Browse after returning to the guide');
    await press(environment, 'Up');
    await waitFor(() => hasFocus(playbackWindow), 'remote focus on the video window');
    assert.equal(await value(environment, guide + '.#playbackWindowHighlight.visible'), true);
    assert.equal(await value(environment, '#guideWindowHint.visible'), true);
    await press(environment, 'Down');
    await waitFor(() => hasFocus(browse), 'remote focus returned from the video to Browse');
    assert.equal(await value(environment, guide + '.#playbackWindowHighlight.visible'), false);
    assert.equal(await value(environment, '#guideWindowHint.visible'), false);
    await press(environment, 'Down');
    await waitFor(() => hasFocus(grid), 'remote focus returned to the schedule');
    assert.equal(await value(environment, selectedChannel), channelId);

    await press(environment, 'Up');
    await waitFor(() => hasFocus(browse), 'remote focus on Browse again');
    await press(environment, 'Up');
    await waitFor(() => hasFocus(playbackWindow), 'remote focus on the video window again');
    await press(environment, 'Ok');
    await waitFor(async () => (await value(environment, guide + '.visible')) === false
      && (await value(environment, '#videoPlayer.width')) === 1920
      && await isPlaying(), 'the same stream restored to fullscreen');
    assert.equal(await value(environment, playSession), sessionId);

    await press(environment, 'Back');
    await waitFor(() => hasFocus(grid), 'a second return to the guide');
    const anchor = grid + '.selection.anchorTime';
    const playingAnchor = await value(environment, anchor);
    await press(environment, 'Forward');
    const browsedAnchor = await waitFor(async () => {
      const timestamp = await value(environment, anchor);
      return timestamp > playingAnchor ? timestamp : false;
    }, 'a later schedule window while the channel continues playing');

    const exitDialog = '#liveTvPlaybackExit';
    const dialogVisible = async () => (await value(environment, exitDialog + '.visible')) === true;
    const openExitDialog = async () => {
      const startingAnchor = await value(environment, anchor);
      const startingChannel = await value(environment, selectedChannel);
      await press(environment, 'Back');
      await waitFor(async () => await dialogVisible()
        || (await value(environment, anchor)) !== startingAnchor
        || (await value(environment, selectedChannel)) !== startingChannel,
      'Back to reach the first listing or open the playback exit dialog');
      if (!await dialogVisible()) await press(environment, 'Back');
      await waitFor(dialogVisible, 'the Live TV playback exit dialog');
    };

    await openExitDialog();
    await press(environment, 'Back');
    await waitFor(() => hasFocus(grid), 'canceling the dialog to return focus to the guide');
    assert.equal(await value(environment, playSession), sessionId);

    await openExitDialog();
    await press(environment, 'Ok');
    await waitFor(async () => (await value(environment, guide + '.visible')) === false
      && await isPlaying(), 'Continue Watching Fullscreen to restore the player');
    assert.equal(await value(environment, playSession), sessionId);

    await press(environment, 'Back');
    await waitFor(async () => await hasFocus(grid)
      && (await value(environment, selectedChannel)) === channelId
      && (await value(environment, anchor)) < browsedAnchor,
    'return to the playing airing after continuing from the exit dialog');
    await openExitDialog();
    await press(environment, 'Down');
    await press(environment, 'Ok');
    await waitFor(async () => (await value(environment, '#homePage.visible')) === true
      && (await value(environment, '#playbackController.getChildCount()')) === 0,
      'Home after exiting the guide and stopping the channel');
    restoreHome = false;
  });
});
