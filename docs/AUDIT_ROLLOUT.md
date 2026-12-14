# Audit rollout, 14 December 2026

## Database and deployment order

1. Compare the migration history with [the installation order](../supabase/README.md). Back up the database and check recovery on a copy. Apply missing prerequisites, including both 3 December migrations, in order. Keep historical vote totals and the existing session counter.
2. On a restored staging database, run [preflight.sql](../supabase/tests/preflight.sql) before and after the three 14 December migrations. It reads policies, grants, constraint validation, exceptions, indexes, vote reconciliation and query plans. The query plan for cleanup does not run the delete.
3. Apply `20261214000000_strict_session_epoch.sql`, `20261214000100_job_search.sql` and `20261214000200_private_data.sql` in order before deploying the application. Coordinate the rollout to avoid mixing old and new voting clients. A new installation starts at zero. If an established counter disappeared, restore it from a verified backup and rotate the signing secret before accepting cookies. Never reset an established epoch to repair an outage.
4. Review job exceptions individually. After cleanup and a zero-exception inventory, [validate_jobs.sql](../supabase/tests/validate_jobs.sql) validates both constraints in one transaction. It aborts on exceptions and leaves historical values untouched. Validation is separate from the deploy migrations.
5. Verify both `anon` and `authenticated` with real staging credentials. Read an open job, a published post and a public tool. Confirm drafts, expired jobs, subscribers, pending jobs, automation logs, vote records, settings and rate limits are inaccessible. Verify that public roles cannot execute either revocation or voting directly. Check for unexpected permissive policies alongside the intended ones.
6. Build staging with `CSP_REPORT_ONLY=true`. Exercise the admin editor, preview, analytics, navigation and jobs pages. Inspect script violations in browser developer tools and count `csp_script_report` log events. The handler discards report bodies. Keep the existing enforced policy until the remaining inline scripts have been addressed.

The CI job uses a disposable PostgreSQL service. [bootstrap.sql](../supabase/tests/bootstrap.sql) simulates Supabase roles and must only run in that empty environment. After schema and migrations, [smoke.sql](../supabase/tests/smoke.sql) inserts synthetic data and rolls it back. CI separately executes simultaneous revocations against the disposable database.

## Application behavior

- Both jobs entry points use case-insensitive literal substring search on title, company, location, description and individual tags. Repeat `location` and `batch_year` parameters to select multiple values. Use `batch_year=2029%2B` for 2029 and later. A missing year is unknown, because the importer can omit it. It appears in unfiltered results. Deadlines remain open through the calendar day in India.
- The UI fetches 24 cards per page. API consumers can use `limit=24&page=2` for the matching slice. The API retains its 50-row default, 100-row maximum and explicit offset support. A filter or sort change resets the UI to page one. Missing jobs return 404, empty searches return 200, and failed API reads return 503.
- One vote belongs to a browser profile and tool. The browser persists a random UUID before sending a vote. The ledger stores its digest. Clearing storage, switching browsers or using another profile creates a different identity. This does not prove a unique person. A blocked storage write prevents submitting a new identity. IP limits still apply across a shared network, with separate allowances for upvote and undo retries.
- Existing aggregate and IP-ledger votes remain in place. Their original owners cannot be linked reliably to new browser identities. Old browser flags are ignored. Compare displayed votes minus recorded rows to the release baseline per tool. Investigate negative values or unexplained changes before any correction. Reseeding skips existing names.

## Release checks and rollback

Test a normal logout with two browser profiles, then a refused database write, a disconnected request and a retry. The dashboard must disappear immediately. Only confirmed revocation may claim all sessions ended. Check mobile keyboard focus, Escape, the returned focus, result counts, page links, saved filters, slow responses, and vote rollback on both listings.

Set log alerts for `admin_logout_unconfirmed`, `shared_rate_limit_fallback` and `tool_vote_unconfirmed`. Track jobs route 5xx responses and compare the p95 duration and first-page empty-search rate from `jobs_query` against staging. The application logs counts and timings without raw search text. External alert routing and deployed RLS still require environment-specific verification.

If results regress, roll back the affected UI or query independently. Retain strict session verification, private table restrictions and the vote ledger. Disable the report-only trial by rebuilding with the flag off. Review and rehearse data restoration on a copy before making historical corrections.

## Local measurements

The local PostgreSQL 19 test used 501 open jobs with 500 tied creation times, plus 10,000 synthetic rate-limit windows with 1% eligible for cleanup. Each trial index was evaluated separately inside a rolled-back transaction. The table shows PostgreSQL execution time in milliseconds at p95 over 40 timed runs after two warm-ups. The job queries selected IDs and sort keys with a 24-row limit. Insert tests wrote batches of 30 rows. These are synthetic local measurements.

| Workload | Candidate index | Baseline | Trial | Insert baseline | Insert trial |
| --- | --- | ---: | ---: | ---: | ---: |
| Newest jobs | Live rows on created_at descending and id | 0.365 | 0.062 | 1.123 | 1.638 |
| Closing dates | Live rows on deadline and id | 0.512 | 0.040 | 1.260 | 1.545 |
| Expired rate limits | reset_at | 2.968 | 0.214 | 0.281 | 0.370 |

The trials replaced incremental sorting, sorting and a sequential cleanup scan with index scans. Each increased insert cost. No trial index ships in the migrations. Repeat with staging cardinality, realistic ties and write volume before adopting one.

## Browser comparison

Four local production-build runs in headless Edge compared branch commit `cc95380` with the updated page. Both used the same synthetic 501-job catalogue and a local PostgREST test adapter backed by PostgreSQL. The baseline used empty tag arrays where the new build also handled nulls.

| Measure | Baseline | Updated |
| --- | ---: | ---: |
| Uncompressed jobs HTML | 395,078 bytes | 190,175 bytes |
| Median navigation to a visible job heading | 573 ms | 375 ms |
| Median search input to the oldest tag-only match | 70 ms | 258 ms |

Server search adds a 180 ms typing delay and a request. Repeat these timings over staging connections before drawing conclusions about production. All 13 page checks passed locally. Browser checks covered a 375-pixel viewport, keyboard filters and focus return, saved parameters, empty results, simulated slow and failed reads, detail and list retries, both vote buttons, failed vote recovery and logout across two browser profiles.
