# Agent instructions

## Commits

- Enable the repository pre-commit hook once per clone: `git config core.hooksPath .githooks`.
- Use Conventional Commits (`feat`, `fix`, `refactor`, `docs`, `test`, `style`, `chore`, `ci`).
- Run `npm run typecheck`, `npm run lint`, `npm run format:check`, and `npm test` before committing.

## Releases

- Bump `package.json` and `package-lock.json` with `npm version <x.y.z> --no-git-tag-version`.
- Move the entries under `## [Unreleased]` in `CHANGELOG.md` into a new `## [X.Y.Z] - YYYY-MM-DD` section.
- Commit only `package.json`, `package-lock.json`, and `CHANGELOG.md` as `chore: release vX.Y.Z`, then push an annotated `vX.Y.Z` tag so `.github/workflows/release.yml` publishes to npm and creates the GitHub release.

## Conventions

- Follow [CONTRIBUTING.md](CONTRIBUTING.md) for prerequisites, checks, and layout.
- Keep `src/` and `test/` free of `let`, `delete`, and unsafe type assertions (`oxlint --deny-warnings` enforces this).
