# Contributing

## Branches

- `develop` is the default branch. All pull requests target it.
- `main` only receives releases and hotfixes.
- Work on a short-lived branch from `develop`, e.g. `feat/…`, `fix/…`, `chore/…`, `docs/…`.

## Pull requests

- One kind of change per pull request: behaviour, removal, tooling, move, restructuring, tests, documentation or configuration. Reviewers can then check each change against its kind. The pull request template asks for it.
- Behaviour changes start with a commit that adds a failing test; the change follows in the next commit.
- Name the requirements the change touches. Behaviour that spans frontend and backend is specified in `vitruv-tools/vitruv-devwebhub-specs`.
- Code is split into npm workspaces with fixed dependency rules; see [docs/packages.md](docs/packages.md).
- A pull request that moves code into a package gets the label `kind: move` and has three commits: scaffold, `git mv` only, imports only. An optional first commit may add tests for the moved files. CI checks this.
- CI must pass. Locally, run:

    ```shell
    npm ci
    npm run format:check
    npx eslint .
    npm run lint:packages
    npm run build
    npm run test:run
    ```

- Pull requests are merged through the merge queue of `develop` with **rebase and merge**, never squashed, so each commit stays visible on `develop`.
- A pull request based on another pull request's branch: once the base is merged, rebase onto `develop` before queueing, otherwise the merge queue fails with a merge conflict:

    ```shell
    git fetch origin
    git rebase --onto origin/develop <last commit of the merged base>
    git push --force-with-lease
    ```

## Releases

Releases use semantic versions, starting at 1.0.0. The tag `vMAJOR.MINOR.PATCH` on `main` is the only version; the `version` field in `package.json` is not bumped.

- **MAJOR**: an incompatible change of configuration keys or of data stored in the browser, or a release that needs a new backend MAJOR.
- **MINOR**: new behaviour, and the completion of a spec.
- **PATCH**: fixes and changes without new behaviour.

Releases are cut on demand:

1. Open a pull request from `develop` to `main`, titled "Release <version>".
2. Merge it with a **merge commit**, not rebase or squash. `main` then contains the commits of `develop` unchanged, and the next release pull request has no conflicts.
3. Publish a GitHub release from `main` with the tag `v<version>`. Write the release notes by hand: new features, fixes, and the backend version the client was generated from (the first line of `packages/api-client/openapi/VitruviusServer-openapi.yaml` names its commit).

## Hotfixes

1. Branch `hotfix/<name>` from `main`.
2. Open a pull request into `main` and merge it with a merge commit; release as above if needed.
3. Open a second pull request from the hotfix branch into `develop`, so the fix is not lost with the next release.
