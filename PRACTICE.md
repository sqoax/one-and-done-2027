# One & Done · Local practice build

This project runs on a single Mac. Its Cloudflare Worker and SQLite Durable Object run in Wrangler's local runtime. Nothing here is a live league deployment. The old site is independent and the original Worker is not required.

## First run from a clean checkout

Use Node.js 24 and npm. In this folder run:

```sh
npm ci --ignore-scripts
npm run setup
npm run invites
npm run dev
```

Open [http://localhost:8787](http://localhost:8787) in Safari or Chrome on the same computer. Use localhost exactly. Use Chrome or Safari with passkeys available and a device lock configured. Do not use real picks. Use a practice invitation once per name. Keep those codes private. Choose **Set up a passkey**, paste your own code and follow the device prompt. Returning users can choose **Use an existing passkey**. Switching players forgets the remembered name and leaves enrolled credentials intact. No invite or passkey is required to view the board.

- Five-minute rounds start on UTC multiples of five minutes. Entries close after 4 minutes 30 seconds. The target drand round comes 15 seconds later. Both times show in local time. The page attempts automatic decryption and offers recent rounds in the menu.
- Search from the 503-name practice field, choose one and approve. For a replacement, select again and approve. The latest accepted revision counts. Download **Save receipt** to keep a record. Any saved old revision can also be opened after its release.
- Use **Save records** after the final list is signed. The app checks an uploaded record against the server. A separate local verifier is created in `.private/Verify-Practice.html`. Save a copy with the board. It needs the network to get the public signature from drand, but works without the league server. Its pinned key must match the installation. A receipt alone cannot prove the final list.
- **Sample archive** uses fictional picks and earnings with a local golfer list and rankings. Standings, history and statistics are separate from practice. No spreadsheet is written to.
- Stop with Control-C. Running npm run dev again reuses local state. Keep .dev.vars, .private/, src/key.js and .wrangler/state together and private. Never put them in a public release. A fresh install makes different test keys and codes. Credentials from another installation cannot be used as proof here.

## Verification

Run `npm test` for schedule, padding, deadline and signature checks. Use `npm run calendar -- calendar.example.json` to preview the Wednesday 9 PM Eastern to UTC and Quicknet mapping. The example contains two fictional dates only. A compiled preview cannot change practice cutoffs.

For an end-to-end rehearsal use a fresh, disposable checkout, install dependencies and run `npx playwright install chromium`. Stop any other localhost:8787 server. In one terminal start `npm run test:server`. In a second terminal in the same directory run `DISPOSABLE_TEST=yes npm run practice` near the beginning of a five-minute cycle. This uses temporary Chromium passkeys for all ten members. The test consumes the disposable database's enrollment slots. Run a subsequent full test with a fresh test state. It waits for an actual public release. Browser and network timing can affect results.

## Design and remaining work

- src/rules.js pins the roster, practice slots, envelope format, receipt verification and signed closing list. src/chain.js pins Quicknet. src/seal.js pads to 256 bytes, encrypts on device and uses tlock-js to validate each public beacon before decryption.
- src/worker.js uses one SQLite Durable Object for this small league so identity, passkey counters and entry versions can commit atomically. The passkey challenge includes fresh randomness and the encrypted envelope digest. A one-use challenge prevents replay. The service signs receipts with its own P-256 key. The final manifest covers the latest entry for each roster slot. An alarm and a read fallback handle closing. Every write independently enforces the cutoff.
- Final lists are signed by the local service. This does not establish a trusted timestamp, outside custody or proof against a party controlling both code and keys. The operator can replace the client or signer. Real play needs a separately controlled, reviewed client and service, an independent copy of the final list, witnessed enrollment and a recovery policy.
- The project rejects non-local API origins. Do not deploy this configuration. Before launch, approve a fixed season file, map stable roster IDs, decide on invalid entries, ties, repeated golfers, cancellations and outages, and test on physical phones. A time lock cannot prove that a sealed pick is eligible. No commissioner override or plaintext fallback is included.
- A late drand round can delay decryption. A never-published round has no recovery key. Do not use practice picks to settle any league results.
