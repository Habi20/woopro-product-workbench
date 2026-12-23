# Product Workbench best practices

This collection records reusable requirements, implementation evidence and review practices for a local reseller product-management tool. It complements the existing [requirements](../workbench-requirements.md), [implementation specification](../Mens_Wearhouse_Unified_Product_Management_Implementation_Spec.md), [main README](../../README.md) and [Workbench README](../../unified/README.md).

## Index

| Document | Purpose |
| --- | --- |
| [User stories](user-stories.md) | Operator goals and acceptance criteria |
| [Functional requirements](functional-requirements.md) | Numbered behaviours mapped to stories |
| [Non-functional requirements](non-functional-requirements.md) | Safety, speed, footprint, compatibility, resilience and permissions |
| [Safe change workflow](safe-change-workflow.md) | Evidence-driven changes and approval checklist |
| [Description generation guidelines](description-generation-guidelines.md) | Fact-only copy, examples and tests |
| [Lessons learned](lessons-learned.md) | Diagnosed failures, corrections and remaining work |

## Scope and status

- **Implemented** means the behaviour was found in the C: source. The legacy Flask dashboard and unified React/Electron Workbench are identified separately where behaviour differs.
- **Implemented in C: candidate** means the latest local source contains the change and its recorded tests have run. Release to the E: operational checkout awaits approval.
- **Planned** means the requested behaviour or target still requires implementation, measurement or acceptance.
- Acceptance criteria specify how to verify behaviour. A criterion alone is not evidence of successful production operation.

## Existing documentation audit

Status describes coverage before the creation of this folder.

| Requested area | Status | Existing evidence and remaining gaps |
| --- | --- | --- |
| User stories with acceptance criteria | Complete for the documented baseline | [WorkBench requirements](../workbench-requirements.md#user-stories-and-acceptance-criteria) includes 17 stories. [Earlier user stories](../changelog/workbench-user-stories.md) has 16. The new document adds the legacy dashboard, duplicate checks, exports and planned queues explicitly. |
| Functional requirements list | Complete for the documented baseline | [WorkBench requirements](../workbench-requirements.md#functional-requirements) contains 14 numbered requirements. The [implementation specification](../Mens_Wearhouse_Unified_Product_Management_Implementation_Spec.md) provides more detail. The new list records distinctions between the legacy dashboard and unified Workbench. |
| Non-functional requirements list | Partial | [WorkBench requirements](../workbench-requirements.md#non-functional-requirements) has nine requirements. [Security](../../unified/SECURITY.md), [Supplier connectors](../../unified/SUPPLIER_CONNECTORS.md) and [test plan](../../unified/TEST_PLAN.md) cover safeguards, permissions and compatibility. No agreed measured response-time or installer-size target was found. |
| Decision records and change logs | Complete for existence, partial for recent coverage | [SEO decisions](../seo_decisions.md), [change control pack](../01122026_SEO_Naming_Change_Control_Pack.md), [Workbench changelog](../../unified/CHANGELOG.md), [2 December](../changelog/2026-12-02.md), [3 December](../changelog/2026-12-03.md) and [assisted entry log](../changelog/assisted-entry.md). The latest description corrections and validation are recorded in [lessons learned](lessons-learned.md). |
| IMPROVEMENTS_DOCUMENTATION.md | Missing at baseline; resolved | The root README reference now resolves to the [technical improvements index](../../IMPROVEMENTS_DOCUMENTATION.md). |

## Skill inventory and project skill

The initial inventory found system skills in the user's personal Codex skills folder but no project-specific skill or root AGENTS.md. The generic skill-creator guidance was used for the approved creation of the new project skill.

**Installed skill** — `product-workbench-maintenance` in the user's personal Codex skills folder (`%USERPROFILE%/.codex/skills/product-workbench-maintenance/SKILL.md`).

Scope — Maintain local reseller product-management tools, including supplier data, safe description changes, validation, and local-to-operational release review.

The skill references the description and safe-change guides in this folder, uses the C:-before-E: approval workflow for this installation, and preserves the UI guidance below. A future installation can substitute the development and operational checkout locations. The root [AGENTS.md](../../AGENTS.md) records the project-specific guardrails. These documents provide the detailed domain guidance.

## UI and UX evidence

| Guideline | Status and evidence |
| --- | --- |
| Flat layout, readable table controls, visible focus and mobile spacing | Implemented in legacy dashboard through [workbench.css](../../web/static/css/workbench.css), loaded by [index.html](../../web/templates/index.html). The unified app has its own [style.css](../../unified/src/style.css). |
| Status and count badges | Implemented in legacy [dashboard.js](../../web/static/js/dashboard.js) and template for listing status, missing products, availability, duplicate warnings and queue counts. Unified checklist has progress counts. |
| Per-product completeness badges | Planned. Existing counts and status badges do not calculate missing composition, fit, care or image completeness. |
| Needs review queue | Implemented in legacy dashboard. It filters products with unacknowledged change events in [web/app.py](../../web/app.py). Unified Workbench has validation errors, preview review and decision trace; a dedicated unified Needs review queue is Planned. |
| Needs details queue | Planned. Missing-fact flags and the supplier product details input exist, but no dedicated Needs details queue was found. |
| Draft autosave | Implemented in legacy dashboard with a 2-second debounce. Unified [Supplier.tsx](../../unified/src/Supplier.tsx) uses explicit Save listing; automatic draft save in unified Workbench is Planned. |
| Side-by-side supplier and editable listing | Implemented in legacy dashboard. Unified app exposes source data and destination listing panels; edit previews show before/after fields. A dedicated unified side-by-side workspace is Planned. |
| Review flags instead of automatic overwrites | Implemented through legacy change events, draft separation and duplicate warnings; unified preview, explicit regeneration/save, missing-term reporting and stale-preview protection. |
| Quick navigation and collapsible sections | Implemented in C: candidate unified supplier workspace. Shift+F saves, Shift+H switches to Hechter, Shift+B switches to Boston, Shift+E expands/collapses. Shortcuts are ignored inside editable fields. |
