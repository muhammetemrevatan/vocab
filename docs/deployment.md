# Dokploy deployment

[Developer guide](DEVELOPER_GUIDE.md) · [API reference](API_REFERENCE.md) · [Data model](DATA_MODEL.md)

## 1. Source and Compose service

1. Create a `vocab` project and a **Compose** service in its production environment in Dokploy.
2. Select the GitHub provider, repository `muhammetemrevatan/vocab`, and branch `main`. Use `compose.yaml` as the Compose file path.
3. The repository is private, so the Dokploy GitHub App installation must have access to it. If it is missing from the repository list, add it to the App installation's repository scope. An unauthenticated Git URL cannot access a private repository. Never put tokens in Compose or clone URLs.
4. Set server variables in Dokploy's Environment tab:

```dotenv
TZ=Europe/Istanbul
GEMINI_API_KEY=
GEMINI_TEXT_MODEL=gemini-3.1-flash-lite
OPENROUTER_API_KEY=
OPENROUTER_TEXT_MODEL=openrouter/free
```

With both keys empty, existing examples remain usable but new AI content cannot be generated. If Gemini fails, configured OpenRouter is attempted. OpenRouter alone is also supported. OpenRouter accepts only `openrouter/free` or IDs ending in `:free`. Gemini billing, quotas, and model access depend on the Google project's settings. Never put real keys in GitHub or frontend variables starting with `VITE_`.

The service is `vocab`, internal port `8080`, and persistent volume `vocab_data:/app/pb_data`. Preserve the same volume on redeployment; **Fresh Volumes** can erase user data.

## Automated production deployment

GitHub Actions runs web and Go checks for pull requests and pushes to `main`. Only a successful push build for `muhammetemrevatan/vocab` on `main` can run the deployment job. It checks the branch head again before sending one request. Dokploy builds the branch tip when it clones the repository. Avoid concurrent manual deployments or changing the branch during a build. Compare the resulting commit under Deployments with the Actions SHA.

- Keep the GitHub `production` environment restricted to the exact branch `main`, with no tag rules. Store `VOCAB_CF_CLIENT_ID`, `VOCAB_CF_CLIENT_SECRET` and `VOCAB_DOKPLOY_HOOK_KEY` (only the last segment of the Vocab Compose webhook) there. Limit write access to trusted maintainers and review changes to workflows.
- Cloudflare Access must require the dedicated service token for the specific Vocab Compose webhook path. Keep the general Dokploy login and shared GitHub App endpoint protected. Do not create a wildcard or public bypass. Rotate the token before expiry and update the environment secrets. If the Compose key changes, update the Access path as well.
- Keep Dokploy Auto Deploy enabled with branch `main`, trigger `On Push` and no watch path filters. The job has no checkout and sends no application data. A redirect, login page, non-200 or unexpected JSON fails the job.
- A successful request means Dokploy accepted the job. Verify its build status, commit and the application's `/api/health` after deployment. Check Dokploy before retrying a timed-out request to avoid duplicate releases. To pause automatic deployments, turn off Auto Deploy on this Compose service.

## 2. DNS and HTTPS

In Cloudflare, point the `vocab` A record to the VPS. Verify the address using **Server IP** in Dokploy's Web Server screen. A configured Dokploy DNS Provider can also create the record.

In Dokploy Domains:

- Host: `vocab.muhammetemrevatan.com`
- Service: `vocab`
- Container port: `8080`
- Path: `/`
- HTTPS: enabled with a Let's Encrypt certificate

Use Cloudflare **Full (strict)** SSL/TLS mode. Do not apply Cache Everything to API, login, or administration paths. Cloudflare proxying can be enabled after origin certificate setup is complete. Cloudflare Access or VPS access restrictions are recommended for the PocketBase admin path `/_/`.

## 3. Initial administrator and user accounts

PocketBase superusers are separate from application users. Create the initial administrator through the first-run setup screen or the `vocab superuser upsert` command in Dokploy Terminal. Keep passwords out of logs and source control.

Create a record in the `users` collection for each person. The application's sign-in form uses these users' email/password credentials. Each user's words and scores are scoped through `owner`. Do not use a superuser account for daily practice.

## 4. Protecting persistent data

PocketBase stores SQLite and uploaded files under `pb_data`. Named-volume persistence protects data across redeployment, but VPS disk loss requires separate infrastructure backups.

Configure PocketBase snapshots in the admin panel and store copies outside the VPS, or configure a target through Dokploy Volume Backups. Do not copy a live SQLite file alone. Use a PocketBase snapshot, or stop the service and copy the entire `pb_data` volume together. Test restoration in a separate environment.

These are infrastructure operations. The application has no general user-facing backup download/upload workflow.

## Recalculate word difficulty

On the first startup of the new server, PocketBase migration `010_word_difficulty.go` recalculates the stored difficulty of studied words across accounts in one transaction. Only the difficulty field changes. Unstudied words and records without usable directional first attempts retain their existing values. No manual export, reset or extra environment variables are needed. The server logs aggregate counts for updated words and missing histories. New desktop imports use the same calculation. Reload open tabs after rollout to see the new scores.

## 5. Deployment acceptance

- `/api/health` should succeed; the Compose healthcheck monitors it.
- Two separate application users must not see each other's data.
- Words and statistics must persist after redeployment.
- Unauthenticated requests must not access private user data.
- AI keys must never reach the browser.

Do not attach multiple PocketBase instances to the same SQLite volume. This deployment assumes one application instance on one VPS.

## Sentence practice

Deployment applies `003_sentences.go`, creating `sentences`, `sentence_daily_stats`, `sentence_progress`, and `sentence_answer_receipts` without changing existing word/phrase history. No additional environment variables are needed: preparation and optional assessment use the same Gemini/OpenRouter integration. Existing English examples can be translated and approved individually in sentence preparation; unapproved drafts are not asked. AI operations are not started automatically in bulk. Reload open tabs after deployment.


## Grammar practice

Migration `004_grammar.go` creates `grammar_sessions` and `grammar_answer_receipts` at startup, with direct collection access locked. Existing user learning records remain unchanged. Rebuild both frontend/backend and preserve `pb_data`; no extra environment variables are required when Gemini or OpenRouter is already configured. See [grammar practice](GRAMMAR_PRACTICE.md). This feature depends on AI for both round generation and assessment; no static fallback exercises are used.


## Query index optimization

Migration `005_query_indexes.go` adds nonunique `(owner, created)` indexes for words, phrases, sentences and grammar_sessions on startup. It preserves data, access rules and existing unique indexes. Preserve the volume as usual. There are no new environment variables or cache services. The client image cache and request-local loader changes require rebuilding frontend/backend; they do not require changing Cloudflare cache rules. See [performance measurements](PERFORMANCE_AUDIT.md#local-implementation--first-optimization-pass).
