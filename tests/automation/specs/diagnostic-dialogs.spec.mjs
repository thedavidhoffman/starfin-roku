import assert from 'node:assert/strict';
import { ensureAuthenticated } from '../support/authentication.mjs';
import { waitFor } from '../support/lifecycle.mjs';

describe('System menu diagnostics', function () {
  let environment;
  const value = async keyPath => (await environment.odc.getValue({ base: 'scene', keyPath })).value;

  before(async function () {
    environment = await ensureAuthenticated();
    await waitFor(async () => await value('#homePage.ready') === true, 'Home ready', 45000);
  });

  for (const [label, dialog, offset] of [
    ['System Info', 'SystemInformationDialog', 1],
    ['App Log', 'LogDialog', 2]
  ]) {
    it('opens ' + label + ' on the primary overlay host', async function () {
      const { odc, ecp } = environment;
      assert.equal(await value('#header.visible'), true);
      await odc.callFunc({ base: 'scene', keyPath: '#header', funcName: 'focusSystemMenuButton' });
      await ecp.sendKeypress(ecp.Key.Ok);
      await waitFor(async () => await value('#systemDropdownMenu.isOpen') === true
        && await odc.isInFocusChain({ base: 'scene', keyPath: '#systemDropdownMenu' }), 'System menu focused');

      for (let index = 0; index < offset; index++) await ecp.sendKeypress(ecp.Key.Down);
      await ecp.sendKeypress(ecp.Key.Ok);
      await waitFor(async () => await value('#overlayHost.0.subtype()') === dialog, label + ' opened');
      assert.equal(await value('#systemDropdownMenu.isOpen'), false);

      await ecp.sendKeypress(ecp.Key.Back);
      await waitFor(async () => await value('#overlayHost.getChildCount()') === 0, label + ' dismissed');
    });
  }
});
