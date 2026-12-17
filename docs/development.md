# Local development

Install Go 1.26+, Node.js 24+, and pnpm. From the repository root:

```sh
make web-install
make run
```

Open <http://localhost:8080>. The local run command builds the UI if needed, stores data in `./data/swissy.db`, and listens for SMTP on port `2525`. To customize settings, create `.env` from `.env.example` if it does not already exist. See [runtime configuration](configuration.md) for variable precedence and email setup.

For frontend hot reload, keep `make run` running and use `make web-dev` in another terminal. Vite serves the UI at <http://localhost:5173> and proxies `/api`, `/hook`, and `/p` to the Go server.

## Build and check

```sh
make build
go test ./...
go vet ./...
git diff --check
```

The React, Vite, and Mantine frontend builds into `internal/web/dist` and is embedded into `bin/swissy`. Use `make web-build` to type-check and build just the UI. See [container build instructions](containers.md) for image builds.

For README screenshots, use a fresh local database, a clean browser profile, and fictitious data. Capture after the sample records have loaded; never use a workspace with real credentials or payloads.
