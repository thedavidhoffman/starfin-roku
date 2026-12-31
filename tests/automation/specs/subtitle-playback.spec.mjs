import { latestPlaybackInfo } from '../support/playback-info.mjs';
import assert from 'node:assert/strict';
import { ensureAuthenticated, relaunchAuthenticatedStarfin } from '../support/authentication.mjs';
import { waitFor } from '../support/lifecycle.mjs';
import { openOptions, closeOptions } from '../support/media-options.mjs';
import { getItem, press, value, waitForVideo } from '../support/remote-keys.mjs';
import { getAccountKey, readSetting } from '../support/settings.mjs';
import { stopPlaybackForCleanup } from '../support/tv-series.mjs';
import { snapshotWatchItem, watchApi } from '../support/watch-browse.mjs';

const movieTitle = 'The Super Mario Galaxy Movie';
const burnInKey = 'subtitle-burn-in-mode';

async function focusListTitle(environment, list, title) {
  const count = await value(environment, list + '.content.getChildCount()');
  const labels = [];
  for (let index = 0; index < count; index++) {
    labels.push(await value(environment, list + '.content.' + index + '.title'));
  }
  const target = labels.indexOf(title);
  assert.ok(target >= 0, `Expected ${title} in ${list}.`);
  const focused = await value(environment, list + '.itemFocused');
  assert.ok(Number.isInteger(focused) && focused >= 0 && focused < count);
  const direction = target < focused ? 'Up' : 'Down';
  for (let step = 0; step < Math.abs(target - focused); step++) await press(environment, direction);
  await waitFor(async () => await value(environment, list + '.itemFocused') === target, 'focus on ' + title);
}

async function selectSubtitle(environment, title) {
  await openOptions(environment, true);
  await focusListTitle(environment, '#categories', 'Subtitles');
  await press(environment, 'Right');
  await waitFor(() => environment.odc.hasFocus({ base: 'scene', keyPath: '#optionList' }), 'subtitle options focus');
  await focusListTitle(environment, '#optionList', title);
  await press(environment, 'Ok');
  await closeOptions(environment);
}

async function waitForExternalTrack(environment, movieId, stream) {
  await waitForVideo(environment, movieId);
  let nativeState;
  return waitFor(async () => {
    const { path: playbackInfo } = await latestPlaybackInfo(environment);
    const tracks = await value(environment, playbackInfo + '.externalSubtitleTracks');
    const selected = await value(environment, '#videoPlayer.subtitleTrack');
    const mode = await value(environment, '#videoPlayer.globalCaptionMode');
    const available = await value(environment, '#videoPlayer.availableSubtitleTracks');
    nativeState = { mode, descriptors: tracks?.length, available: available?.length, selected: Boolean(selected) };
    if (!Array.isArray(tracks)) return false;
    for (let index = 0; index < tracks.length; index++) {
      const descriptor = playbackInfo + '.externalSubtitleTracks.' + index;
      if (await value(environment, descriptor + '.index') !== stream.Index) continue;
      const url = await value(environment, descriptor + '.deliveryUrl');
      // Compare the entire URL, including its query, without printing signed track names.
      const selectedUrl = selected?.match(/https?:\/\/.*$/i)?.[0];
      nativeState.selectedMatches = selectedUrl === url;
      nativeState.expectedTrackAvailable = available?.some(track => {
        const name = track.TrackName ?? track.trackname ?? '';
        return Boolean(url && name.match(/https?:\/\/.*$/i)?.[0] === url);
      });
      if (url && nativeState.selectedMatches && mode === 'On') return url;
    }
    return false;
  }, 'native Roku selection of ' + stream.DisplayTitle, 60000).catch(error => {
    throw new Error(error.message + ' Native track state: ' + JSON.stringify(nativeState));
  });
}

describe('Starfin external subtitle playback', function () {
  let cleanup;
  afterEach(async function () {
    this.timeout(120000);
    if (cleanup) await cleanup();
  });

  it('switches the Mario movie from English to Canadian French and then Off', async function () {
    this.timeout(360000);
    const environment = await ensureAuthenticated();
    const { api } = await watchApi(environment);
    const results = await api('/Items', { Recursive: true, IncludeItemTypes: 'Movie', SearchTerm: movieTitle });
    const movies = results.Items.filter(item => item.Name === movieTitle);
    assert.equal(movies.length, 1, 'Expected one library movie named ' + movieTitle);
    const movie = await getItem(environment, movies[0].Id, 'Movie');
    const accountKey = await getAccountKey(environment);
    const section = 'STARFIN_ACCOUNT_' + accountKey;
    const originalMode = await readSetting(environment, accountKey, 'account', burnInKey);
    const history = await snapshotWatchItem(environment, movie);

    cleanup = async () => {
      try {
        await stopPlaybackForCleanup(environment);
      } finally {
        try {
          await environment.odc.writeRegistry({ values: { [section]: { [burnInKey]: originalMode ?? null } } });
        } finally {
          await relaunchAuthenticatedStarfin();
          // Jellyfin preserves an existing last-played date when a snapshot omits it.
          if (!movie.UserData.LastPlayedDate) await api(`/UserPlayedItems/${movie.Id}`, {}, undefined, 'DELETE');
          await history.restore();
        }
      }
    };

    if (movie.UserData.PlaybackPositionTicks > 0) {
      await api(`/UserItems/${movie.Id}/UserData`, {}, { ...movie.UserData, PlaybackPositionTicks: 0 });
    }
    await environment.odc.writeRegistry({ values: { [section]: { [burnInKey]: 'prefer-external' } } });
    await relaunchAuthenticatedStarfin();
    await environment.ecp.sendInput({ params: { contentId: movie.Id, mediaType: 'movie' } });
    await waitForVideo(environment, movie.Id);

    const { path: playbackInfo } = await latestPlaybackInfo(environment);
    const sourceId = await value(environment, playbackInfo + '.payload.MediaSources.0.Id');
    const source = movie.MediaSources.find(entry => entry.Id === sourceId);
    assert.ok(source, 'The negotiated movie version must exist in Jellyfin.');
    const subtitles = source.MediaStreams.filter(stream => stream.Type === 'Subtitle' && !stream.IsExternal);
    const english = subtitles.find(stream => /English/i.test(stream.DisplayTitle));
    const french = subtitles.find(stream => /Canadian/i.test(stream.DisplayTitle) && /French/i.test(stream.DisplayTitle));
    assert.ok(english && french, 'The movie needs embedded English and Canadian French tracks.');

    await selectSubtitle(environment, english.DisplayTitle);
    const englishUrl = await waitForExternalTrack(environment, movie.Id, english);
    await selectSubtitle(environment, french.DisplayTitle);
    const frenchUrl = await waitForExternalTrack(environment, movie.Id, french);
    assert.ok(englishUrl !== frenchUrl, 'The two languages must select distinct external tracks.');

    await selectSubtitle(environment, 'Off');
    await waitForVideo(environment, movie.Id);
    await waitFor(async () => await value(environment, '#videoPlayer.subtitleTrack') === ''
      && await value(environment, '#videoPlayer.globalCaptionMode') === 'Off', 'native captions to turn off');
  });
});
