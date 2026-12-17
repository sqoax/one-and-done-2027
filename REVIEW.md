# How to review a pick

Start with the commit ID shared with the league. Save that ID and your own copy of the files. A branch can move. A green test run only means that the tests in that commit passed.

## Follow one entry

| Question | Where to look | What to check |
| --- | --- | --- |
| Who chooses the time? | [rules.js](src/rules.js), [chain.js](src/chain.js) | The client computes an absolute five-minute slot, cutoff and round from the pinned chain parameters. Compare them to [Quicknet chain info](https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/info). Inspect the clock check in the client. |
| Where does the name go? | [app.js](src/app.js), [golfer list](src/golfers.json), [seal.js](src/seal.js) | Follow the search field through the submit handler. The name is used locally. The context, name and 16 random bytes are padded to 256 bytes and encrypted with tlock-js. The digest covers the randomized ciphertext and context. Check dependencies as well as application code. |
| What does the API receive? | [app.js](src/app.js), [worker.js](src/worker.js) | The options request contains slot, member, revision and digest. The passkey challenge binds a nonce to the digest. The pick request contains a challenge reference, WebAuthn response and ciphertext. The Worker checks origin, credential, time, revision and envelope. |
| What persists? | [worker.js](src/worker.js), [Wrangler config](wrangler.jsonc) | A SQLite Durable Object retains enrollment data, challenge state, all encrypted revisions, authorization proofs, receipts and signed closing lists. The browser remembers a member ID and signed receipts. The roster maps IDs to publicly used first names. Identities, activity and timing are visible. |
| What opens it? | [seal.js](src/seal.js), [review.js](src/review.js) | Inspect the pinned BLS key, chain, round and enabled verification. Check that the recovered context matches the event, player and revision. The P-256 receipt key signs records. It cannot derive the future drand signature. |

The timelock depends on [drand's assumptions](https://docs.drand.love/docs/timelock-encryption/), the cryptography, the actual browser and the code it executes. A threshold of compromised operators could release a signature early. An outage can delay or prevent opening. A device, extension or modified site could leak a choice before encryption. The test suite cannot prove these risks absent.

## Reproduce the checks

Use the commands in the [README](README.md). There are two separate practice installations with different public receipt keys.

**Simulated league.** [The fixture](review/fixture) holds the ten latest submissions and a signed list for practice slot 5991760. The [browser rehearsal](test/practice.js) selected golfers by list position, with second submissions for p01, p05 and p10. [The replay](test/review.test.js) checks those outcomes against Quicknet round 34908307. Independently compare the saved beacon to the [public round](https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/34908307). The record contains no original player assertions and cannot independently establish who enrolled or when a list was created. The full browser rehearsal is a separate [optional live test](PRACTICE.md#verification).

**Phone trial.** [The snapshot](review/trial) includes the temporary gateway, trial HTML, public key, Worker and configuration. The temporary origin is redacted in the Worker and configuration. This was a local Worker behind a temporary tunnel. The gateway used a private QR session and supplied a preassigned test invitation. The gateway is included for inspection only. No session, invite, credential database or private signing key is distributed. The local version has a separate sample archive with fictional picks and earnings. The phone trial had no archive.

[The reproduction script](scripts/reproduce.js) rebuilds the browser bundle from source with the trial's public key. It checks the other five assets and the gateway's embedded responses against [recorded SHA-256 hashes](review/trial/hashes.json). The hashes came from one HTTPS sample fetched during the trial. They were recorded by the project operator and are neither independent evidence of delivery nor a record of every phone session. The temporary trial can expire without affecting the offline checks.

## Check a browser independently

1. In a clean browser profile, open the independently agreed address directly. Record network requests from before the first navigation. Review redirects, frames, service workers, cache behavior, response headers, inline scripts, third-party requests and any unexpected files. Use simulated picks only.
2. For the original trial format, save the decoded response bodies unchanged in a private directory. Save the first response to / as gate.html and the authenticated response to / as index.html. Also save enter.js, bundle.js, style.css and course.svg. Avoid the browser's rewritten “Save Page” HTML. Keep cookies, QR links and network logs private.
3. Run `npm run compare -- /path/to/saved-files` against this exact commit. It checks those six bodies only. A later release needs its own independently recorded hashes. A fresh local installation has a different key and will produce a different bundle.
4. Type a distinctive golfer, wait, submit and revise. Inspect requests during typing and submission, including URLs, headers and bodies. Verify no golfer-specific search, analytics or plaintext pick leaves the page. Compare the request fields with the table above. Seeing no readable name alone cannot exclude covert transmission.
5. Save a receipt. Compare its digest to the signed list for that player and revision. Verify the list using a separately retained public key. After release, compare the decrypted golfer to the original choice. Old ciphertexts, including replaced picks, can also open after their round.

## Before real play

These are outstanding requirements for the league, not claims about this trial.

- Have a trusted party independent of the commissioner build a pinned commit and compare its outputs. Publish the release hashes, exact origin, roster, verification key and approved deadlines to the league through an independent channel. Do not load live code from a moving GitHub branch.
- Check who can change the hosting account, DNS, Worker, redirects, build pipeline, tokens, signing keys and recovery accounts. The commissioner must have no unilateral path to change the client or redirect players. Review the custodian's own powers and require independent approval for changes. Players should bookmark the agreed address instead of entering through a commissioner-controlled page.
- Replace the practice slot logic with the approved calendar in both client and Worker. Verify each UTC cutoff and future Quicknet round, including daylight saving changes. [The calendar compiler](src/calendar.js) currently only previews a sample. Schedule edits cannot retarget existing ciphertext.
- Witness player enrollment, account recovery and changes. Store an independently timestamped copy of the signed list and ciphertexts before the beacon. Check every player's saved receipt. A signer can omit entries, sign conflicting lists or assert a false time. A signature alone cannot prevent that.
- Agree in advance how to handle missing records, invalid golfers, repeat picks, cancellations and late beacons. There is no early-opening recovery key.
