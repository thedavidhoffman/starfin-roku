import assert from 'node:assert/strict';
import { ensureAuthenticated, relaunchAuthenticatedStarfin } from '../support/authentication.mjs';
import { startHomeRefreshFixture } from '../support/home-refresh-fixture.mjs';
import { relaunchStarfin, waitFor } from '../support/lifecycle.mjs';
import { focusHomeItem, page, press, value } from '../support/remote-keys.mjs';

describe('Artwork overview remote navigation', function () {
  this.timeout(180000);

  function createTVItems() {
    const series = { Id: 'artwork-series', Type: 'Series', Name: 'Artwork series', ImageTags: { Primary: 'series-poster' } };
    const seasons = [1, 2].map(n => ({
      Id: 'artwork-season-' + n, SeriesId: series.Id, Type: 'Season', Name: 'Season ' + n,
      IndexNumber: n, SeriesName: series.Name, ImageTags: {}, CanDelete: true
    }));
    const episode = {
      Id: 'artwork-episode', Type: 'Episode', Name: 'Artwork episode', SeriesId: series.Id,
      SeriesName: series.Name, SeasonId: seasons[0].Id, ParentIndexNumber: 1, IndexNumber: 1,
      ImageTags: {}, CanDelete: true
    };
    return { series, seasons, episode };
  }

  async function focusTVCard(env, tv, target) {
    await press(env, 'Ok');
    const seasons = (await page(env, 'TVShow')) + '.#seasonsGrid';
    await waitFor(async () => await value(env, seasons + '.content.0.itemId') === tv.seasons[0].Id, 'season cards');
    const inFocus = keyPath => env.odc.isInFocusChain({ base: 'scene', keyPath });
    if (!(await inFocus(seasons))) await press(env, 'Down');
    await waitFor(() => inFocus(seasons), 'season grid focus');
    assert.equal(await value(env, seasons + '.itemFocused'), 0);
    if (target.Type === 'Season') return { control: seasons, poster: seasons + '.0.#poster.uri' };

    await press(env, 'Ok');
    const season = await page(env, 'TVSeason');
    const control = await waitFor(async () => {
      for (const id of ['episodesList', 'episodesGrid']) {
        const path = season + '.#' + id;
        if (await value(env, path + '.visible') && await value(env, path + '.content.getChildCount()') > 0) return path;
      }
      return false;
    }, 'episode cards');
    if (!(await inFocus(control))) await press(env, 'Down');
    await waitFor(() => inFocus(control), 'episode collection focus');
    const horizontal = control.endsWith('#episodesList');
    const currentCard = async () => {
      const index = horizontal ? (await value(env, control + '.rowItemFocused'))[1] : await value(env, control + '.itemFocused');
      return control + (horizontal ? '.content.0.' : '.content.') + index;
    };
    if (await value(env, (await currentCard()) + '.itemType') === 'Season') await press(env, 'Right');
    const card = await waitFor(async () => {
      const path = await currentCard();
      return await value(env, path + '.itemId') === target.Id && path;
    }, 'focused episode card');
    const index = card.split('.').at(-1);
    const rendered = horizontal ? control + '.0.items.' + index : control + '.' + index;
    return { control, poster: rendered + '.#episodePoster.#poster.uri' };
  }

  async function withArtworkOverview(workflow, { backdropCount = 1, tvType } = {}) {
    const env = await ensureAuthenticated();
    const tv = tvType && createTVItems();
    const backdrops = Array.from({ length: backdropCount }, (_, i) => ({
      ImageType: 'Backdrop', ImageIndex: i, ImageTag: i ? 'backdrop-' + (i + 1) : 'original-backdrop', Width: 1920, Height: 1080
    }));
    const movie = { Id: 'artwork-movie', Name: 'Artwork movie', Type: 'Movie', ImageTags: { Primary: 'original-poster' } };
    if (backdropCount > 1) movie.BackdropImageTags = backdrops.map(asset => asset.ImageTag);
    const target = tv ? (tvType === 'Season' ? tv.seasons[0] : tv.episode) : movie;
    const artwork = tv ? [] : [...['Primary', 'Logo', 'Thumb'].map(ImageType => ({
      ImageType, Width: 600, Height: 400, ImageTag: movie.ImageTags[ImageType]
    })), ...backdrops];
    const homeItem = tv ? tv.series : movie;
    const fixture = await startHomeRefreshFixture(env.selectedDevice.host, target, [homeItem], { artwork, posterCount: 23, tv });
    const accountKey = new URL(fixture.url).host + '/' + fixture.account.userId;
    const section = 'STARFIN_ACCOUNT_' + accountKey;
    let originalGlobals;
    try {
      const { values } = await env.odc.readRegistry();
      assert.ok(!Object.hasOwn(values, section));
      const globals = { 'select-account-at-startup': 'off', 'active-account-key': accountKey, server: fixture.url };
      originalGlobals = Object.fromEntries(Object.keys(globals).map(key => [key, values.STARFIN_ROKU?.[key] ?? null]));
      fixture.setHomePreferences({ homesection0: 'latestmedia' });
      await env.odc.writeRegistry({ values: { STARFIN_ROKU: globals, [section]: {
        server: fixture.url, 'user-id': fixture.account.userId, username: 'Artwork fixture', token: fixture.account.token
      } } });
      await relaunchStarfin(env);
      await waitFor(async () => await value(env, '#authController.authenticatedSession.server') === fixture.url
        && await value(env, '#homePage.ready'), 'fixture Home');
      const homeFocus = await focusHomeItem(env, tv ? 'latest:fixture-tv' : 'latest:fixture-movies', homeItem.Id);
      const tvCard = tv && await focusTVCard(env, tv, target);
      const menu = '#overlayHost.0';
      const focused = keyPath => env.odc.hasFocus({ base: 'scene', keyPath });
      const tile = '#confirmationOverlayHost.0.#content.0.#viewport.';
      const open = async () => {
        await press(env, 'Option');
        await waitFor(() => focused(menu + '.#content.0.#actionCards.0'), 'first media action');
        const index = (await value(env, menu + '.options')).findIndex(action => action.key === 'ManageArtwork');
        assert.ok(index >= 0);
        for (let i = 0; i < index; i++) await press(env, 'Down');
        await press(env, 'Ok');
        await waitFor(() => focused(tile + '0.0'), 'initial artwork focus');
        assert.equal(await value(env, '#confirmationOverlayHost.0.artworkRequest.server'), fixture.url);
        assert.equal(await value(env, '#confirmationOverlayHost.0.artworkRequest.itemId'), target.Id);
        return index;
      };
      const index = await open();
      await workflow({ env, focused, tile, menu, index, fixture, movie, homeFocus, tvCard, open });
    } finally {
      try {
        if (originalGlobals) {
          await env.odc.writeRegistry({ values: { STARFIN_ROKU: originalGlobals } });
          await env.odc.deleteRegistrySections({ sections: [section] });
          await relaunchAuthenticatedStarfin();
        }
      } finally {
        await fixture.close();
      }
    }
  }

  it('moves from the poster through other artwork types and back to Manage Artwork', async function () {
    await withArtworkOverview(async ({ env, focused, tile, menu, index }) => {
      for (const [key, position] of [['Right', '1.0'], ['Down', '1.1'], ['Right', '2.0'], ['Left', '1.0']]) {
        await press(env, key);
        await waitFor(() => focused(tile + position), 'artwork focus at ' + position);
      }
      await press(env, 'Back');
      await waitFor(() => focused(menu + '.#content.0.#actionCards.' + index), 'Manage Artwork return focus');
    });
  });

  const optionsContent = '#confirmationOverlayHost.0.#artworkOptionsHost.0.#content.0';
  const picker = '#confirmationOverlayHost.0.#content.0.#artworkPicker';
  const isSave = entry => entry.method === 'POST' && entry.path.endsWith('/remoteimages/download');

  it('adds a backdrop, moves it to the first position, and removes it', async function () {
    await withArtworkOverview(async ({ env, tile, movie, focused, fixture }) => {
      assert.equal(await value(env, '#confirmationOverlayHost.0.artworkRequest.server'), fixture.url);
      assert.equal(await value(env, '#confirmationOverlayHost.0.artworkRequest.itemId'), movie.Id);
      await press(env, 'Right');
      await press(env, 'Right');
      await press(env, 'Down');
      await waitFor(() => focused('#confirmationOverlayHost.0.#content.0.#addBackdrop'), 'Add Backdrop');
      await press(env, 'Ok');
      await waitFor(() => focused(picker + '.#grid.#choice-0.#preview'), 'first backdrop choice');
      await press(env, 'Ok');
      await waitFor(() => focused(tile + '2.2'), 'Add Backdrop below both images');
      await press(env, 'Up');
      await press(env, 'Option');
      await waitFor(() => focused(optionsContent + '.#moveUp'), 'move the last backdrop up');
      fixture.holdNextBackdropMove();
      await press(env, 'Ok');
      await waitFor(() => fixture.hasPending('backdropMove'), 'pending move request');
      await press(env, 'Ok');
      fixture.finishBackdropMove();
      await waitFor(async () => await focused(tile + '2.0') && (await value(env, tile + '2.0.#assetImage.uri')).includes('added-backdrop'), 'moved backdrop in first position');
      assert.equal(fixture.requests.filter(entry => entry.method === 'POST' && entry.path.endsWith('/index')).length, 1);
      await press(env, 'Option');
      await waitFor(() => focused(optionsContent + '.#moveDown'), 'first backdrop options');
      await press(env, 'Down');
      await press(env, 'Ok');
      await waitFor(() => focused(optionsContent + '.#cancelRemoval'), 'cancel focused');
      await press(env, 'Right');
      await press(env, 'Ok');
      await waitFor(async () => await focused(tile + '2.0') && (await value(env, tile + '2.0.#assetImage.uri')).includes('original-backdrop'), 'original backdrop retained');
    });
  });

  it('recovers the moved backdrop in Media Actions after the user dismisses the gallery', async function () {
    await withArtworkOverview(async ({ env, focused, tile, menu, index, fixture }) => {
      const header = menu + '.#content.0.#titleArtwork.uri';
      const manage = menu + '.#content.0.#actionCards.' + index;
      const headerTag = async () => new URL(await value(env, header)).searchParams.get('tag');
      assert.equal(await headerTag(), 'original-backdrop');
      for (const key of ['Right', 'Right', 'Down']) await press(env, key);
      await waitFor(() => focused(tile + '2.1'), 'second backdrop');
      await press(env, 'Option');
      await waitFor(() => focused(optionsContent + '.#moveUp'), 'move up');
      fixture.delayInventoryAfterMove();
      await press(env, 'Ok');
      await waitFor(() => fixture.hasPending('backdropInventory'), 'recovery read after committed move');

      await press(env, 'Back');
      await waitFor(() => focused(manage), 'Manage Artwork while retry is pending');
      assert.equal(await headerTag(), 'original-backdrop');
      fixture.releaseBackdropInventory();
      await waitFor(async () => await headerTag() === 'backdrop-2', 'recovered backdrop in header');
      assert.ok(await focused(manage));
      assert.equal(fixture.requests.filter(entry => entry.method === 'POST' && entry.path.endsWith('/index')).length, 1);
    }, { backdropCount: 2 });
  });

  it('advances four backdrops by whole cards and retraces the positions from Add Backdrop', async function () {
    await withArtworkOverview(async ({ env, focused, tile }) => {
      const column = tile + '2';
      const top = async node => (await value(env, node + '.translation'))[1];
      await press(env, 'Right');
      await press(env, 'Right');
      await waitFor(() => focused(column + '.0'), 'first backdrop');
      const height = await value(env, '#confirmationOverlayHost.0.#content.0.#viewport.clippingRect.height');
      assert.ok(await top(column + '.2') < height);
      assert.ok(await top(column + '.2') + await value(env, column + '.2.tileHeight') > height);
      let previous = 0;
      for (const row of [1, 2, 3, 4, 3, 2, 1, 0]) {
        await press(env, row > previous ? 'Down' : 'Up');
        const node = column + '.' + row;
        await waitFor(() => focused(node), 'focus on backdrop row ' + row);
        const offset = await top(column);
        assert.equal(offset + await top(column + '.' + Math.max(0, row - 1)), 0);
        const bottom = offset + await top(node) + await value(env, node + (row === 4 ? '.buttonHeight' : '.tileHeight'));
        assert.ok(bottom < height, 'focused row has space below it');
        previous = row;
      }
    }, { backdropCount: 4 });
  });

  async function selectFirstReplacement(env, focused, tile) {
    await press(env, 'Ok');
    await waitFor(() => focused(picker + '.#grid.#choice-0.#preview'), 'first provider image');
    await press(env, 'Ok');
    await waitFor(async () => await focused(tile + '0.0')
      && (await value(env, tile + '0.0.#assetImage.uri')).includes('tag=updated-poster'), 'installed replacement');
  }

  async function returnToTVCard(env, focused, menu, index, tvCard) {
    await press(env, 'Back');
    await waitFor(() => focused(menu + '.#content.0.#actionCards.' + index), 'return to Manage Artwork');
    const header = await value(env, menu + '.#content.0.#titleArtwork.uri');
    await press(env, 'Back');
    await waitFor(() => env.odc.isInFocusChain({ base: 'scene', keyPath: tvCard.control }), 'return to originating TV card');
    return header;
  }

  it('installs and removes a poster from the season card and restores its series fallback', async function () {
    await withArtworkOverview(async ({ env, focused, tile, menu, index, open, tvCard }) => {
      const cardUrl = () => value(env, tvCard.poster);
      const tag = uri => new URL(uri).searchParams.get('tag');
      assert.equal(tag(await value(env, menu + '.#content.0.#titleArtwork.uri')), 'series-poster');
      assert.ok((await value(env, tile + '0.0.#assetImage.uri')).includes('poster-placeholder'));

      await selectFirstReplacement(env, focused, tile);
      assert.equal(tag(await returnToTVCard(env, focused, menu, index, tvCard)), 'updated-poster');
      await waitFor(async () => tag(await cardUrl()) === 'updated-poster', 'installed poster on season card');

      const reopened = await open();
      await press(env, 'Option');
      await waitFor(() => focused(optionsContent + '.#removeOption'), 'season poster options');
      await press(env, 'Ok');
      await waitFor(() => focused(optionsContent + '.#cancelRemoval'), 'season poster confirmation');
      await press(env, 'Right');
      await waitFor(() => focused(optionsContent + '.#confirmRemoval'), 'confirm season poster removal');
      await press(env, 'Ok');
      await waitFor(async () => await focused(tile + '0.0')
        && (await value(env, tile + '0.0.#assetImage.uri')).includes('poster-placeholder'), 'empty season poster');
      assert.equal(tag(await returnToTVCard(env, focused, menu, reopened, tvCard)), 'series-poster');
      await waitFor(async () => tag(await cardUrl()) === 'series-poster', 'series fallback on season card');
    }, { tvType: 'Season' });
  });

  it('installs a still from the episode placeholder and refreshes the originating episode card', async function () {
    await withArtworkOverview(async ({ env, focused, tile, menu, index, tvCard }) => {
      assert.equal(await value(env, tile + '0.0.caption'), 'Episode still');
      assert.ok((await value(env, tile + '0.0.#assetImage.uri')).includes('thumbnail-placeholder'));

      await selectFirstReplacement(env, focused, tile);
      const header = await returnToTVCard(env, focused, menu, index, tvCard);
      const isEpisodeStill = uri => {
        const image = new URL(uri);
        return image.pathname.toLowerCase() === '/items/artwork-episode/images/primary' && image.searchParams.get('tag') === 'updated-poster';
      };
      assert.ok(isEpisodeStill(header));
      await waitFor(async () => isEpisodeStill(await value(env, tvCard.poster)), 'replacement still on episode card');
    }, { tvType: 'Episode' });
  });

  it('cancels poster browsing and returns to the same tile', async function () {
    await withArtworkOverview(async ({ env, focused, tile, fixture }) => {
      await press(env, 'Ok');
      await waitFor(() => focused(picker + '.#grid.#choice-0.#preview'), 'first alternative');
      await press(env, 'Right');
      await press(env, 'Back');
      await waitFor(() => focused(tile + '0.0'), 'retained poster tile');
      assert.equal(fixture.requests.filter(isSave).length, 0);
    });
  });

  it('cancels removal by default, then removes and replaces the poster from the same tile', async function () {
    await withArtworkOverview(async ({ env, focused, tile, fixture, movie, menu }) => {
      const deleted = () => fixture.requests.filter(entry => entry.method === 'DELETE');
      const confirmRemoval = async () => {
        await press(env, 'Option');
        await waitFor(() => focused(optionsContent + '.#removeOption'), 'poster options');
        await press(env, 'Ok');
        await waitFor(() => focused(optionsContent + '.#cancelRemoval'), 'Cancel focused by default');
      };
      await confirmRemoval();
      await press(env, 'Ok');
      await waitFor(() => focused(tile + '0.0'), 'poster focus after cancel');
      assert.equal(deleted().length, 0);

      await confirmRemoval();
      await press(env, 'Right');
      await waitFor(() => focused(optionsContent + '.#confirmRemoval'), 'explicit removal selection');
      assert.equal(await value(env, '#confirmationOverlayHost.0.artworkRequest.server'), fixture.url);
      assert.equal(await value(env, '#confirmationOverlayHost.0.artworkRequest.itemId'), movie.Id);
      await press(env, 'Ok');
      const placeholder = 'pkg:/images/media-card/poster-placeholder-252x378.png';
      await waitFor(async () => await focused(tile + '0.0') && await value(env, tile + '0.0.#assetImage.uri') === placeholder, 'focused placeholder');
      assert.deepEqual(deleted().map(entry => entry.path), ['/items/' + movie.Id + '/images/primary']);
      await waitFor(async () => await value(env, menu + '.#content.0.#titleArtwork.uri') === placeholder, 'underlying placeholder');

      await press(env, 'Ok');
      await waitFor(() => focused(picker + '.#grid.#choice-0.#preview'), 'picker from missing poster');
      await press(env, 'Ok');
      await waitFor(async () => await focused(tile + '0.0') && (await value(env, tile + '0.0.#assetImage.uri')).includes('updated-poster'), 'replacement poster');
    });
  });

  it('removes and replaces a thumbnail independently of the poster', async function () {
    await withArtworkOverview(async ({ env, focused, tile, fixture, movie, menu }) => {
      const deleted = () => fixture.requests.filter(entry => entry.method === 'DELETE');
      const confirmRemoval = async () => {
        await press(env, 'Option');
        await waitFor(() => focused(optionsContent + '.#removeOption'), 'thumbnail options');
        await press(env, 'Ok');
        await waitFor(() => focused(optionsContent + '.#cancelRemoval'), 'Cancel focused by default');
      };
      await press(env, 'Right');
      await press(env, 'Down');
      await waitFor(() => focused(tile + '1.1'), 'thumbnail focus');
      await confirmRemoval();
      await press(env, 'Ok');
      await waitFor(() => focused(tile + '1.1'), 'thumbnail focus after cancel');
      assert.equal(deleted().length, 0);

      await confirmRemoval();
      await press(env, 'Right');
      await waitFor(() => focused(optionsContent + '.#confirmRemoval'), 'explicit removal selection');
      assert.equal(await value(env, '#confirmationOverlayHost.0.artworkRequest.server'), fixture.url);
      assert.equal(await value(env, '#confirmationOverlayHost.0.artworkRequest.itemId'), movie.Id);
      await press(env, 'Ok');
      const placeholder = 'pkg:/images/media-card/thumbnail-placeholder-441x249.png';
      await waitFor(async () => await focused(tile + '1.1') && await value(env, tile + '1.1.#assetImage.uri') === placeholder, 'focused placeholder');
      assert.deepEqual(deleted().map(entry => entry.path), ['/items/' + movie.Id + '/images/thumb']);
      assert.ok((await value(env, tile + '0.0.#assetImage.uri')).includes('original-poster'));

      await press(env, 'Ok');
      await waitFor(() => focused(picker + '.#grid.#choice-0.#preview'), 'picker from missing thumbnail');
      await press(env, 'Ok');
      await waitFor(async () => await focused(tile + '1.1') && (await value(env, tile + '1.1.#assetImage.uri')).includes('updated-thumbnail'), 'replacement thumbnail');
      await waitFor(async () => (await value(env, menu + '.#content.0.#titleArtwork.uri')).includes('updated-thumbnail'), 'updated underlying header');
    });
  });

  it('removes a title logo and chooses a replacement from its placeholder', async function () {
    await withArtworkOverview(async ({ env, focused, tile, fixture, movie }) => {
      const logo = tile + '1.0';
      await press(env, 'Right');
      await waitFor(() => focused(logo), 'title logo');
      await press(env, 'Option');
      await waitFor(() => focused(optionsContent + '.#removeOption'), 'remove title logo');
      await press(env, 'Ok');
      await waitFor(() => focused(optionsContent + '.#cancelRemoval'), 'confirm logo removal');
      await press(env, 'Right');
      await press(env, 'Ok');
      await waitFor(async () => await focused(logo) && (await value(env, logo + '.#assetImage.uri')).includes('placeholder'), 'missing logo');
      assert.ok(fixture.requests.some(entry => entry.method === 'DELETE' && entry.path === '/items/' + movie.Id + '/images/logo'));

      await press(env, 'Ok');
      await waitFor(() => focused(picker + '.#grid.#choice-0.#preview'), 'title logo picker');
      await press(env, 'Ok');
      await waitFor(async () => await focused(logo) && (await value(env, logo + '.#assetImage.uri')).includes('updated-logo'), 'replacement title logo');
    });
  });

  it('prefetches at poster 16 and applies a poster from the second page', async function () {
    await withArtworkOverview(async ({ env, focused, tile, menu, index, fixture, movie, homeFocus }) => {
      const headerImage = menu + '.#content.0.#titleArtwork.uri';
      assert.equal(new URL(await value(env, headerImage)).searchParams.get('tag'), 'original-poster');
      await press(env, 'Ok');
      await waitFor(() => focused(picker + '.#grid.#choice-0.#preview'), 'first alternative');
      const pages = () => fixture.requests.filter(entry => entry.method === 'GET' && entry.path.endsWith('/remoteimages'));
      const choice = index => picker + '.#grid.#choice-' + index;
      const move = async (key, index) => {
        await press(env, key);
        await waitFor(() => focused(choice(index) + '.#preview'), 'focus on poster ' + (index + 1));
      };
      assert.equal(await value(env, choice(0) + '.#dimensions.text'), '1000 × 1500 px');
      await move('Down', 5);
      await move('Down', 10);
      assert.equal(pages().length, 1);
      await move('Down', 15);
      await waitFor(() => pages().length === 2, 'second poster page');
      for (let index = 16; index <= 19; index++) await move('Right', index);
      await move('Down', 22);
      assert.equal(await value(env, choice(22) + '.#dimensions.text'), '1022 × 1522 px');
      await move('Left', 21);
      await move('Left', 20);
      assert.equal(await value(env, choice(20) + '.#dimensions.text'), '1020 × 1520 px');
      const query = entry => new URLSearchParams(Object.entries(entry.query).map(([k, v]) => [k.toLowerCase(), v]));
      assert.deepEqual(pages().map(entry => [query(entry).get('startindex'), query(entry).get('limit')]), [['0', '20'], ['20', '20']]);
      assert.equal(await value(env, '#confirmationOverlayHost.0.artworkRequest.server'), fixture.url);
      assert.equal(await value(env, '#confirmationOverlayHost.0.artworkRequest.itemId'), movie.Id);
      await press(env, 'Ok');
      await waitFor(async () => await focused(tile + '0.0') && (await value(env, tile + '0.0.#assetImage.uri')).includes('updated-poster'), 'updated inventory and poster focus');
      await press(env, 'Back');
      await waitFor(() => focused(menu + '.#content.0.#actionCards.' + index), 'original artwork action');
      await waitFor(async () => new URL(await value(env, headerImage)).searchParams.get('tag') === 'updated-poster', 'refreshed underlying Media Actions poster');
      await press(env, 'Back');
      await waitFor(() => focused(homeFocus.control), 'original Home shelf');
      assert.deepEqual(await value(env, homeFocus.control + '.rowItemFocused'), homeFocus.position);
      const poster = homeFocus.control + '.0.items.' + homeFocus.position[1] + '.#presentation.#poster.uri';
      await waitFor(async () => new URL(await value(env, poster)).searchParams.get('tag') === 'updated-poster', 'refreshed Home card');
      const saves = fixture.requests.filter(isSave);
      assert.equal(saves.length, 1);
      assert.equal(query(saves[0]).get('imageurl'), fixture.url + '/poster-fixture/20?source=original&lang=en');
    });
  });
});
