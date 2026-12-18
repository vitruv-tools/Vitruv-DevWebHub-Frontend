# End-to-end smoke test

`npm run test:e2e` runs one Playwright test against the real backend.
Each run starts its own environment and removes it afterwards:

- Postgres in a Docker container with its data in memory (`--tmpfs`),
- the backend jar on a free port, with VSUM storage in a temp directory,
- the Keycloak of [VitruvAuthService](https://github.com/vitruv-tools/VitruvAuthService)'s
  local setup on a free port (Docker Compose project `vitruv-devwebhub-e2e-auth`),
  with its realm, the client `devwebhub-frontend` and the demo user,
- a Vite dev server on port 5199 that proxies `/api` to the backend.

Leftovers of an aborted run (containers with the label `vitruv-devwebhub-e2e`,
the Keycloak project, temp directories, the backend process) are removed at the
next start.

The test signs in at Keycloak as the demo user, creates a VSUM, adds two entities,
parks one inconsistency, opens its visualization and resolves it in the
Inconsistency Hub, checks the result in the System view, signs out (also at
Keycloak) and signs in again. Any uncaught error in the page fails the test.

## Prerequisites

- Docker running.
- The backend checked out next to this repository and built:
  `./mvnw -DskipTests package` in `Vitruv-DevWebHub-Backend`.
- `VitruvAuthService` checked out next to this repository.
- JDK 21 or later, either as `JAVA_HOME` or as `E2E_JAVA_HOME`.
- Google Chrome; Playwright uses the installed browser.

## Run

```powershell
$env:E2E_JAVA_HOME = 'C:\Program Files\Eclipse Adoptium\jdk-21.0.10.7-hotspot'; npm run test:e2e
```

A run takes about 1.5 minutes. `e2e-results/` holds the backend log and, on
failure, the trace and screenshot; `e2e-report/` holds the HTML report.

## Settings

| Variable              | Default                       |
| --------------------- | ----------------------------- |
| `E2E_BACKEND_DIR`     | `../Vitruv-DevWebHub-Backend` |
| `E2E_AUTH_DIR`        | `../VitruvAuthService`        |
| `E2E_JAVA_HOME`       | `JAVA_HOME`                   |
| `E2E_FRONTEND_PORT`   | `5199`                        |
| `E2E_POSTGRES_IMAGE`  | `postgres:17.7-alpine`        |
| `E2E_BROWSER_CHANNEL` | `chrome`                      |

## CI

The job `End-to-end` in `.github/workflows/ci.yml` builds the backend from its
`develop` branch, checks out VitruvAuthService at a pinned commit and runs the
test on every pull request. Realm changes reach the test only when that commit
is bumped.
