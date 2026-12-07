# Releases

How a version of the web app is numbered, checked and published as an image.

The web app uses [Semantic Versioning](https://semver.org/). A release is a Git tag `vX.Y.Z`, or `vX.Y.Z-rc.N` for a pre-release, on a commit of `main`. Releasing the platform that pins this image is described in the [TOSCA repository](https://github.com/digitalcityscience/TOSCA).

## Workflows

| Workflow | Runs on | Does |
|---|---|---|
| `.github/workflows/ci.yml` | Pull requests, pushes to `main` | Secret scan, lint, unit tests, production build, image build, and the smoke test `scripts/ci/smoke-image.sh` of the image. It pushes nothing. |
| `.github/workflows/release.yml` | A `v*` tag | Checks the tag against `package.json`, `main` and the changelog, runs lint and tests, builds amd64 and arm64 once, smoke tests the amd64 image of that build, pushes it as `ghcr.io/digitalcityscience/tosca-frontend:X.Y.Z`, and creates the GitHub Release. |

## Release a version

1. Through a pull request to `main`, set `version` in `package.json` and `package-lock.json`, and add a `## [X.Y.Z]` section to [CHANGELOG.md](../../CHANGELOG.md):

   ```bash
   npm version X.Y.Z --no-git-tag-version
   ```

2. On the merged `main`, create and push the tag:

   ```bash
   make release VERSION=X.Y.Z
   ```

   The command checks that the checkout is clean and exactly `origin/main`, that `package.json` and the changelog name this version, and that the tag does not exist. Then it creates the annotated tag `vX.Y.Z` and pushes it.

3. The release workflow publishes the image. Its summary shows the image digest.

## Rules

- A published version is never overwritten: the release workflow stops when the image tag already exists.
- No image is published from a push to `main`, and there is no `latest` tag.
- The image is built for `amd64` and `arm64`. Only the `amd64` image is smoke tested.

## Build the image locally

```bash
make image
```

`make image` uses the same Dockerfile and build arguments as CI. `IMAGE=name:tag` chooses the tag; the default is `tosca-frontend:dev`. In a running container, `/version.json` names the version and commit of the build.

## Related

- [Setup and configuration](../guides/setup-and-configuration.md)
- [Code conventions](conventions.md)
