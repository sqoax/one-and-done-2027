# One & Done 2027 · Cloudflare review

**This is a practice project.** The current league website runs separately. The 2027 review package has no public web address and accepts no real league entries.

## What can I check?

| Question | Public record |
| --- | --- |
| How does the server handle a pick? | [Worker source](src/worker.js) and [entry rules](src/rules.js) |
| What does a phone send? | [Browser code](src/app.js) and [pick encryption](src/seal.js) |
| What is stored? | [Database tables in the Worker](src/worker.js) and the [review guide](REVIEW.md) |
| Where can this package be deployed? | [Review Worker settings](review/wrangler.json) and [release checks](scripts/cloudflare-verify.js) |
| What did GitHub build? | [Workflow runs](https://github.com/sqoax/one-and-done-2027/actions/workflows/review.yml) and [build instructions](scripts/cloudflare-review.js) |

Open a run and check its commit and job names. **Review** shows the fingerprints of the files GitHub built. **Deploy isolated 2027 review Worker** must show success for a release through this workflow. A skipped deployment means that run did not publish to Cloudflare. The workflow records its own activity. It cannot establish what a particular phone received or show changes made directly in Cloudflare.

## Reproduce a package

Use a clean checkout of the exact commit shown in the run summary, with Node.js 24 and npm. No account or private keys are needed for the local checks.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run review
npm run cloudflare:review
```

Compare the printed manifest SHA-256 with the run summary. The summary also lists each file so you can locate differences. GitHub retains the downloadable build artifact for up to 30 days. To check a downloaded artifact, unpack it into an empty `review-dist/` at the repository root in a clean checkout. Replace the placeholder with the fingerprint from the run summary.

```sh
node scripts/cloudflare-verify.js 'MANIFEST_SHA256_FROM_GITHUB'
```

The build uses a [public rehearsal key](review/fixture/public-key.js). The [local practice app](PRACTICE.md) generates its own credentials separately. The package excludes local credentials, invitations, databases, logs and source maps. The season archive uses sample data.

## Release controls

The [workflow](.github/workflows/review.yml) runs checks on pushes and pull requests. Deployment is off by default. Only the current commit on this repository's `main` branch can pass the release checks. The deployment job verifies the package from the same run, then sends the prebuilt Worker and assets to Cloudflare. Its version message includes the GitHub commit and run ID.

For a future review deployment after approval

1. Reserve `one-done-2027-review` in an isolated Cloudflare account with no production resources or existing routes. The [configuration](review/wrangler.json) disables workers.dev and preview URLs and specifies no public routes. The API retains its localhost restriction.
2. Restrict the GitHub environment `cloudflare-2027-review` to `main`. Store `CLOUDFLARE_ACCOUNT_ID` and a narrowly scoped `CLOUDFLARE_API_TOKEN` for the review account as environment secrets. Never put their values in source or logs.
3. In Actions, select **Verify practice build**, choose **Run workflow** on `main` and select the isolated review deployment. For automatic deployments on future pushes to `main`, set the repository variable `AUTO_DEPLOY_2027_REVIEW` to `true`. Leave it unset to keep releases manual.
4. Check the deployment job and its Cloudflare version ID. Keep the commit and checksums with the release record.

A real season requires a separate release decision and [launch review](REVIEW.md#before-real-play). This workflow does not configure the live league domain.

## Public inspection

The project's original code is published for inspection. This repository grants no additional reuse or redistribution license. Third-party dependencies retain their own licenses.
