# ATCMH Frontend

## Development

- Use Node.js 24 and run `npm ci` from this directory to install the locked dependencies.
- Develop natively on Windows or macOS. Use the configured remote app services for normal development.
- Follow nearby TypeScript, React and CSS conventions. Respect Next.js server/client boundaries and keep credentials server-side.
- Verify changes to shared authentication and API contracts against the corresponding backend. Keep unrelated working-tree changes intact.

| Task | Command |
| --- | --- |
| Next.js development server | `npm run dev` |
| Full source test suite | `npm test` |
| List discovered tests | `npm test -- --list` |
| Focused test file | `node --import tsx --test <test-file>` |
| ESLint | `npm run lint` |
| TypeScript | `node node_modules/typescript/bin/tsc --noEmit --incremental false` |
| Next.js production build | `npm run build` |
| Start the built application | `npm run start` |

- Use the test tsconfig for direct JSX test runs. See [Testing](TESTING.md) for setup and test discovery.
- Run checks appropriate to the affected behavior. Use the full suite for cross-cutting changes and report focused runs separately.

## Shared engine and legal documents

- Standalone Sweatbox maintains the shared engine. `scripts/sweatbox-engine-lock.json` pins its committed revision and file hashes.
- Use a sibling `../Simulator` checkout or set `SWEATBOX_ENGINE_CHECKOUT` to its path. Make shared engine changes upstream and update the lock to a reachable commit with matching hashes.
- `npm run sweatbox:engine` verifies and prepares the ignored engine files in `src/simulator`. Development, production builds, runtime startup and the full test runner prepare them automatically.
- Docker stages the same pinned files under `build/sweatbox-engine`. Keep ATCMH-specific UI and adapters in the frontend.
- `PRIVACY.md` and `TERMS_OF_SERVICE.md` are canonical application sources and test inputs. Keep policy revisions aligned with `docs/simulator-policy-receipt.json` and backend consent metadata.
- Run `tests/privacy-source.test.mjs` and `tests/terms-source.test.mjs` for policy changes. See the [simulator overview](src/simulator/README.md) for the workspace and data tools.

## Release workflow

- Publish and deploy only within the authorized release scope. Use [the release workflow](docs/release-workflow.md) for gates, image mappings and credentials.
- Set the matching `package.json` and `package-lock.json` versions using the Europe/London `YY.M.patch` convention. Never reuse a published tag.
- Run `npm run release:check` and `npm run release:qa` to validate the source, build locally for `linux/amd64` and test the exact image. Verify static asset continuity and use synthetic data for browser QA.
- Use `npm run docker:build` for a local image build. `npm run docker:push` builds and publishes locally.
- For a checked release, use `npm run release:publish` to push the tested image with the versioned and `latest` tags.
- After publication succeeds, use `npm run release:deploy` for the authorized Portainer stack. Verify its identity, preserve configuration and request a fresh image pull.
- Verify the deployed image, container health and public behavior. Keep backend startup historical backfill disabled.
- Keep credentials and recovery snapshots outside Git.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
