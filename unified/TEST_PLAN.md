# Test plan

Run `npm test`, `npm run check` and `npm run build` in this directory. Run `python -m pytest -q tests test_seo.py test_boston_search.py` at the project root. The baseline contains 89 passing tests and three pre-existing warnings in the Boston search probes. The adapter suite covers permission, URL validation, SEO parity and the e-commerce image preset. The 834-row SEO comparison matched after normalizing the order of review flags.

Run `node staging/smoke.mjs` after building, with a configured disposable loopback store. This test creates synthetic records. The real WooCommerce smoke test covered authenticated reads, categories, global size terms, featured and gallery images, a mixed Draft and Publish batch, inherited and overridden variation prices, duplicate SKUs, previewed edits and CSV job reports. The browser check loaded actual staging size terms and produced a reviewed variable-product draft preview.

Simulated store errors cover rate limits, lost responses, retry after restart, duplicate prevention and stale updates. Production credentials, production writes, supplier content permissions, store-specific SEO plugin fields and clean-machine installer acceptance require separate verification.
