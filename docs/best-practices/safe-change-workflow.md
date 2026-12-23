# Safe change workflow

Use this checklist for local product-management changes. For the current project, the C: checkout is the development copy and E: is the operational copy. Respect the operator's specific task scope and approval boundary.

## 1. Audit and establish scope

- [ ] Read the relevant README, requirements, decisions and changelog.
- [ ] Inspect the feature's normal entry point, data flow and actual implementation. Distinguish the legacy dashboard from the unified Workbench.
- [ ] Record current Git commit, status and relevant diff. Keep existing changes intact.
- [ ] Define the requested outcome, files allowed to change, expected existing behaviour and approval boundary.
- [ ] Reproduce the issue using saved source data or mocks. For a description issue, compare supplier evidence with generated copy before editing.
- [ ] Establish existing failures; when disputed, run the same tests against an unchanged Git commit in a separate temporary checkout or Git archive.

## 2. Back up and isolate

- [ ] Back up files that will be edited before changing them. For authorised data changes, take a separate database/media backup and verify restoration.
- [ ] For read-only data audits, use a disposable copy of the database. If a writer is active, obtain a consistent SQLite backup through the approved workflow before copying; a bare file copy may omit an active WAL. Do not migrate or initialize the active database.
- [ ] Open the audit copy with SQLite read-only mode (`mode=ro`). Use `immutable=1` only when the copy is complete and stable. Keep tests that require writes on independent temporary databases.
- [ ] Keep production credentials, browser profiles, media and workspace data out of Git. Preserve destination isolation.

## 3. Make the targeted change

- [ ] Edit C: only before release approval. Preserve unrelated features, metadata generation, saved drafts, sync, export and UI behaviour unless explicitly requested.
- [ ] For description-only work, use the [description generation guidelines](description-generation-guidelines.md) and replace the long description after existing SEO calculations.
- [ ] Add focused tests for the reported case and relevant edge cases. Avoid new dependencies, network access or model integrations unless separately requested.
- [ ] Review changes to ensure existing manual edits are preserved until the explicit save step.

## 4. Verify offline

- [ ] Redirect the legacy database module to a temporary test DB before importing the Flask application. The normal app import may initialize its database.
- [ ] Run the Python offline test suite, unified tests and TypeScript check. Run Desktop fixture tests when relevant.
- [ ] Exclude legacy live-network probes and write smoke tests during an offline-only review.
- [ ] Compare failures with the baseline commit and report accepted pre-existing failures separately from regressions.
- [ ] When description generation changed, compare before and after for a representative real-product sample read from the database copy. Include business shirt, casual shirt, stretch shirt, chinos, shorts, waistcoat, jacket and tee, two of each where available.
- [ ] Verify all other response fields are identical, including title, meta title, meta description, focus keyphrase and short description.
- [ ] Trace every factual claim to supplier evidence. Check negations, multi-part materials, dropped features, unsupported care, copied supplier sentences and internal codes.
- [ ] Run identical SKU/evidence inputs twice to confirm deterministic wording.

Example offline test commands (development checkout):

```powershell
# From repository root: isolate the legacy database before importing Flask.
@'
import tempfile
from pathlib import Path
from web import db
import pytest
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as directory:
    db.DB_PATH = Path(directory) / "test.sqlite"
    raise SystemExit(pytest.main(["tests", "-q"]))
'@ | .\venv\Scripts\python.exe -

# In unified:
npm test
npm run check
node --test test/*.test.mjs
```

The C: review accepted two previously reproduced failures in the legacy scraper fixture and offline browser fixture. See [lessons learned](lessons-learned.md). Later changes should re-evaluate whether the same failures remain pre-existing.

## 5. Report and pause

- [ ] Provide changed file list, scoped diff, exact test summaries and before/after evidence.
- [ ] Identify any unmet criterion, known limitation or decision made during the work.
- [ ] Update relevant documentation and work log as requested.
- [ ] Stop for operator approval before copying the change to E:, building the operational version, committing, pushing or deploying when those actions are outside the current authorization.

## 6. Release only after approval

- [ ] Confirm the intended operational checkout and differences from development.
- [ ] Back up the operational workspace and affected files before any authorized modification.
- [ ] Transfer the approved change, verify its tests and build, and check the normal local launch workflow.
- [ ] Record the release commit and verification result. Live-store actions require the separate authorization appropriate to that action.

References: [requirements](functional-requirements.md), [original Workbench requirements](../workbench-requirements.md), [Run.md](../../Run.md), [test plan](../../unified/TEST_PLAN.md), [security](../../unified/SECURITY.md).
