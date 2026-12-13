# Quick Connect

Starfin supports Jellyfin Quick Connect as an alternative to entering a username
and password with a Roku remote. Pressing OK on the server field opens the server
picker. The user chooses a discovered server or **Enter server address manually**,
then selects **Quick Connect** and approves the displayed code from a Jellyfin client where
they are already signed in.

The Jellyfin user that approves the code is the account Starfin authenticates and
saves. Existing manual sign-in and saved-account behavior remain unchanged.

AuthController starts and cancels attempts through its QuickConnectController
child. The child initiates Quick Connect, polls every three seconds, and
exchanges the approved secret for credentials. It publishes progress for the
login page and sends a successful authentication response to AuthController.
AuthController commits the session through the same AuthStore path as password
login. Cancellation advances the child's generation identifier so a late
response from a canceled attempt cannot replace a password login.
Two bounded task slots track in-flight work explicitly; if both are occupied,
only the newest request is retained and dispatched when a slot becomes free.

The login page owns presentation only. Quick Connect appears beside Sign In in
an equal-width action row, with Saved Accounts occupying the full row below.
While Quick Connect is active it replaces
the credential form with the code, instructions, status, and a Cancel button.
Cancel or Back restores the form without clearing entered values. Secrets and
access tokens are never exposed through presentation state or logs.
