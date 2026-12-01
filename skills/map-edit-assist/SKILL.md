---
name: map-edit-assist
description: Compile a versioned parcel inventory into white models, offline previews and four map analyses; review, repair or export a local job.
---

# Map editing assistant

Use the installed map-edit-assist CLI or its stdio tools. Read the package README for the input contract. Ask the caller for a baseline only when no inventory or project identity can be found. The example command creates an original metric demonstration.

1. Inspect mapId, stable parcel IDs, revision, profileVersion and both axis units. Preserve measured metres and project-specific model heights.
2. Start with run(input, job). Default review is manual. For an agent decision select ai_managed. For deterministic checks use rules. Configure review.stageOverrides for a mixed job. Inspect groups and relative artifact paths. Report partial stages with their missing fields.
3. For evidence, use existing scoped facts, then a parcel-bound provider file or explicitly authorized HTTPS source. Quote matching produces an inference for review. Record source, part, unit and observation time. Conflicts and requested prototype choices require the designated human decision. An Agent must use its own identity.
4. To review, inspect the actual JSON, GLB, HTML or PNG and corresponding relations. Use inspect to read the current artifact bytes, JSON rows or PNG. Pass current revision, stage, artifact hash, decision, actorType=agent, reviewer, reason and evidence[{artifactSha256,finding}]. Yield a required human decision to the human channel. The terminal confirmation or signed human receipt is outside the agent channel. Use an individual item hash with its parcel ID. Each analysis has its own stage, such as analyze/streetConnectivity. Resume with run.
5. For a correction, edit the input and advance its revision. Pass expectedRevision when updating the same job. Reuse the same scope; a separately scoped run needs its own job. Select analysis kinds and use a saved view for reproducible comparisons.
6. Export to a fresh directory. Check manifest file hashes, current revision, computedRevision, review history, camera and units. Return paths and actual checks. Host integration or external posting is a separate caller action.

