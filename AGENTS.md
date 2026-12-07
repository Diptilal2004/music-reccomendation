# AGENTS.md

Instructions for any AI agent or contributor working in this repository.
Follow this file over generic defaults. If this file conflicts with a later
instruction from the user for a specific step, follow the user's instruction
for that step and update this file only if asked.

## Project

Hybrid music recommendation system — a final-year project.

It combines more than one recommendation approach (exact signals to be
defined in later steps). Keep the implementation understandable and
suitable for explaining in a project report / viva: prefer clear, simple
code over clever or over-engineered code.

Do not write application code unless the user asks for that step.
Creating this file was step 1; scaffolding and features come in later,
separately requested steps.

## Repository layout

Monorepo with npm workspaces. Planned layout (create only when a step
asks for scaffolding):

```text
music_reco/
  AGENTS.md
  package.json          # root: workspaces only, no app logic
  server/               # Node API
    prisma/
      schema.prisma
    src/
      routes/           # HTTP layer only
      services/         # business logic
      recommender/      # pure recommendation functions
      lib/              # e.g. Prisma client, env validation
      index.ts          # app entry point / server bootstrap
  client/               # React front end
    src/
```

- Root `package.json` contains only workspace configuration and
  convenience scripts that delegate to the workspaces. No app code at root.
- `server` and `client` are independent workspaces. Cross-workspace imports
  are not used by default; do not add a shared package unless asked.

## Tech stack

Fixed unless the user asks to change it:

| Area    | Choice                                              |
| ------- | --------------------------------------------------- |
| Server  | Node.js, Express, TypeScript, Prisma, PostgreSQL, Zod |
| Client  | React, TypeScript, Vite, Tailwind CSS               |
| Tests   | Vitest (recommender logic at minimum)               |
| Repo    | npm workspaces monorepo                             |

Do not substitute frameworks, databases, or test runners without asking.

## Non-negotiable rules

1. **TypeScript strict mode everywhere.** Both workspaces must enable
   `strict` in `tsconfig.json`. Do not loosen it.
2. **No `any`.** No explicit `any`, no implicit `any`, and no
   `// @ts-ignore` / `@ts-expect-error` / unsafe casts to work around
   typing problems. Fix the types instead. (`unknown` plus narrowing,
   or a Zod schema, is the way to handle untrusted data.)
3. **Validate all input with Zod.** See "Validation" below.
4. **Respect the server layers.** Routes call services; services call
   Prisma. Nothing skips a layer (see "Server architecture").
5. **Recommender code is pure.** See "Recommender".
6. **Keep it simple.** No microservices, Redis, queues/job workers, or
   ML libraries. No extra infrastructure or dependencies unless the user
   asks first. Prefer standard library / already-installed dependencies
   and straightforward SQL-backed logic.
7. **Only do the step asked for.** Do not scaffold, add features,
   refactor, or "improve" things beyond the current step's scope.
   If something needed is ambiguous, ask or state the assumption —
   don't silently expand scope.

## Server architecture

Dependency direction — never reverse or skip it:

```text
routes  ->  services  ->  Prisma (PostgreSQL)
```

- **`server/src/routes/`** — HTTP only: parse the request, validate with
  Zod, call one service function, send the response (status + JSON).
  No business logic, no Prisma calls, no recommendation maths here.
- **`server/src/services/`** — business logic: fetch what is needed via
  Prisma, turn it into plain typed inputs, call the recommender, shape
  the result for the route. Services are the only layer that talks to
  Prisma.
- **Prisma** — data access only. The Prisma Client instance lives in one
  place (e.g. `server/src/lib/prisma.ts`) and is imported by services.
  Schema lives in `server/prisma/schema.prisma`.
- Errors from services should be thrown as typed/known errors and turned
  into HTTP responses in routes (or a single error handler), not leaked
  stack traces or raw Prisma errors to clients.

### Recommender

All recommendation logic lives in `server/src/recommender/`.

- **Pure functions only:** same input -> same output, no side effects.
- **No database, HTTP, Express, or Prisma imports** in this directory,
  and no calls out to any external service. If data is needed, it is
  passed in as a plain typed argument by the calling service.
- Inputs and outputs are explicit TypeScript types (inferred from Zod
  schemas where validation is needed). No `any`, no untyped payloads.
- Deterministic behaviour: same inputs in tests must always give the
  same outputs. Avoid hidden randomness, `Date.now()`, etc. inside
  recommender functions unless the value is passed in as an argument.
- Keep individual functions small and named for what they compute
  (e.g. scoring, ranking, combining hybrid signals).

### Validation (Zod)

- Validate **all** input at the boundary with Zod schemas:
  - request bodies, query parameters, and route params on the server;
  - environment variables at startup (fail fast with a clear message,
    documented in `.env.example`);
  - API responses on the client before use, if the client schema-checks them.
- Parse, don't trust: handlers receive the parsed/inferred type from
  `schema.parse(...)`, never the raw unvalidated `req.body` etc.
- Recommender inputs are typed; validate at the service/route boundary
  before calling recommender functions. Pure recommender functions
  themselves do not need Zod unless a step explicitly asks for it.
- Keep schemas next to the layer that uses them (route schemas near
  routes, env schema in `lib/`). Reuse a schema instead of duplicating it.

## Client

- React + TypeScript + Vite + Tailwind, in `client/`.
- Strict mode and no-`any` rules apply here too.
- The client talks only to the server HTTP API. No direct database
  access, no Prisma, no recommender imports.
- API calls go through a small typed layer (e.g. `client/src/api/`);
  components should not scatter raw `fetch` calls with untyped responses.
- Keep components small and presentation-focused; recommendation logic
  belongs on the server, not in the client.

## Testing

- **Vitest tests are required for recommender logic** in
  `server/src/recommender/` (e.g. `*.test.ts` next to the code or in a
  `__tests__/` folder — pick one convention when scaffolding and stay
  consistent).
- Recommender tests use plain in-memory fixture data — no database, no
  HTTP, no network. This is possible because recommender functions are pure.
- Tests should cover the normal case and obvious edge cases (empty
  inputs, single item, ties, missing signals) for each function.
- Add tests for services/routes only when a step asks for them or when
  they are cheap and directly cover the change; don't build a large
  test infrastructure (no Redis/queues/test containers) for this project.

## Simplicity and scope limits

Explicitly out of scope unless the user asks later:

- Microservices, Docker orchestration beyond what a step asks for,
  Redis, message queues, background workers, websockets.
- ML libraries (e.g. TensorFlow.js, scikit-learn, embeddings/vector DBs)
  and training pipelines. Hybrid ranking here means combining simple,
  explainable signals in TypeScript.
- Authentication/user-management systems, payments, or any feature not
  in the current step.
- New npm dependencies generally: ask first. "It makes this shorter" is
  not sufficient reason for a final-year project codebase.

Also:

- Never commit secrets. `.env` is git-ignored; provide `.env.example`
  with placeholder values only.
- Do not initialise git, create commits, or push unless asked.
- Do not reformat or rewrite unrelated files as part of a step.

## Code style

- TypeScript ESM as configured by the scaffolded projects; match the
  existing config rather than inventing a new one mid-step.
- Explicit types on public function signatures (services, recommender,
  API client functions). Let inference handle obvious locals.
- Small functions, descriptive names, comments only where the *why*
  isn't obvious. Code should be explainable in a viva.
- Consistent naming across layers: routes name endpoints, services name
  actions/results, recommender functions name computations.

## Workflow — every step

1. Do **only** the step the user asked for. Restate briefly what you
   understood if the step is ambiguous, then proceed or ask.
2. Make the smallest change that completes the step.
3. **At the end of every step, run type-check and tests** and report
   the results honestly (pass/fail, failures verbatim). If a check
   cannot run yet (e.g. nothing scaffolded), say so explicitly instead
   of implying it passed.
4. **Tell the user how to verify:** the exact commands to run, what
   should happen, and what output/error indicates success.
5. Stop. Do not start the next step unasked.

### Verification commands (once scaffolded)

Use the workspace scripts; if script names differ from these, update
this section when scaffolding:

```bash
# Type-check (strict, no emit)
npm run typecheck -w server
npm run typecheck -w client
# or, from the repo root, if a root script delegates to both:
# npm run typecheck

# Tests (Vitest)
npm test -w server
npm test -w client        # if client tests exist
# or from the repo root, if defined: npm test
```

Manual verification, when a step adds a running feature, should also
include: how to start the server/client, the URL or request to try,
and the expected response.

## Definition of done for a step

- [ ] Only the requested step was implemented; no app code beyond it.
- [ ] TypeScript strict mode passes with no `any` introduced.
- [ ] All new input is validated with Zod.
- [ ] Layering respected: routes -> services -> Prisma; recommender pure.
- [ ] Vitest tests added/updated for recommender logic touched.
- [ ] Type-check and tests were actually run; results reported.
- [ ] User told exactly how to verify (commands + expected result).
