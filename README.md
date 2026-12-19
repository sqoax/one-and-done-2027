# One & Done 2027

## League transparency

This is the **2027 practice version**. You can see how the app handles picks, follow changes to the code, and check the results of each test run. The current league site runs separately.

[View test results](https://github.com/sqoax/one-and-done-2027/actions/workflows/review.yml) · [See what changed](https://github.com/sqoax/one-and-done-2027/commits/main/) · [Browse the code](src)

## How your pick works

1. **Choose a golfer.** The search runs on your device. When you submit, the app encrypts your pick before sending it to the server.
2. **Confirm and save.** Approve the pick with your passkey. Each accepted submission gets a signed receipt showing the time and revision number. Select **Save receipt** to keep a copy.
3. **Change your mind?** You can update your pick until entries close. Your latest accepted pick counts.
4. **See the results.** At the deadline, the app records the final list of entries. A public timing service called [drand](https://docs.drand.love/docs/timelock-encryption/) provides the signal that lets the app reveal the picks.

Practice rounds last five minutes. Entries close 30 seconds before the next round, and the reveal is scheduled for 15 seconds after entries close. The [sample calendar](calendar.example.json) shows how a season schedule would work.

## What the tests check

The practice league includes ten simulated players. Three changed their picks before the deadline. The tests check that the final board shows each player's latest selection and that the signed receipts match the entries. They also compare six files from a phone trial with copies rebuilt from the published code.

[Explore the practice round](review/fixture) · [Read the technical review guide](REVIEW.md) · [Try the app locally](PRACTICE.md)

## Cloudflare builds

Each review build lists the files GitHub prepared for that version. The [Cloudflare guide](CLOUDFLARE.md) explains how to compare those files and see whether a deployment ran.

[View the server code](src/worker.js) · [Check the Cloudflare settings](review/wrangler.json) · [See build records](https://github.com/sqoax/one-and-done-2027/actions/workflows/review.yml)

<details>
<summary>Run the checks yourself</summary>

Use a clean copy of the version you want to review. With Node.js 24 and npm, run

```sh
git rev-parse HEAD
npm ci --ignore-scripts --no-audit --no-fund
npm run review
```

After installation, the checks run offline with public test data. They use the [recorded drand round](https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/34908307). You can inspect the [test scripts](test), [automated workflow](.github/workflows/review.yml), and [preseason checklist](REVIEW.md#before-real-play).

</details>
