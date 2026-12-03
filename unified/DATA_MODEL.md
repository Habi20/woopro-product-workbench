# Data model

Schema version 1 uses SQLite WAL. `sources` stores immutable extracted snapshots and canonical source identities. `listings` stores editable destination documents with independent product and SEO fields. `previews` stores a short-lived immutable write intent scoped to a configured store. `jobs` and `items` store approved operations, original row positions, outcomes, remote IDs and status. `steps` journals individual staging mutations by store, operation and step. Staged originals, derivatives, media type, dimensions and checksum are stored in the workspace media directory.

An operation hash identifies the submitted content for a particular store. A parent or variation created by the Workbench carries matching operation metadata. Retry uses the journal and matching metadata to reconcile previous writes. WooCommerce is authoritative for the product catalog.
