import assert from 'node:assert/strict';
import { ensureAuthenticated, relaunchAuthenticatedStarfin } from '../support/authentication.mjs';
import { startHomeRefreshFixture } from '../support/home-refresh-fixture.mjs';
import { waitFor } from '../support/lifecycle.mjs';
import { focusHomeItem, press, set, value } from '../support/remote-keys.mjs';

describe('Title Options fixture deletion', function () {
  this.timeout(180000);
  const movie = { Id: 'delete-fixture-movie', Name: 'Delete fixture movie', Type: 'Movie', ImageTags: {} };
  const survivor = { ...movie, Id: 'surviving-fixture-movie', Name: 'Surviving movie' };
  const setting = 'show-delete-in-title-options';
  const options = '#overlayHost.0';
  const confirmation = '#confirmationOverlayHost.0';
  let env, fixture, originalSetting, originalHome;
  const focused = path => env.odc.hasFocus({ base: 'scene', keyPath: path });
  const deletes = () => fixture.requests.filter(request => request.method === 'DELETE');

  beforeEach(async function () {
    env = await ensureAuthenticated();
    const registry = await env.odc.readRegistry();
    originalSetting = registry.values.STARFIN_ROKU?.[setting] ?? null;
    await env.odc.writeRegistry({ values: { STARFIN_ROKU: { [setting]: 'on' } } });
    await relaunchAuthenticatedStarfin();
    originalHome = await value(env, '#homePage.loadRequest');
    fixture = await startHomeRefreshFixture(env.selectedDevice.host, movie, [movie, survivor]);
    const prefs = Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['homesection' + i, 'none']));
    fixture.setHomePreferences({ ...prefs, homesection0: 'latestmedia' });
    await set(env, '#homePage.loadRequest', { ...originalHome, server: fixture.url, token: 'fixture-only-token', homePreferences: { latestItemsExcludes: [] } });
    await env.odc.callFunc({ base: 'scene', keyPath: '#homePage', funcName: 'activate', funcParams: [true] });
    await waitFor(async () => await value(env, '#homePage.ready') && await value(env, '#shelvesGroup.0.rowContent.0.raw.Id') === movie.Id, 'fixture Home');
    await openConfirmation(movie);
  });

  async function openConfirmation(target, pendingOperationId) {
    await focusHomeItem(env, 'latest:fixture-movies', target.Id);
    await press(env, 'Option');
    await waitFor(async () => await value(env, options + '.subtype()') === 'MediaActionsDialog', 'Home title dialog');
    await waitFor(() => focused(options + '.#content.0.#actionCards.0'), 'title actions');
    const actions = await value(env, options + '.options');
    const index = actions.findIndex(action => action.key === 'DeleteItem');
    assert.ok(index >= 0);
    for (let i = 0; i < index; i++) await press(env, 'Down');
    await waitFor(() => focused(options + '.#content.0.#actionCards.' + index), 'Delete row');
    await press(env, 'Ok');
    if (pendingOperationId !== undefined) {
      await waitFor(async () => await value(env, confirmation + '.operationId') === pendingOperationId
        && await value(env, confirmation + '.#content.0.#pendingLabel.visible') === true, 'original deletion progress');
      assert.equal(await value(env, confirmation + '.#content.0.#deleteButton.visible'), false);
      return;
    }
    await waitFor(() => focused(confirmation + '.#content.0.#cancel'), 'confirmation on Cancel');
    // Never confirm unless the actual command is addressed to this fixture and synthetic item.
    assert.equal(await value(env, '#overlayHost.eventRaised.value.server'), fixture.url);
    assert.equal(await value(env, '#overlayHost.eventRaised.value.itemId'), target.Id);
    assert.equal(await value(env, confirmation + '.item.Id'), target.Id);
    await press(env, 'Right');
    await waitFor(() => focused(confirmation + '.#content.0.#deleteButton'), 'confirmation on Delete');
  }

  afterEach(async function () {
    try {
      if (originalHome) await set(env, '#homePage.loadRequest', originalHome);
      if (originalSetting !== undefined) await env.odc.writeRegistry({ values: { STARFIN_ROKU: { [setting]: originalSetting } } });
    } finally {
      if (fixture) await fixture.close();
      originalHome = originalSetting = fixture = undefined;
      await relaunchAuthenticatedStarfin();
    }
  });

  async function confirmWhileHeld() {
    await press(env, 'Ok');
    await waitFor(() => fixture.hasPending('/items/' + movie.Id), 'held fixture DELETE');
    await press(env, 'Ok');
    assert.equal(await value(env, confirmation + '.#content.0.#pendingLabel.visible'), true);
    assert.equal(deletes().length, 1);
  }

  it('looks up permission for the selected movie and cancels without deleting', async function () {
    const lookups = fixture.requests.filter(request => request.method === 'GET' && request.path === '/items'
      && (request.query.Fields ?? request.query.fields) === 'CanDelete');
    assert.equal(lookups.length, 1);
    assert.equal(lookups[0].query.Ids ?? lookups[0].query.ids, movie.Id);
    await press(env, 'Back');
    await waitFor(async () => await value(env, '#confirmationOverlayHost.getChildCount()') === 0
      && await focused(options + '.#content.0.#actionCards.2'), 'returned to Delete');
    assert.equal(deletes().length, 0);
  });

  it('sends one DELETE and refreshes Home once on success', async function () {
    const before = fixture.latestRequestCount;
    await confirmWhileHeld();
    fixture.finishDelete(204);
    await waitFor(async () => await value(env, '#confirmationOverlayHost.getChildCount()') === 0
      && await value(env, '#overlayHost.getChildCount()') === 0
      && await value(env, '#shelvesGroup.0.rowContent.0.raw.Id') === survivor.Id
      && await focused('#shelvesGroup.0.#items'), 'refreshed Home with surviving movie focused');
    assert.equal(fixture.latestRequestCount, before + 1);
    assert.equal(deletes().length, 1);
  });

  it('keeps focus on the header when a dismissed deletion finishes', async function () {
    await confirmWhileHeld();
    await press(env, 'Back');
    await waitFor(() => focused('#shelvesGroup.0.#items'), 'Home shelf after dismissal');
    await press(env, 'Up');
    const headerFocused = () => env.odc.isInFocusChain({ base: 'scene', keyPath: '#header' });
    await waitFor(headerFocused, 'header owns focus');
    fixture.finishDelete(204);
    await waitFor(async () => await value(env, '#homePage.ready')
      && await value(env, '#shelvesGroup.0.rowContent.0.raw.Id') === survivor.Id, 'Home refreshed behind header');
    assert.equal(await headerFocused(), true);
  });

  it('reattaches to the same deletion when reopening its confirmation', async function () {
    await confirmWhileHeld();
    const operationId = await value(env, confirmation + '.operationId');
    await press(env, 'Back');
    await waitFor(async () => await value(env, '#overlayHost.getChildCount()') === 0, 'returned to Home');
    await openConfirmation(movie, operationId);
    await press(env, 'Ok');
    assert.equal(deletes().length, 1);

    fixture.finishDelete(204);

    await waitFor(async () => await value(env, '#confirmationOverlayHost.getChildCount()') === 0
      && await value(env, '#shelvesGroup.0.rowContent.0.raw.Id') === survivor.Id, 'original deletion completed');
    assert.equal(deletes().length, 1);
  });

  it('lets a second movie finish deleting while the first request is pending', async function () {
    await confirmWhileHeld();
    await press(env, 'Back');
    await waitFor(async () => await value(env, '#overlayHost.getChildCount()') === 0, 'returned to Home');
    await openConfirmation(survivor);
    await press(env, 'Ok');
    await waitFor(() => fixture.hasPending('/items/' + survivor.Id), 'second fixture DELETE');
    fixture.finishDelete(204, survivor.Id);
    await waitFor(async () => await value(env, '#confirmationOverlayHost.getChildCount()') === 0
      && await value(env, '#shelvesGroup.0.rowContent.getChildCount()') === 1
      && await value(env, '#shelvesGroup.0.rowContent.0.raw.Id') === movie.Id, 'only first movie remains');

    assert.ok(fixture.hasPending('/items/' + movie.Id));
    const before = fixture.latestRequestCount;
    fixture.finishDelete(204, movie.Id);
    await waitFor(() => fixture.latestRequestCount > before, 'Home refreshed after first movie completed');
    assert.deepEqual(deletes().map(request => request.path), ['/items/' + movie.Id, '/items/' + survivor.Id]);
  });

  it('returns to Delete after a server failure without refreshing Home', async function () {
    const before = fixture.latestRequestCount;
    await confirmWhileHeld();
    fixture.finishDelete(500);
    await waitFor(async () => await value(env, '#messageOverlayHost.getChildCount()') === 1, 'failure acknowledgment');
    await press(env, 'Ok');
    await waitFor(() => focused(options + '.#content.0.#actionCards.2'), 'focus returned to Delete');
    assert.equal(await value(env, '#confirmationOverlayHost.getChildCount()'), 0);
    assert.equal(fixture.latestRequestCount, before);
    assert.equal(deletes().length, 1);
  });
});
