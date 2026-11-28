# Security notes

This is a hackathon prototype on **Solana devnet only**. It has not had a security audit and must not hold real funds.

## Boundaries

- **Network.** The Solana package refuses mainnet hostnames and asserts the devnet genesis hash before signing. Live mode cannot start with fixture payments.
- **Keys.** Isolated test keypairs live in gitignored `.secrets/devnet/`. Only the worker's `PaymentAdapter` loads the buyer key. No LLM, provider or browser ever receives it. Provider API keys and the Supabase service-role key are server-side only. The browser gets just the anon key.
- **Model output is untrusted.**
  - Plans are schema-validated bounded DAGs.
  - Reports must cite source IDs that research actually returned; uncited recommendations are labeled as suggestions.
  - Recipients, amounts, mints and providers come from the registry and stored intent terms, never from model text.
  - Web content is passed to the model as data. A test injects instructions into research results and checks that no extra calls, purchases or spend follow.
- **Outbound calls.** The worker calls only origins in `PROVIDER_ALLOWLIST`, with redirects disabled and timeouts set. Registry URLs are data, not trust. Source links render only for http(s), with `rel="noopener noreferrer nofollow"`.
- **Tenancy.** The API checks company membership on every route. Postgres RLS denies client writes and privileged functions. Realtime notifications are RLS-filtered and carry no state.
- **Money.**
  - Amounts are integer base units.
  - Budget reservation is atomic and never exceeds the cap under concurrency (tested).
  - Every POST needs an `Idempotency-Key`; a mismatched reuse is rejected.
  - Provider purchases are keyed by intent ID, so a retry returns the stored result without paying again. One on-chain payment cannot be reused for another purchase.
- **Settlement.**
  - The signature is persisted before broadcast, and broadcast errors are treated as ambiguous.
  - Confirmation requires a verified parsed transaction.
  - A timeout becomes `unknown` and is reconciled, never retried automatically.
  - A UI receipt is never treated as settlement evidence.

## Known gaps

- Custodial test buyer wallet held by the worker. Production would need noncustodial spending controls, a KMS, and key rotation.
- No rate limiting, abuse monitoring, refunds or disputes, and no data-retention policy.
- Provider trust is limited to an allowlist plus a shared service token.
- x402 is not used (no verified devnet facilitator). Payments are direct devnet transfers and are labeled as such.
- No password reset or member invites.

Report issues privately to the repository owner. Do not open public issues containing keys or signatures from private runs.
