import assert from 'node:assert/strict';
import { ensureAuthenticated, relaunchAuthenticatedStarfin } from '../support/authentication.mjs';
import { startHomeRefreshFixture } from '../support/home-refresh-fixture.mjs';
import { relaunchStarfin, waitFor } from '../support/lifecycle.mjs';
import { focusHomeItem, press, value } from '../support/remote-keys.mjs';

describe('Artwork overview remote navigation', function () {
  this.timeout(180000);

  async function withArtworkOverview(workflow) {
    const env = await ensureAuthenticated();
    const movie = { Id: 'artwork-movie', Name: 'Artwork movie', Type: 'Movie', ImageTags: { Primary: 'original-poster' } };
    const artwork = ['Primary', 'Logo', 'Thumb', 'Backdrop'].map(ImageType => ({ ImageType, Width: 600, Height: 400, ImageTag: movie.ImageTags[ImageType] }));
    Object.assign(artwork[3], { ImageIndex: 0, ImageTag: "original-backdrop" });
    const fixture = await startHomeRefreshFixture(env.selectedDevice.host, movie, [movie], { artwork, posterCount: 23 });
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
      const homeFocus = await focusHomeItem(env, 'latest:fixture-movies', movie.Id);
      await press(env, 'Option');
      const menu = '#overlayHost.0';
      const focused = keyPath => env.odc.hasFocus({ base: 'scene', keyPath });
      await waitFor(() => focused(menu + '.#content.0.#actionCards.0'), 'first media action');
      const index = (await value(env, menu + '.options')).findIndex(action => action.key === 'ManageArtwork');
      assert.ok(index >= 0);
      for (let i = 0; i < index; i++) await press(env, 'Down');
      await press(env, 'Ok');

      const tile = '#confirmationOverlayHost.0.#content.0.#viewport.';
      await waitFor(() => focused(tile + '0.0'), 'initial poster focus');
      await workflow({ env, focused, tile, menu, index, fixture, movie, homeFocus });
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
      await press(env, 'Ok');
      await waitFor(async () => await focused(tile + '2.0') && (await value(env, tile + '2.0.#assetImage.uri')).includes('added-backdrop'), 'moved backdrop in first position');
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
