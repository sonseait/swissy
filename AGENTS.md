# Working rules

## Go

- Use the existing `net/http`, SQLite, SMTP, Viper, and S3 facilities; reuse handlers, store methods, and helpers before adding dependencies.
- Format changed Go files with `gofmt`. Use lowercase package names and lowercase underscore-separated filenames; follow Go initialisms such as `ID`, `HTTP`, and `URL`.
- Group imports as standard library, external dependencies, then `swissy/...`, separated by blank lines.
- Use self-explanatory names and cohesive functions. Avoid duplicated logic, speculative interfaces, and unnecessary wrappers.
- Return errors from reusable code; add operation context with `%w` when wrapping. Keep fatal logging at application startup boundaries.
- Pass request contexts to database and object storage operations. Validate HTTP methods, identifiers, payload sizes, and decoded inputs before side effects.
- Close SQL rows and check `rows.Err()`. Release resources with `defer`; stop timers and unsubscribe SSE listeners when their requests end.
- Keep SQL values parameterized. Coordinate schema changes with existing SQLite data and preserve API field names unless changing the contract deliberately.
- Comment non-obvious constraints and decisions; omit comments that restate code. Preserve legal notices and tooling directives such as `//go:embed`.

## Frontend (`web/`)

- Use React + TypeScript + Vite + Mantine v10 alpha with `pnpm`; build output goes to `internal/web/dist` and is embedded into the Go binary.
- Preserve the Aurora design system (warm terracotta accent, dark espresso & light peach-blush themes) via `web/src/theme.ts` and `web/src/styles/aurora.css`.
- Use Hugeicons (`@hugeicons/react` + `@hugeicons/core-free-icons`, Stroke Rounded) for all UI icons; verify icon names against the installed package.
- Sanitize user-authored HTML with DOMPurify before rendering; avoid untrusted `dangerouslySetInnerHTML`.
- Keep components cohesive, typed with strict TypeScript, accessible (semantic buttons, labels, `aria-label` on icon-only controls), and clean up timers/SSE streams in `useEffect`.

## Commands

- Install frontend deps: `make web-install`; dev UI with API proxy: `make web-dev`; build UI: `make web-build`.
- Run locally: `make run` (HTTP on port 8080, SMTP on 2525, SQLite at `./data/swissy.db`; loads `.env` via Viper).
- Build full binary (UI + Go): `make build`. Run `make tidy` only when changing Go dependencies and review module diffs.
- Check changes: `pnpm --dir web build`, `go test ./...`, `go vet ./...`, and `git diff --check`.
- Build containers directly: `docker compose --env-file build/.env -f build/compose.yaml build`; initialize the env file using [container instructions](docs/containers.md).
- Keep Docker commands out of the Makefile. Keep the Dockerfile at the repository root and the image suffix fixed as `swissy:latest`; configure registry/project through `build/.env`.

## Documentation

- Keep product features in [README.md](README.md), runtime settings in [configuration](docs/configuration.md), and container workflows in [container instructions](docs/containers.md) aligned with changes.
- Keep detailed local setup and verification instructions in [development](docs/development.md).
