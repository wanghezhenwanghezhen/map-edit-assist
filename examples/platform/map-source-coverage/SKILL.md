---
name: map-source-coverage
description: Report which classification axes in a map candidate snapshot have traceable references during a platform selection review.
---

# Map source coverage

Use this optional Skill in the platform's selection stage. Register the adjacent manifest in the host snapshot's `informationSkills` array. Ask `platform_skill` for a context using this Skill ID and the current selection of stable instance IDs.

Run `evaluate(context, runId, actor)` from `run.mjs` or implement the same rule in the host. Count axes whose explanation cites an identifiable source in the object's study. Treat this count as documentation coverage. A decision about suitability, correctness or map placement remains with the project editor. Return the original context binding with a reason and sources per proposed field. Submit the packet to `platform_skill` with action `propose`.

When the editor accepts the suggestion, the platform saves a new revision against the expected base. A changed base needs a fresh context. Disabling this manifest in a new revision hides its observations from newly generated maps.
