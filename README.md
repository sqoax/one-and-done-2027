# One & Done • Can the commissioner see my pick?

**Practice build for public review.** The browser encrypts the golfer before it sends a pick. Someone with a copy of the database and the receipt signing key should be unable to open that encrypted pick early, assuming the reviewed client, a secure device and an honest threshold of drand operators.

**There is still a way to cheat if the commissioner controls the website.** A website owner could deliver different code to one phone and copy the name before encryption. Publishing code here lets people inspect it. It cannot prove what every player ran. This practice setup is still operator-controlled. Do not use it for real competition.

## Inspect the 2027 Cloudflare build

[View the server code](src/worker.js) · [Check the Cloudflare settings](review/wrangler.json) · [See builds and deployment records](https://github.com/sqoax/one-and-done-2027/actions/workflows/review.yml)

Each review build lists the files and fingerprints for that commit. The [Cloudflare guide](CLOUDFLARE.md) shows how to check a package and tell whether a deployment ran. The current league site runs separately.

## What happens when you pick a golfer?

1. Your phone looks up the golfer locally and seals the choice for a particular future [drand Quicknet round](https://docs.drand.love/docs/timelock-encryption/). The encrypted block has the same size for short and long names.
2. Your passkey authorizes the submission. The server sees your player ID, submission time, revision and encrypted entry. It signs a receipt that you can save.
3. When entries close, the server signs a list of the latest picks. After Quicknet publishes the matching signature, anyone with the encrypted picks can open them. Changing the server clock or editing a date in the database cannot generate that signature.

Practice rounds last five minutes. Submissions close 30 seconds before the next round starts. Reveal is scheduled 15 seconds after close. The [example season calendar](calendar.example.json) is a preview only.

## Check the evidence yourself

Use the exact commit you were given. Inspect the [review guide](REVIEW.md), [scripts](scripts) and [dependency lockfile](package-lock.json) before running code in an isolated checkout. With Node.js 24 and npm, run

```sh
git rev-parse HEAD
npm ci --ignore-scripts --no-audit --no-fund
npm run review
```

The review runs offline after dependency installation. It needs no Cloudflare account, private keys, invitation codes or player data.

- Rebuild the phone trial and compare six files to a recorded HTTPS sample.
- Verify ten simulated players' receipts and the signed final list. Open the picks with a real [published Quicknet signature](https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/34908307).
- Check that the verifier rejects changed picks, a missing entry from the signed list, forged data and an earlier beacon even when the clock is advanced.

[Run the local app](PRACTICE.md) · [Trace the code and check delivery](REVIEW.md) · [Automated checks](.github/workflows/review.yml)

## What must change before real play?

An independent custodian must control the exact submission address, hosting, releases and account recovery. Players should open that address directly. Freeze the real schedule and verification keys in the reviewed release, and have an independent witness retain the final list before reveal. [The launch checklist](REVIEW.md#before-real-play) explains how to check those claims. No production deployment is included.
