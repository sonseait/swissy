# Container image configuration

## GitHub Container Registry

The **Publish container** workflow builds the root `Dockerfile` for `linux/amd64` and pushes `ghcr.io/<owner>/<repository>:latest` on every push to `main`. It can also be run manually from the **Actions** tab on `main`.

The workflow uses the repository's `GITHUB_TOKEN` with `packages: write`; no extra secret or `build/.env` is needed. If push access is denied for an existing package, grant this repository write access under the package's **Manage Actions access** settings.

To pull, replace the sample repository path with your lowercase GitHub owner and repository. Authenticate to GHCR first if the package is private.

```sh
IMAGE=ghcr.io/example-org/swissy:latest
docker pull "$IMAGE"
```

## Local Compose build

The Dockerfile lives at the repository root; Compose configuration lives in `build/`.
Compose resolves the build context to the repository root.
Create the local env file once, then validate and build:

```sh
cp build/.env.example build/.env
docker compose --env-file build/.env -f build/compose.yaml config --quiet
docker compose --env-file build/.env -f build/compose.yaml build
```

The image reference is `${REGISTRY}/${PROJECT}/swissy:latest`. The image name
`swissy` and tag `latest` are fixed in Compose; only the registry and project
are configurable. Set `REGISTRY` to a registry host (optionally with a port,
without a URL scheme) and `PROJECT` to its namespace in `build/.env`.
The example values are fictitious and must be replaced for publishing.

`BUILD_PLATFORM` defaults to `linux/amd64`. The env file is ignored by Git,
and env files and local data are excluded from the Docker build context.

To build and push, set the destination through your environment:

```sh
docker compose --env-file build/.env -f build/compose.yaml build
docker compose --env-file build/.env -f build/compose.yaml push
```

Configure `REGISTRY` and `PROJECT` and authenticate with your registry first.
Environment variables override values in `build/.env`.

