---
name: map-edit-assist
description: Compile a versioned parcel inventory into white models, offline previews and four map analyses; review, repair or export a local job.
---

# Map editing assistant

Use the installed map-edit-assist CLI or its stdio tools. Read the package README for the input contract. Ask the caller for a baseline only when no inventory or project identity can be found. The example command creates an original metric demonstration.

1. Inspect mapId, stable parcel IDs, revision, profileVersion and both axis units. Preserve measured metres and project-specific model heights.
2. Start with run(input, job). Default review is manual. For an agent decision select ai_managed. For deterministic checks use rules. Configure review.stageOverrides for a mixed job. Inspect groups and relative artifact paths. Report partial stages with their missing fields.
3. Resolve classification before collecting production dimensions. Follow the research loop below, even for examples. Then use existing scoped facts, parcel-bound files or authorized HTTPS sources for missing measurements. Record source, part, unit and observation time. Conflicts and requested prototype choices require a human decision. Use your own identity.
4. To review, inspect the actual JSON, GLB, HTML or PNG and corresponding relations. Use inspect to read the current artifact bytes, JSON rows or PNG. Pass current revision, stage, artifact hash, decision, actorType=agent, reviewer, reason and evidence[{artifactSha256,finding}]. Yield a required human decision to the human channel. The terminal confirmation or signed human receipt is outside the agent channel. Use an individual item hash with its parcel ID. Each analysis has its own stage, such as analyze/streetConnectivity. Resume with run.
5. For a correction, edit the input and advance its revision. Pass expectedRevision when updating the same job. Reuse the same scope; a separately scoped run needs its own job. Select analysis kinds and use a saved view for reproducible comparisons.
6. Export to a fresh directory. Check manifest hashes, current revision, computedRevision, review history, camera and units. Return paths and actual checks.

## City and design vocabularies

Use `attach_presets` with a versioned snapshot to add one reviewed city pack and one design-history pack. Keep evidence for each parcel assignment separate from the source defining the term. Follow `docs/DESIGN-PRESETS.md` for pack and member identities, research and review.

## Working inside a host editor

Start with the platform's current map or candidate snapshot. For candidate intake, keep selection and placement separate. Preserve objects in study or trial for the data team. Pass selected and placed objects with valid bounds into map production through `assemble`. See `docs/PLATFORM.md` for the sample and handoff.

For stage-specific additions call `platform_skill` with action `describe`. Register an approved manifest in the host snapshot, request scoped `context`, let the host run the registered Skill, then submit its bound evidence with action `propose`. Give the draft to the host editor for acceptance and atomic compare-and-save. When the snapshot changes, get a fresh context. Return per-instance reasons, sources, actor, version and receipt. Use a new revision to disable a Skill and recompute affected artifacts.

## Batch intake and frontend delivery

When building one map from several inventories, run `assemble` before `run`. Supply a project identity, revision and declared units, one or more inventory files, and the same-revision layout and optional scene. Inspect the assembly receipt for source digests, duplicates, plan-only objects, unmatched rows and unplaced buildings. Keep bounds in the declared world coordinate frame. Use schematic grid placement only when the caller wants an illustrative map. A draft intake plan can be requested before any classification or stage approval.

Request `export({job,target:"web",out})` to produce a host integration. Serve the whole directory on the same HTTP(S) origin and use `map.json` and `embed.mjs`, or register the catalog/report pair in a host that implements the selection protocol. Confirm the host, iframe and descriptor use the same revision and parcel IDs. Validate at least a host-to-viewer selection, a viewer-to-host selection and restoring the selection after a reload in the target host. Report integration test scope separately from deployment and write-back. See `docs/INTEGRATION.md` for complete commands, host contracts and shareable handoff messages.

## Classification research loop

- Read `run.classificationReview`. At `awaiting_research`, call `classification({job,action:"list"})`. For each request use host search, primary sources or reliable archival material. Disambiguate location, building or campus and construction phase. When a design name is fictional, investigate its recorded real-world prototype. An unlocated name can remain ambiguous. Complete searches for all requests before involving a human.
- Evaluate three peer axes in order. Establish **category** from the identified use. A claimed landmark requires a defined scope and documented recognition role, recorded in `landmarkRole:{scope,reason,sourceIds}`. Use that object boundary to evaluate **space** from plans and connections. Use those findings to evaluate **design** from construction, alteration and attributable design features. Explain the inference per axis. Earlier findings inform later ones without becoming their parent categories.
- `value` is the primary design and `detail` refines it. For an individually documented part, record an additional orientation at `secondary:[{value,detail?,part,reason,sourceIds}]`. Secondary values share the primary design vocabulary. For instance, an adaptive reuse might retain an ancient hall. Its ancient classification belongs to that particular hall. A contemporary building that quotes traditional roof or courtyard forms can record those at `influences:[{value,part,reason,sourceIds}]`. Do not infer surviving historic fabric from resemblance alone.
- Submit `{job,action:"submit",revision,hash,reviewer,records:[{id,searches:[{query,outcome}],study:{subject,sources,axes,uncertainty}}]}` to `classification`. Bind the current revision and board hash. Use the exact subject from the request. Each source needs `id,title,note` and either an HTTP(S) URL or an identifiable archival citation. Each supported axis needs `{value,reason,sourceIds}`. Look at the complete working example in `examples/quay.json`. For a missing axis omit the claim, write the remaining question in `uncertainty[axis]`, and record the actual search outcomes. If the search service failed, keep the research pending and report the service error. An exhausted investigation and a service failure have different consequences.
- Submissions can be split across several calls. Use the new hash after each. Inspect `workflow` after a successful submission. At `awaiting_human`, call `classification({job,action:"open"})` once for the batch on a desktop host. On a headless host supply the exported classification sheet to the reviewer. Leave the decisions to the reviewer. At `ready`, continue the configured stage approvals. People can optionally inspect all resolved classifications in the same review window. The CLI accepts submitted JSON via `classification --job JOB --packet FILE`. Research receipts and human corrections appear under `status --history` and the export manifest.

