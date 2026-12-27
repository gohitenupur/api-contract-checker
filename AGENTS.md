- Before changing any file, propose a plan listing the files you will touch and wait for my approval.
- After every change, run npm run lint, npm run typecheck and npm test and show the output.

Project rules
TypeScript strict mode everywhere. No any.
Monorepo with npm workspaces: apps/api, apps/worker, apps/web, apps/mock-target, packages/shared, packages/core.
packages/core contains pure functions only: no database, no network, no environment access.
API layering: routes -> controllers -> services -> Prisma. Only services call Prisma.
All request input is validated with Zod schemas from packages/shared.
Errors use the shape { error: { code, message, details } }.
Never log or return header values, tokens or passwords.
Every new function in packages/core ships with Vitest unit tests.
Every new endpoint ships with Supertest tests: success, validation failure, no token, other user's resource.
Do not add a dependency without stating why.
After every change run: npm run lint, npm run typecheck, npm test.
Before changing any file, propose a plan listing the files you will touch and wait for my approval.
docs/plan.md is the specification. Follow it; if you think it is wrong, say so and wait.