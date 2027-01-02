# AGENTS.md

## Project overview

- Read `ARCHITECTURE.md` before making architectural changes or moving responsibilities between components, tasks, controllers, and shared source helpers.

## Roku reference

- https://github.com/rokudev/samples
- https://developer.roku.com/en-au/docs/references/references-overview.md

## Feature documentation

- Track feature behavior and design decisions in feature-specific Markdown files under `.docs/feature/`.
- When adding or changing feature behavior, update the corresponding feature document. If no document exists, create one that documents the behavior being added or changed.
- Keep `.docs/feature/README.md` updated with a table-of-contents entry for every feature document.

## Roku XML style

- Prefix literal XML color values with `0x`, such as `color="0xF3F7FBFF"`.
- Use dash-case for image filenames, such as `star-rating.png`; do not use underscores in new image filenames.

## BrighterScript style

- Assign color fields with integer hex literals, such as `m.title.color = &h0F1A2AFF`, not string values like `"0x0F1A2AFF"`.
- Do not use `FormatJson()` for outbound API request bodies. Roku lowercases JSON object keys during serialization, which breaks case-sensitive API fields.
- Call Jellyfin endpoints through named helpers in the appropriate `JellyfinApi` namespace module under `features/api/jellyfin/`, such as `JellyfinApi.Playback.GetSubtitleCues(request)`. Reuse an existing helper or add one for a new endpoint. The helper owns the endpoint path, path-parameter encoding, and call to `JellyfinApi.Get`, `Post`, or `Delete`. Tasks and components call the helper.
- API response fields are PascalCase; access API data with PascalCase field names such as `item.CollectionType`, not mixed fallback expressions like `FirstNonEmpty([item.CollectionType, item.collectionType], "")`.
- For date or time formatting/parsing helpers, use the existing functions in `source/DateTime.bs`; add new shared date helpers there instead of creating component-local date formatting functions.
- For numeric conversion, always use `Number.ToInteger(value, fallback)` and `Number.ToFloat(value, fallback)` from `source/Number.bs`. Do not use raw `int()`, `Val()`, or direct float casts in component or task code unless there is a specific documented reason.
- Use a string-valued enum when repeated production literals form a closed set of modes, commands, states, statuses, or types, especially when the values cross component or request/response boundaries. Do not create enums for incidental prose, identifiers, one-off values, open-ended inputs, or unrelated strings that merely happen to repeat.
- Preserve existing runtime values when replacing literals with enum members, and define the enum in a namespace named for its responsibility, such as `TaskControl.Command` or `Playstate.Status`. Keep unrelated contracts separate even when they share values such as `"start"` or `"stop"`.
- The shared overlay routing enum is the exception. Define request IDs in the top-level `Overlay` enum under `features/overlay/helpers/Overlay.bs` and reference them as `Overlay.ManageArtwork`, for example.
- Verify literal-to-enum refactors as exact one-to-one mappings. Keep literal test expectations when they independently validate an external Roku or API contract instead of changing those assertions to the enum under test.
- Always invoke SceneGraph interface functions with `node.callFunc("functionName", ...)`.
- Do not use BrighterScript's `node@.functionName(...)` syntax. Zero-argument calls have caused runtime argument and type failures despite passing compilation.

## BrighterScript naming

- Use meaningful, domain-specific names for variables and parameters that describe what the value represents, rather than generic names such as `number` or `name`. For example, use `channelNumber` and `channelName` for a LiveTV channel. Avoid names that collide with namespaces, including namespaces introduced through transitive imports; BrighterScript names are case-insensitive.
- Put shared helpers under `/source` in a namespace named for their responsibility. Qualify calls across namespace boundaries, such as `AuthStore.Load()` or `PlaybackProgress.GetTicksFromItem()`. Within the same namespace, prefer unqualified calls unless explicit qualification is needed to resolve ambiguity.
- Name public namespace members in PascalCase without repeating the namespace in the member name.
- For namespace helpers that are internal to a single file, use a leading `__` prefix, such as `__GetCollapseSeriesQueryValue()`.
- Component-local functions in `components/` are not namespace members; name them by their local behavior in lower camel case, such as `initStyle`, `onKeyEvent`, or `colorString`.

## Development-cycle verification gate

- The user owns the development-cycle boundary. Treat the cycle as open until the user explicitly declares it complete or explicitly requests verification.
- Completing an implementation, finishing a conversational turn, or being asked to implement a plan containing verification steps does not close the cycle or authorize running those steps.
- During an open cycle, implement changes, write or update tests, and review code and diffs. Do not run tests, test builds, production builds, compilation, automated validation, function-header checks, whitespace-check commands, UI automation, screenshot verification, device checks, or deployments without an explicit user request for that action.
- Do not infer an exception because a check is focused, quick, useful, required by another section or skill, or would resolve runtime uncertainty. Describe the uncertainty and defer the check. Do not repeatedly ask to run deferred checks.
- An explicit request for one check authorizes only that check; it does not close the cycle or authorize broader verification.
- When the user declares the cycle complete or requests comprehensive verification, run the applicable checks described below and resolve failures. Until then, report implementation progress and deferred verification without claiming the cycle is complete or treating deferred checks as a blocker.
- This gate governs verification timing throughout this file, ARCHITECTURE.md, and repository skills, including instructions to validate architectural moves and perform final change-set checks.

## Unit tests

- Unit tests for behavior-bearing code must provide functional coverage of observable behavior, including relevant rendering, state changes, events, focus, navigation, task requests, response handling, and boundary or error paths. Node-existence assertions are declarative smoke coverage only and must not be the sole coverage for components that contain behavior.
- Give each distinct test case or behavior its own test. Do not combine multiple test cases into a single test function.
- Place component test files in directories that mirror the production component's parent directory. Omit a redundant leaf directory when it repeats the component name, such as `components/controls/Spinner/Spinner.bs` mapping to `tests/rooibos/specs/components/controls/Spinner.spec.bs`. Preserve meaningful feature and helper directories such as `Playlists` and `Helpers/Pure`.
- Use one `<Component>.spec.bs` file per component by default. Split a component's tests only when separate files represent distinct production responsibilities; do not split suites into generic `Coverage`, `Logic`, or `EdgeCases` files.
- Format BrighterScript unit-test suites with one blank line after the `namespace` declaration, between the suite/class header and each `@describe`, after each `@describe`, between every test function, before `end class`, and between `end class` and `end namespace`.
- Within a test function, use blank lines intentionally to delineate setup, action, assertion groups, and other distinct test steps. Preserve these meaningful internal blank lines when normalizing suite-level spacing.
- When changing a file with an existing corresponding unit-test suite, update that suite to cover the changed behavior.
- Do not modify production source code or expand production interfaces solely to make a unit test possible or pass. Adapt the test to existing production behavior and boundaries. If a new unit test reveals a genuine production bug, stop and report the bug instead of silently changing production code as part of the test work.
- During active development, update functional coverage and review the scoped code and documentation changes. Run checks only when authorized by the development-cycle verification gate.
- Once the user declares the development cycle complete or explicitly requests comprehensive verification, run the full Rooibos suite on the configured development device for component or Roku behavior changes, plus applicable UI automation, and resolve failures. Documentation-only changes need a scoped diff review and whitespace check, not builds or runtime tests.
- When a Rooibos failure is caused by the test, keep the completed results, fix the test, and resume from the corrected test. Rerun that case first, then continue with the remaining cases in the original order. If Rooibos cannot select the individual case, resume with the smallest supported selection that includes it. Do not restart the full suite after each test fix.
- Before starting an authorized Rooibos run, post a progress update in chat naming the AGENTS.md Rooibos workflow and stating which tests will run. After each test fix, post another chat update before resuming. Name the corrected test and the scope of the rerun, and explain if the runner requires a broader selection. If the production-bug rule requires stopping, report the finding in chat at that point.
- A successful test build does not verify SceneGraph runtime behavior. Describe runtime uncertainties during development and defer device checks until explicitly authorized. Clearly report what was verified and what remains deferred without treating deferred end-of-cycle checks as a blocker to incremental work.
- Run device tests with `npm test -- --host <roku-host> --password "<developer-password>"`. Do not commit the developer password or place it in command examples with a real value.
- If no test change is necessary, verify that the existing tests still cover the behavior and mention that in the final response.

## Automated UI workflow coverage

- Test shortcuts are acceptable when they preserve a reachable UI state and production behavior. Do not count user-inaccessible workflows as end-to-end UI coverage; identify internal component or integration coverage separately.
- Fixture setup may configure data or control network timing before exercising a workflow. Do not use injected events or function calls to bypass UI availability restrictions within the workflow being tested.
- Apply this guidance to new or modified tests within the current task. Do not initiate a retrospective audit or rewrite of unrelated tests unless requested.

## Workspace hygiene

- Treat unrelated pending changes as user-owned or concurrent work. Preserve them, do not reformat or revert them, and scope reviews and verification to the requested work.
- Generated output belongs under `build/` and `out/`; do not treat generated files there as source changes.

## Repeated fixes and workflow design

- Treat successive code reviews that keep uncovering related issues in the same feature or workflow as a signal to reassess implementation cohesion. Proactively identify this pattern; do not wait for the user to suggest a refactor.
- Before continuing with isolated fixes, determine whether the findings are independent bugs or share a structural cause, such as fragmented state ownership, competing writers, duplicated transitions, or bypassed canonical paths.
- When a shared structural cause is evident, recommend a bounded refactor alongside the findings. Explain the evidence, proposed ownership and transition changes, scope, tradeoffs, and workflow-level regression coverage. Do not recommend refactoring solely because a file is large or several unrelated bugs exist.
- Avoid an indefinite patch-and-review loop. Establish explicit behavioral acceptance criteria and coverage for interactions between components; distinguish source-review conclusions from runtime verification.
- Give each function one coherent responsibility, and name it for that responsibility. Separate distinct operations—such as loading editor data versus saving account changes—when combining them obscures their behavior or failure handling.
- Apply this proportionally. A function may contain substantial logic, branching, validation, and multiple steps needed to complete one task. Length, multiple API calls, or several side effects alone do not justify splitting it.
- Extract helpers when they clarify a meaningful operation, isolate reused logic, or make orchestration easier to follow. Avoid trivial wrappers, one-use objects for fixed values, and fragmentation that forces readers to jump between functions to understand a straightforward operation.
- For bugs spanning handlers, asynchronous responses, persistence, focus or navigation, or rendering, trace the complete workflow before changing code: identify the canonical state, its owner, every writer and reader, and the events that advance the workflow.
- When an earlier fix for the same behavior fails or exposes another inconsistency, pause before adding another localized workaround and assess whether state ownership or transitions are fragmented.
- Before a third attempted fix in the same workflow, explicitly map the event sequence, competing state, bypassed owners, and obsolete prior fixes; then decide whether a canonical commit path, reconciler, or state machine is warranted.
- Prefer one canonical representation and one owner for each side effect. Route derived-state synchronization through a single path.
- Test stateful asynchronous workflows across relevant event orderings, persisted-state restoration, failures, cancellation, repeated events, unavailable focus targets, and mode transitions.
- After introducing a cohesive mechanism, perform one bounded cleanup review for bypasses and orphaned code, then stop redesigning once ownership is clear and behavior is covered.

## SceneGraph architecture

- When a component `init()` grows beyond simple orchestration because it contains substantial node lookup or observer registration, extract those responsibilities into `initReferences()` and `initHandlers()` and keep `init()` focused on initialization sequencing.
- For field handlers that depend on references or state established in `init()`, register observers in script after those dependencies exist instead of declaring XML `onChange` callbacks. Explicitly process current field values after registration so values assigned earlier are not missed. Do not call `init()` from handlers to recover missing state. Controls rendered explicitly by consumers do not need an initial placeholder render. See [.docs/feature/list-item-initialization.md](.docs/feature/list-item-initialization.md).
- Test initialization-related observable behavior with fresh production component instances rather than directly calling `init()` or invalidating shared component state; generated Rooibos components have their own initializer.
- Keep `MainScene` focused on app-shell orchestration: top-level visibility, routing between major surfaces, global focus recovery, and app exit handling.
- Show app-level acknowledgment messages through `source/ui/AppMessage.bs` (`AppMessage.Show`, `AppMessage.Dismiss`). MainScene owns message state and return focus; a dedicated top-level OverlayHost presents MessageDialog without replacing an underlying feature dialog. Use these helpers only from component scripts because they depend on `m.top`. Keep progress in Spinner and empty states within their owning page. Dismiss messages during navigation or explicit retries, never from unrelated successful background responses.
- Prefer putting feature-specific API tasks, response handling, local loading state, and local navigation state inside the component that owns that feature. For example, Library should own library loading/drilldown, HomePage should own personalized shelf loading, Player should own playback session requests, and auth/session persistence should live in an auth-focused controller rather than in `MainScene`.
- Component-to-`MainScene` communication should be narrow and event-like: selected item, auth error, close requested, or a completed high-level action. Avoid bubbling low-level task requests through `MainScene` when the originating component can own the task safely.
- For custom dialogs, prefer a feature dialog component that extends `components/controls/Dialog` directly, plus a separate content component mounted through `contentComponentName`. Put each dialog/content file pair in its own subdirectory under the feature folder. Dialogs that should cover the header and current page must be launched through the top-level `OverlayHost`; pages should emit a narrow `overlayRequested` assocarray and `MainScene` should route the request to `OverlayHost`. See the repo skill `.codex/skills/roku-dialog-overlays/SKILL.md` for the full pattern.
- For repeatable SceneGraph event fields, prefer `type="boolean"` with `alwaysNotify="true"` over integer counters. For repeatable events that need payload data, use the payload type (such as `assocarray`) with `alwaysNotify="true"` rather than adding a synthetic `counter` field. Keep counters only when the number itself is meaningful or needed for async request/response correlation.
- Pass session context down as explicit request data (`server`, `token`, `bookLibraryId`) instead of letting child components read global scene state.
- Do not add defensive `invalid` checks around required XML child nodes after `findNode()` when the component owns that XML and the node should always exist. Let missing required nodes fail loudly instead of hiding structural mistakes. Reserve `invalid` checks for optional nodes, dynamic children, cross-component references, or data that can legitimately be absent.
- When adding component variables, group two or more conceptually related values into a named state object instead of leaving them as separate loose `m.*` fields. When adding a new variable or changing an existing one, review the component's variable list for new grouping opportunities.
- Extract shared pure logic into `/source` helpers when it is reused or when keeping it in a component would make the component responsible for unrelated calculations. Avoid abstractions that only replace one clear local boolean or one obvious call site.
- After each architectural move, run validation before continuing so boundary mistakes are caught while the change is still small.

## Commenting Style

- Add an inline code comment when an operation's purpose or intent is not readily
  apparent from the code itself and the comment would materially improve
  understanding. Do not add comments that merely restate self-evident operations.
- Add a comment header immediately above every named `function` or `sub` definition in production `.bs` and `.brs` files under `components/` and `source/`, including namespace members and class methods. Use the three-line format below, optionally extended with a documentation section. Anonymous callbacks, unit tests, and generated files are excluded.
- Indent all header and documentation comment lines to match the declaration, using spaces.
- Line 1 must be `'` followed immediately by dashes, extending to the 80th column with no space before the first dash.
- Line 2 must be `' ` followed by the namespace-qualified name for namespace functions, such as `Number.ToFloat` (including the full namespace path for nested namespaces). For component-local functions, global functions, and class methods, use the exact declared name, such as `initReferences` or `write`, without a component or class prefix. Preserve the declared spelling and casing.
- Line 3 must match line 1 exactly.
- An optional documentation section follows line 3 and may contain descriptions, examples, or both; no `Example:` prefix is required. Prefix each documentation line with `' ` (or a lone `'` for an empty comment line), matching the declaration's indentation. Close the documentation section with another separator matching line 1. Do not include blank source lines or code inside the section. Place examples inside this header block, not above it, and preserve existing example text and surrounding explanatory comments.
- The final separator must immediately precede the function declaration, with no blank lines between them.
- Run `npm run validate:function-headers` to check this rule. `npm run validate` also runs it before compilation, so build, package, and deploy fail on header violations.
- The checker audits all production functions. Fix invalid headers rather than weakening the check to make validation pass.

## Code reviews

- Review the pending diff against `HEAD` unless the user specifies another base or scope. Focus on regressions introduced or exposed by the change and identify preexisting issues as such.
- Review every file in scope individually, including new and untracked files. Check each file's changes in context for correctness, responsibility, leftover code, and relevant coverage. For renamed or deleted files, check references that may still point to the old path.
- Review the change set as a whole. Trace the callers and consumers needed to verify the affected workflows, especially where the changes cross state, event, or component boundaries. Report actionable findings from both passes.
- For stateful changes, trace a reachable workflow from the initiating action through the state owner, event consumers, and reload from storage or the server when relevant. Check stale responses, duplicate events, and navigation during a request when the changed workflow makes those sequences reachable.
- **Verify UI reachability.** Before reporting a user-facing bug, identify the actions a viewer can take from a reachable screen and trace them in order. Account for focus, modal dialogs, navigation, and teardown that runs before the next action becomes available. For a timing issue, identify what can trigger the second operation while the first is still pending. A direct handler call or a test that forces two states to coexist establishes a user-facing finding only if production code can produce the same sequence.
- If a required action is unavailable or an intervening transition prevents the scenario, drop the finding. If reachability is uncertain, state the specific uncertainty only when it warrants verification. A speculative sequence alone does not justify a fix or a check-in blocker. For background workflows, trace the actual production event or callback that can trigger the sequence.
- Report each finding with severity, file and line, the scenario that exposes it, and its concrete consequence. Identify missing regression coverage separately from confirmed bugs. If nothing actionable is found, say so.
- On re-review, verify the fixes and trace the interactions they changed. Expand the review when the diff or a reachable call path warrants it.
- Review source and diffs only unless the user explicitly authorizes a check under the development-cycle verification gate. Make fixes only when the user requests them.

### Design and cleanup

- **Orphans.** Look for code, fields, observers, tasks, helpers, tests, and documentation left behind when a caller or workflow moves. Check XML bindings, `callFunc` targets, and observer names alongside direct references before recommending removal.
- **Repeated patches.** When several fixes touch the same workflow, trace its state owner, writers, readers, and event order. If the fixes share a structural cause such as competing writers or duplicated transitions, propose one bounded redesign. Name the proposed owner, the paths it replaces, and the regression coverage that establishes when the work is done.
- **Refactoring opportunities.** Look for small, behavior-preserving changes that simplify the affected workflow, such as consolidating duplicated transition logic, reusing an existing API, or removing indirection that obscures ownership. Explain what gets simpler and which behavior the refactor must preserve. Report optional improvements separately from defects.
- **Function responsibility.** A function should carry out one coherent operation. Flag unrelated responsibilities when they obscure ordering, side effects, or failure handling. Keep the steps of a coherent operation together when that makes the behavior easier to follow.
- **Component responsibility.** Check that feature components own their state, requests, and rendering decisions. MainScene owns routing, top-level visibility, and focus restoration. Flag decisions that cross ownership boundaries or are made independently by multiple components.
- **Helpers.** Reuse an existing helper when it expresses the same rule. Extract shared pure logic into `source/` when multiple consumers need it. Keep component-specific orchestration local. Flag helpers that duplicate a rule, hide a side effect, or wrap a single clear operation without clarifying it.

## Final change-set review

- Before declaring work complete, review the entire task change set against every applicable rule in this file, including newly created and untracked files. Do not limit this review to the last edited file or assume passing compilation covers coding conventions.
- Run the function-header check and `git diff --check`; inspect new files as well as the tracked diff. Fix violations introduced by the task without modifying unrelated user-owned work.
- Review architecture and state ownership, naming, comments, documentation, and behavioral test coverage separately from automated checks. Verify required runtime tests were actually run and distinguish existing baseline failures from new failures.
- In the final response, summarize the checks performed and disclose any remaining rule exceptions or verification gaps. Do not claim compliance for checks that were not performed.
