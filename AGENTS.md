# Repository Instructions

This repository is the BridgePoint Shopify app. Prefer existing app patterns and keep release-facing changes tightly scoped.

## Shopify AI Toolkit

- Keep `shopify-plugin@shopify-ai-toolkit` enabled for this repository. The repo-local Codex config also keeps `shopify-dev-mcp` available.
- For Shopify-specific implementation, review, or release work, use the Shopify AI Toolkit before relying on memory.
- Call `learn_shopify_api` first for the relevant surface and reuse its `conversationId` for follow-up Shopify tools.
- Use `use-shopify-cli` context for app config, extension config, Shopify CLI, deploy, and validation workflow questions.
- Use `admin` context for Admin GraphQL design, and validate generated Admin GraphQL with `validate_graphql_codeblocks`.
- Use the relevant Polaris or extension context when changing App Home or UI extension code, and validate generated Shopify component code with `validate_component_codeblocks`.
- Use `app-store-review` context before release-readiness or App Store submission checks.

## Project Checks

- Main config: `shopify.app.bridgepoint.toml`
- Development command: `npm run dev:bridge`
- Canonical local quality gate: `npm run check`
- Release config validation: `npm run release:validate-config`
- Release environment precheck: `npm run release:precheck`
- Full local CI parity check: `npm run ci:local`

## Engineering Guardrails

- Treat `docs/engineering-guardrails.md` as the source of truth for how development rules are enforced.
- Do not rely on this file or a prompt alone for a rule that can be decided mechanically. Encode it in ESLint, TypeScript, tests, repository scripts, or CI.
- Run `npm run check` before handing off code changes. Fix failures instead of describing them as review notes.
- Keep AI and human review focused on requirements, design, impact, edge cases, and justified exceptions.
- When the same objective review comment recurs, propose or add an automated guardrail and document it in the guardrail inventory.
