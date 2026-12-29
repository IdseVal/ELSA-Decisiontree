# V1 Architecture Decision Records (Archive)

This directory archives the 136 Architecture Decision Records (`ADR-4-*` through `ADR-279-*`) written for **ELSA-Decisiontree Version 1** (`elsa-tree/1` through `elsa-tree/9`).

## Where Version 1 Lives

The complete Version 1 codebase, format specifications, schemas (`elsa-tree-4.json` through `elsa-tree-9.json`), and historical seed trees are preserved intact on the git branch **`version-1.x`** (alongside earlier milestone branches `version-0.1` and `version-1.0`).

## Where Version 2 Contracts Live

Version 2 starts from a clean architectural baseline with no lossless migration from V1 (`elsa-tree/4..9`). Active V2 contracts live solely in:

- [Core Document](../../CORE_DOCUMENT.md) (`Status: AGREED`)
- [Tree / Knowledge Graph Format (`elsa-graph/1`)](../../specs/tree-format.md)
- [Application Contracts](../../specs/application.md)
- [Labs and Overview Discovery](../../specs/labs-and-discovery.md) *(owned by #282)*
- [Design System](../../specs/design-system.md) *(owned by #283)*
- Active V2 ADRs in [`docs/adrs/`](../) (`ADR-281-*`, `ADR-282-*`, `ADR-283-*`, and subsequent V2 issues)

Do not cite or amend files in `v1-archive/` for Version 2 work; record new decisions as fresh V2 ADRs in `docs/adrs/`.
