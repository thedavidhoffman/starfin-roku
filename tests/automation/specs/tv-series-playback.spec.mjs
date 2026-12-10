import assert from 'node:assert/strict';
import { ensureAuthenticated } from '../support/authentication.mjs';
import { addEvidenceMetadata, captureEvidence } from '../support/evidence.mjs';
import { waitFor } from '../support/lifecycle.mjs';
import {
  findSeries,
  isPlayerAttached,
  openConfiguredTVLibrary,
  openSeasonOne,
  openSeries,
  readPlaybackSnapshot,
  readSeasonCards,
  returnToHome,
  selectConfiguredEpisode,
  startEpisodePlayback,
  stopPlayback,
  stopPlaybackForCleanup,
  verifyPlaybackCheckpoints
} from '../support/tv-series.mjs';

async function openConfiguredEpisode(environment) {
  await openConfiguredTVLibrary(environment);
  const { item, itemIndex } = await findSeries(environment);
  await openSeries(environment, itemIndex, item);

  const seasonCards = await readSeasonCards(environment);
  await openSeasonOne(environment, seasonCards);

  return selectConfiguredEpisode(environment);
}

async function runWithPlaybackCleanup(environment, operation) {
  let playbackStopped = false;
  try {
    await operation(async () => {
      playbackStopped = true;
    });
  } finally {
    if (!playbackStopped && await isPlayerAttached(environment)) {
      await stopPlaybackForCleanup(environment);
    }
  }
}

async function waitForPlayerState(environment, expectedState, description) {
  return waitFor(async () => {
    const snapshot = await readPlaybackSnapshot(environment, undefined);
    if (['error', 'finished', 'stopped'].includes(snapshot.state) && snapshot.state !== expectedState) {
      throw new Error(`Playback entered ${snapshot.state} at position ${snapshot.position} of ${snapshot.duration}.`);
    }
    return snapshot.playerCount === 1 && snapshot.state === expectedState ? snapshot : false;
  }, description, 30000);
}

async function waitForEpisodePlayback(environment, season, episode, description) {
  return waitFor(async () => {
    const values = await environment.odc.getValues({
      requests: {
        playerCount: { base: 'scene', keyPath: '#playbackController.getChildCount()' },
        itemId: { base: 'scene', keyPath: '#playbackController.0.playRequest.itemId' },
        season: { base: 'scene', keyPath: '#playbackController.0.playRequest.item.ParentIndexNumber' },
        episode: { base: 'scene', keyPath: '#playbackController.0.playRequest.item.IndexNumber' },
        state: { base: 'scene', keyPath: '#videoPlayer.state' },
        position: { base: 'scene', keyPath: '#videoPlayer.position' },
        duration: { base: 'scene', keyPath: '#videoPlayer.duration' }
      }
    });
    const state = String(values.results.state?.value ?? '').toLowerCase();
    if (state === 'error') throw new Error(`Playback failed while loading Season ${season} Episode ${episode}.`);
    return values.results.playerCount?.value === 1
      && Number(values.results.season?.value) === season
      && Number(values.results.episode?.value) === episode
      && state === 'playing'
      ? {
          itemId: values.results.itemId?.value,
          season,
          episode,
          state,
          position: Number(values.results.position?.value),
          duration: Number(values.results.duration?.value)
        }
      : false;
  }, description, 120000);
}

describe('Starfin TV episode playback', function () {
  afterEach(async function () {
    await returnToHome();
  });

  it('plays the configured episode through the 20-second checkpoint', async function () {
    const environment = await ensureAuthenticated();
    const episode = await openConfiguredEpisode(environment);

    await runWithPlaybackCleanup(environment, async markStopped => {
      const initialSnapshot = await startEpisodePlayback(environment, episode);
      const checkpoints = await verifyPlaybackCheckpoints(environment, initialSnapshot);
      addEvidenceMetadata(this, { playback: { initial: initialSnapshot, checkpoints } });

      await stopPlayback(environment, episode);
      markStopped();
    });
  });

  it('updates the finish time while paused and stops its timer when hidden', async function () {
    this.timeout(150000);
    const environment = await ensureAuthenticated();
    const episode = await openConfiguredEpisode(environment);
    const read = async keyPath => (await environment.odc.getValue({ base: 'scene', keyPath })).value;
    const showControls = async () => {
      if (await read('#playbackControls.visible') !== true) await environment.ecp.sendKeypress(environment.ecp.Key.Up);
      await waitFor(async () => await read('#playbackControls.visible') === true, 'playback controls to open');
      // Keep the controls visible long enough to observe a real minute change.
      await environment.odc.setValue({ base: 'scene', keyPath: '#controlsHideTimer.control', value: 'stop' });
    };

    await runWithPlaybackCleanup(environment, async markStopped => {
      await startEpisodePlayback(environment, episode);
      await showControls();
      const playingText = await read('#finishTimeLabel.text');
      assert.match(playingText, /^Ends at (?:[1-9]|1[0-2]):[0-5][0-9] [AP]M$/);
      assert.equal(await read('#finishTimeTimer.control'), 'start');
      await captureEvidence(this, 'finish-time-playing');

      await environment.ecp.sendKeypress(environment.ecp.Key.Back);
      await waitFor(async () => await read('#playbackControls.visible') === false, 'controls to hide');
      assert.equal(await read('#finishTimeTimer.control'), 'stop');

      await environment.ecp.sendKeypress(environment.ecp.Key.Play);
      await waitForPlayerState(environment, 'paused', 'playback to pause for finish-time verification');
      await showControls();
      const pausedText = await read('#finishTimeLabel.text');
      const pausedClock = /^Ends at ([1-9]|1[0-2]):([0-5][0-9]) ([AP]M)$/.exec(pausedText);
      assert.ok(pausedClock, `Unexpected paused finish time: ${pausedText}`);
      const pausedMinutes = (Number(pausedClock[1]) % 12 + (pausedClock[3] === 'PM' ? 12 : 0)) * 60 + Number(pausedClock[2]);
      // Wrap at midnight so the assertion also handles noon and day rollover.
      const nextMinute = (pausedMinutes + 1) % 1440;
      const expectedText = `Ends at ${Math.floor(nextMinute / 60) % 12 || 12}:${String(nextMinute % 60).padStart(2, '0')} ${nextMinute < 720 ? 'AM' : 'PM'}`;
      const updatedText = await waitFor(async () => {
        const text = await read('#finishTimeLabel.text');
        return text !== pausedText ? text : false;
      }, 'paused finish time to advance to the next displayed minute', 65000);
      assert.equal(updatedText, expectedText, 'Paused finish time should advance exactly one minute.');
      assert.equal((await readPlaybackSnapshot(environment, undefined)).state, 'paused');
      assert.equal(await environment.odc.hasFocus({ base: 'scene', keyPath: '#playPauseButton' }), true);
      await captureEvidence(this, 'finish-time-paused');

      await environment.ecp.sendKeypress(environment.ecp.Key.Back);
      await waitFor(async () => await read('#playbackControls.visible') === false, 'paused controls to hide');
      assert.equal(await read('#finishTimeTimer.control'), 'stop');
      await showControls();
      assert.equal(await read('#finishTimeTimer.control'), 'start');
      addEvidenceMetadata(this, { finishTime: { playingText, pausedText, updatedText } });
      await stopPlayback(environment, episode);
      markStopped();
    });
  });

  it('stops the finish-time timer when playback controls naturally auto-hide', async function () {
    const environment = await ensureAuthenticated();
    const episode = await openConfiguredEpisode(environment);
    const read = async keyPath => (await environment.odc.getValue({ base: 'scene', keyPath })).value;

    await runWithPlaybackCleanup(environment, async markStopped => {
      await startEpisodePlayback(environment, episode);
      await environment.ecp.sendKeypress(environment.ecp.Key.Up);
      await waitFor(async () => await read('#playbackControls.visible') === true, 'playback controls to open');
      assert.equal(await read('#controlsHideTimer.control'), 'start');
      assert.equal(await read('#finishTimeTimer.control'), 'start');

      // Let the normal five-second timeout expire without keys or timer overrides.
      await waitFor(async () => await read('#playbackControls.visible') === false, 'playback controls to auto-hide', 15000);
      assert.equal(await read('#finishTimeTimer.control'), 'stop');
      assert.equal((await readPlaybackSnapshot(environment, undefined)).state, 'playing');
      await captureEvidence(this, 'finish-time-auto-hidden');

      await stopPlayback(environment, episode);
      markStopped();
    });
  });

  it('shows the remote seek step and clears it on cancel and confirm', async function () {
    this.timeout(150000);
    const environment = await ensureAuthenticated();
    const episode = await openConfiguredEpisode(environment);
    const read = async keyPath => (await environment.odc.getValue({ base: 'scene', keyPath })).value;
    const waitForStep = expected => waitFor(async () => {
      const values = await environment.odc.getValues({
        requests: {
          visible: { base: 'scene', keyPath: '#seekStepLabel.visible' },
          text: { base: 'scene', keyPath: '#seekStepLabel.text' }
        }
      });
      return values.results.visible?.value === (expected !== '') && values.results.text?.value === expected;
    }, expected ? `the seek step to show ${expected}` : 'the seek step to clear');

    await runWithPlaybackCleanup(environment, async markStopped => {
      await startEpisodePlayback(environment, episode);
      await waitFor(async () => await read('#playbackControls.visible') === false, 'playback controls to be hidden');

      await environment.ecp.sendKeypress(environment.ecp.Key.Forward);
      await waitForStep('FFx1');
      assert.equal(await read('#playbackControls.visible'), true);

      await environment.ecp.sendKeypress(environment.ecp.Key.Forward);
      await waitForStep('FFx2');
      await captureEvidence(this, 'fast-forward-step');

      await environment.ecp.sendKeypress(environment.ecp.Key.Back);
      await waitForStep('');
      await waitFor(async () => await read('#playbackControls.visible') === false, 'playback controls to hide after cancel');

      await environment.ecp.sendKeypress(environment.ecp.Key.Rewind);
      await waitForStep('RWx1');

      await environment.ecp.sendKeypress(environment.ecp.Key.Ok);
      await waitForStep('');
      assert.equal(await read('#playbackControls.isSeeking'), false);

      await stopPlayback(environment, episode, { verifyProgress: false });
      markStopped();
    });
  });

  it('replays ten seconds of the configured episode while playing', async function () {
    this.timeout(150000);
    const environment = await ensureAuthenticated();
    const episode = await openConfiguredEpisode(environment);

    await runWithPlaybackCleanup(environment, async markStopped => {
      const initial = await startEpisodePlayback(environment, episode);
      assert.ok(initial.duration > 90, 'The configured episode must allow a replay away from either endpoint.');
      await environment.odc.setValue({ base: 'scene', keyPath: '#videoPlayer.seek', value: 60 });
      const before = await waitFor(async () => {
        const snapshot = await readPlaybackSnapshot(environment, undefined);
        return snapshot.state === 'playing' && snapshot.position >= 55 && snapshot.position <= 65 ? snapshot : false;
      }, 'episode playback to settle near the replay setup position', 30000);

      await environment.ecp.sendKeypress(environment.ecp.Key.Replay);
      const expectedPosition = before.position - 10;
      // Capture the first backward landing so an excessive rewind cannot play forward into the expected window.
      const after = await waitFor(async () => {
        const snapshot = await readPlaybackSnapshot(environment, undefined);
        return snapshot.playerCount === 1 && snapshot.state === 'playing'
          && snapshot.position < before.position - 3 ? snapshot : false;
      }, 'Instant Replay to move playing video backward', 30000);
      addEvidenceMetadata(this, { instantReplay: { before, expectedPosition, after } });
      // Allow sync-frame seeking and playback advancement while sampling.
      assert.ok(Math.abs(after.position - expectedPosition) <= 5,
        `Replay must land near ${expectedPosition} seconds; first backward position was ${after.position}.`);
      const itemId = await environment.odc.getValue({ base: 'scene', keyPath: '#playbackController.0.playRequest.itemId' });
      assert.equal(itemId.value, episode.Id, 'Replay must retain the selected episode.');

      await stopPlayback(environment, episode);
      markStopped();
    });
  });

  it('pauses and resumes the configured episode', async function () {
    const environment = await ensureAuthenticated();
    const episode = await openConfiguredEpisode(environment);

    await runWithPlaybackCleanup(environment, async markStopped => {
      const started = await startEpisodePlayback(environment, episode);
      await waitFor(async () => {
        const snapshot = await readPlaybackSnapshot(environment, undefined);
        return snapshot.state === 'playing' && snapshot.position > started.position + 2 ? snapshot : false;
      }, 'playback position to advance before pausing', 15000);

      await environment.ecp.sendKeypress(environment.ecp.Key.Play);
      const paused = await waitForPlayerState(environment, 'paused', 'the configured episode to pause');
      await new Promise(resolve => setTimeout(resolve, 3000));
      const stillPaused = await readPlaybackSnapshot(environment, undefined);
      assert.equal(stillPaused.state, 'paused', 'Playback should remain paused.');
      assert.ok(
        Math.abs(stillPaused.position - paused.position) <= 1,
        `Paused position should remain stable; before=${paused.position}, after=${stillPaused.position}.`
      );

      await environment.ecp.sendKeypress(environment.ecp.Key.Play);
      const resumed = await waitForPlayerState(environment, 'playing', 'the configured episode to resume');
      const advanced = await waitFor(async () => {
        const snapshot = await readPlaybackSnapshot(environment, undefined);
        return snapshot.state === 'playing' && snapshot.position > resumed.position + 2 ? snapshot : false;
      }, 'resumed playback position to advance', 15000);
      addEvidenceMetadata(this, { pauseResume: { paused, stillPaused, resumed, advanced } });

      await stopPlayback(environment, episode);
      markStopped();
    });
  });

  it('plays the next episode and returns to the previous episode', async function () {
    const environment = await ensureAuthenticated();
    const episode = await openConfiguredEpisode(environment);
    const expected = environment.tvSeriesSmokeTest.testEpisode;

    await runWithPlaybackCleanup(environment, async markStopped => {
      await startEpisodePlayback(environment, episode);
      await waitFor(async () => {
        const response = await environment.odc.getValue({ base: 'scene', keyPath: '#playbackControls.skipForwardEnabled' });
        return response.value === true;
      }, 'the next-episode playback control to become available', 30000);

      await environment.odc.setValue({
        base: 'scene',
        keyPath: '#playbackControls.skipForwardPressed',
        value: true
      });
      const nextEpisode = await waitForEpisodePlayback(
        environment,
        expected.season,
        expected.episode + 1,
        'the next episode to start playing'
      );

      await environment.odc.setValue({
        base: 'scene',
        keyPath: '#playbackControls.skipBackPressed',
        value: true
      });
      const previousEpisode = await waitForEpisodePlayback(
        environment,
        expected.season,
        expected.episode,
        'the previous episode to start playing'
      );
      assert.equal(previousEpisode.itemId, episode.Id, 'Previous should return to the originally configured episode.');
      addEvidenceMetadata(this, { episodeNavigation: { nextEpisode, previousEpisode } });

      await stopPlayback(environment, episode, { verifyProgress: false });
      markStopped();
    });
  });
});
