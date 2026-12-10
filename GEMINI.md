# Gemini CLI planning and review

Use Gemini CLI for planning before substantive implementation and for review before handoff. Run it from the repository root.

## Project rules

- Read `AGENTS.md` first. Treat it as the authoritative project policy.
- Read the relevant documentation in `README.md` and `docs/`, then inspect the task-specific code.
- Preserve unrelated changes and existing functionality.
- This project is a Payload CMS and Next.js application for LocalSky. Follow Payload access-control, hook transaction, type-generation, and import-map rules in `AGENTS.md`.
- Do not assume commands or conventions from the 3twenty9cms starter apply here.

## Cost and run limits

Gemini planning and review use paid resources. Treat each run as a deliberate cost.
Prepare focused context and complete local validation before a review.
Combine related changes into one review request. Reuse completed findings instead of starting duplicate reviews.
Repeat a review only after material fixes, an incomplete review, or an explicit user request.
If Gemini reports a spending-cap limit, stop automatic retries and report the blocker.
Do not change spending limits, models, or thinking levels without user direction.

## Setup

Install the official CLI if needed:

```sh
npm install --global @google/gemini-cli
gemini --version
```

Start Gemini from this directory:

```sh
gemini
```

On first use, trust this project directory at the workspace prompt and complete Google sign-in. Keep credentials outside this repository. Check loaded context with `/memory show`.

## Planning

Before substantive implementation, ask Gemini for a plan:

```sh
gemini --approval-mode=plan --prompt 'Plan this task: <task>. Start with these reference files: <paths>. Read AGENTS.md, the relevant project documentation, and code directly relevant to this task. Return affected files, implementation steps, access-control and data-integrity risks, and focused validation. Do not implement changes.'
```

Replace `<task>` with the actual requirements and constraints, `<paths>` with the nearest references or state that no existing reference applies, and include expected behavior. Check the plan against the code and resolve material gaps before editing. Do not launch another Gemini process from inside a Gemini session; use `/plan <task>` instead.

## Review

After implementation and focused validation, ask Gemini to review the changes:

```sh
gemini --approval-mode=plan --prompt 'Review this task: <task>. Review only these changed files: <paths>. Validation results: <validation>. Read AGENTS.md and the supplied staged and unstaged diffs for those paths. Read listed untracked files directly. Inspect surrounding code or direct callers only to verify a concrete potential issue. Report actionable bugs, regressions, access-control issues, data-integrity problems, and missing tests caused by these changes. Include severity, file, line, and reasoning. Do not edit files. State explicitly if there are no findings, and list inspection limits.'
```

Replace `<task>`, `<paths>`, and `<validation>` with the task, changed files (including relevant tests and untracked files), and completed checks or checks not run. Supply sanitized diffs for the listed paths because plan mode can deny Git inspection. Exclude secrets and unrelated changes. For committed changes, provide the exact base and head revisions and limit the revision diff to the listed paths. For generated files, review the source schema or component changes and corresponding generated diff sections. Expand scope only when a concrete potential issue requires more context. Check each finding against the code, fix confirmed problems within scope, and validate after fixes. Request another focused review after material fixes. Treat Gemini output as advice, not proof that the code is correct. Report unresolved findings and validation limits at handoff.

## Execution and troubleshooting

- Start Gemini from the repository root so it can read `AGENTS.md`, `GEMINI.md`, and project files.
- Run application commands from the repository root unless project documentation says otherwise.
- Use `--approval-mode=plan` for headless planning and review. Do not use `--yolo` or auto-edit mode.
- Exclude `.env` files, tokens, keys, raw authentication settings, credential output, and raw database rows from supplied context.
- Plan mode can deny shell commands, scripts, subagents, or Git inspection. If inspection is denied, provide sanitized status, diffs, and relevant code through the prompt. Do not broaden Gemini permissions to bypass these limits.
- Wait for process completion and a substantive response. If an interactive session hangs or produces only blank output, stop it cleanly and report the blocker and omitted step.
- Do not claim Gemini completed a step without a successful response.

## Validation

Follow `AGENTS.md` and the relevant project documentation for validation. Available project commands include:

```sh
pnpm generate:types       # after Payload schema changes
pnpm generate:importmap   # after admin component changes
pnpm exec tsc --noEmit    # TypeScript validation
pnpm test:localsky        # LocalSky normalization and access tests
pnpm test:int             # integration tests
pnpm test:e2e             # browser tests
```

Choose focused validation for the change. Check Payload access control, transaction handling in hooks, generated types, and the admin import map when applicable. Report any validation that could not be completed.

## References

- [Payload CMS documentation](https://payloadcms.com/docs)
- [Gemini CLI installation](https://geminicli.com/docs/get-started/installation/)
- [Gemini CLI authentication](https://geminicli.com/docs/get-started/authentication/)
- [Gemini CLI plan mode](https://geminicli.com/docs/cli/plan-mode/)
- [Gemini CLI configuration](https://geminicli.com/docs/reference/configuration/)
