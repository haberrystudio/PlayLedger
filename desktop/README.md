# PlayLedger Counter for Windows

This branch packages the existing Next.js game-center pages, including center staff, center owner and center admin, in Electron. The build copies the center routes, root layout, fonts, styles and shared frontend code into an isolated build directory. It excludes the super-admin route tree. The desktop bridge accepts only center API paths. The normal web build is unchanged.

## Using the offline counter

Build once with the updated API and desktop code. In development, run npm run dev from the repository root. Close any previous Electron window first. Wait for Online · synced, then use Counter → Set offline PIN and choose 6–12 digits. A Windows user profile has one enrolled operator per API. Use Ctrl+Shift+L to lock. Signing out removes the PIN for that operator. A new online login is needed to change operators or renew expired cloud credentials.

After the first build, npm run counter from the root launches only the local app. The installed Windows app can open directly. The development API must run again for sync. Keep the original signing key and Windows profile. Do not copy credentials to other devices. Test with a dedicated development center. For a single center use one offline writer, since competing updates can require reconciliation.

F7 shows pending and failed operations. Reconnect and let the original counter sync before changing computers. Never re-enter a payment because its acknowledgement is missing. If access expires, sign in online with the same account. Authorization lasts through the subscription end, followed by up to 72 hours for resuming and finishing existing sessions only. Suspensions take effect on reconnect.

Counter → Back up local data writes a consistent SQLite snapshot next to the local database in counter.sqlite.backups. Automatic snapshots run every six hours while the app is open and before schema migration. Keep a separate protected copy for disaster recovery. These backups are bound to Windows secure storage. Never overwrite the active database or discard its WAL, pending events or keys during recovery. Use an isolated copy on the original Windows profile and reconcile pending payments before any restore.

Local reporting covers available counter data only. Remote history, account administration, online payment verification, staff PIN overrides, linked-customer play and booking check-in require connectivity. Manual card and UPI entries record operator declarations only.

## Local development on Windows

Use Node 24 LTS and CMD in the repository root. You need the existing backend development environment (including a development DATABASE_URL) and a game-center account with a current subscription. The desktop additions use existing tables. Check for pending migrations against the development database before starting the backend. Do not give customers a database URL.

First setup

```bat
cd backend
npm ci
npm run build
cd ..\desktop
npm install
npm run keys
npm test
npm run api:dev
```

Leave that window running. In another CMD window, from the repository root

```bat
cd desktop
npm run dev
```

The initial build installs the frontend lockfile and builds Next.js, so internet is required. A native window opens. For subsequent launches use `npm start`. Rebuild with `npm run dev` after frontend or shared counter logic changes. No separate frontend server is needed. The API defaults to port 5000. Change the api origin in desktop/config.json if needed.

Generate keys only once. The development private signing key goes to %USERPROFILE%\playledger-counter.env. The local API script loads it. The desktop config gets only the public key. Keep the private file outside source control and application packages. If a previous online-only build generated a placeholder config, preserve any custom settings and rename the placeholder before first key generation. Never replace signing keys while unsynced work exists.

## Keyboard guide

Open a center as an admin or staff member. Use the toolbar below the header or press F1. The desktop build adds these controls only to the two counter screens. Leave text fields before using navigation keys.

| Key | Action |
| --- | --- |
| F1 | Open the keyboard guide |
| F2 | Search by station, type or customer. Move with Up and Down |
| Enter | Open the start form for the highlighted free station |
| Ctrl+Enter | Submit a valid start form |
| F7 | View pending actions and recent failed or completed sync attempts |
| F6 | Pause or resume the highlighted session in station search |
| F8 | Confirm ending the highlighted session and issuing a bill |
| F9 | Confirm the full cash amount on the open unpaid slip |
| F3 / F4 | Live floor / Bills |
| Esc | Close search, guide, start form or bill |
| Ctrl+P / Ctrl+R | Print / reload and check sync |

Click the sync status to retry without reloading. Connection recovery triggers a check and the counter also retries in the background. Leave the window open with the same operator and center. Both the Bills screen and the receipt support one full cash payment offline. Split or partial payments need a connection.

Run `npm test` for offline and recovery tests. After `npm run prepare:ui`, run `npm run test:keyboard` for the hidden Electron keyboard test. Packaging runs the keyboard test automatically. On the Windows GitHub runner the test suite also starts a temporary local PostgreSQL cluster, uses the real sync controller and checks the saved rows after an offline restart and duplicate payment replay.

## Counter operation

1. Log in online and open a center. Check the title for Online · synced. The Counter menu shows the device ID. An existing designated counter ID must match to allow offline use. Each venue has its own device record.
2. The encrypted SQLite snapshot and queue use the local Windows user's secure storage. The license is signed by the API, scoped to operator, venue and machine, and lasts at most seven days or until renewal, whichever is earlier. A valid local sign-in cookie is also required. A newly signed-in user needs an online session. Revocation is detected on reconnect. Current sessions can resume or stop for up to 24 hours after license expiry if the local session remains available.
3. For a test, stop the development API while keeping Electron open. Start a ready walk-in station, pause, resume, extend, stop, record cash and print with Ctrl+P or the receipt controls. Try a stock adjustment and cash expense. Check the pending count. Offline financial reports are partial estimates from the latest dashboard (up to 60 previous bills), cached expenses and local activity.
4. Restart the API and use Ctrl+R. The counter checks every 30 seconds while connected and retries after 5, 10, 20, 40, 80 and then 120 seconds while offline. Confirm exactly one session, bill, cash payment, stock movement and expense online. Retry after a simulated lost response and verify there is no duplicate. Verify suspension, logout, staff permissions and center changes separately.
5. A conflict stops ordered replay. Review the first rejected action against the cloud records, correct the underlying conflict where possible and request retry from Devices & Sync. There is no automatic overwrite or discard. Some conflicts require developer reconciliation. Keep the original machine and user profile until all entries are confirmed. Sign back in as the same user at the same venue to resume pending work.

Registration, subscription checkout, UPI and card verification, bookings with deposits, open item bills, group billing, transfers, refunds, product catalog edits, cross-center reports and administration require the API. Cash settlement offline covers a full unpaid slip. Eligible counter actions are journaled before submission. For other online writes, verify the outcome before retrying. There is no persistent WebSocket connection.

## Packaging

Run `npm run dist` under desktop to produce an x64 NSIS installer in desktop/dist. Development defaults target localhost. For a client build configure a deployed HTTPS API origin and the matching public key in config.json. Set DESKTOP_SIGNING_KEY on the server to the base64 of a PEM Ed25519 PKCS8 key. Follow the [staging runbook](../docs/rollout.md) for signing and rollback. Configure signerSha256, channel, an HTTPS generic update feed in the updates field and publish the versioned installer, blockmap and latest.yml from a signed release build. Blank updates disables update checks. Use a Windows signing certificate for distribution and test on a clean machine. The branch workflow tests an unsigned development build without production credentials.

## Implementation

Electron starts the bundled local Next.js server in a utility process. A random per-launch secret separates the loopback window and API bridge from other callers. The renderer has no Node access. The main process owns the SQLite store and API connection. There is no separate NestJS installation at a customer counter.

The shared counter module runs in both the local process and the cloud API. The server reconstructs each operation from authenticated, venue-scoped records, checks permissions and compares the expected state before writing. A serializable transaction persists the business changes and idempotency record together. Payment calculations use the same player-price parser and segment calculator as the website.
