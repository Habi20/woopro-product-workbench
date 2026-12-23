# Product Workbench maintenance

- Read [requirements](docs/workbench-requirements.md), [best practices](docs/best-practices/README.md) and relevant implementation docs before changing a feature.
- Work on the C: development checkout first. Preserve unrelated work and stop for explicit approval before touching the E: operational checkout or its build.
- Back up affected files before editing. Never modify `output/products.db` or saved listings without explicit approval. Use a consistent read-only database copy for audits and disposable databases for tests requiring writes.
- Keep secrets, credentials, session data and private exports out of code, logs, documentation and Git. Do not automate WordPress sign-in.
- Keep live destination writes blocked through the API. Honour the operator's manual review and Save Draft workflow; require explicit approval before committing, pushing or deploying.
- Preserve existing behaviour and SEO title/meta generation unless the user explicitly asks to change it. New application features must be behind an off-by-default flag.
- Use verified supplier facts only. Never invent product facts or copy supplier marketing prose. Preserve exact technical specifications and care instructions when supported. Follow the [description guidance](docs/best-practices/description-generation-guidelines.md).
- Respect supplier permissions and rate limits; use offline tests and mocks unless live testing is explicitly authorised.
- Run the relevant tests. Demonstrate a suspected pre-existing failure against a clean commit before classifying it as such. Compare before/after results and provide the scoped diff and limitations.
- Follow the [safe-change checklist](docs/best-practices/safe-change-workflow.md) and record the release status in the appropriate documentation.
