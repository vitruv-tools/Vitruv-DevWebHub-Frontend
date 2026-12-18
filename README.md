# Vitruvius Web Frontend

React/TypeScript client for `VitruviusServer`.

## Prerequisites

- Node.js 20+ / npm
- Backend running (see [GitHubProject](https://github.com/vitruv-tools/Vitruv-DevWebHub-Backend))

## Run

```bash
npm install
npm run dev -- --host 0.0.0.0 --port 5173
```

UI: http://localhost:5173

## Addresses

| Address           | Shows                              |
| ----------------- | ---------------------------------- |
| `/`               | redirects to `/editor`             |
| `/editor`         | model editor                       |
| `/hub`            | Inconsistency Hub                  |
| `/hub/items/<id>` | Hub with that item selected        |
| `/auth/callback`  | completes the sign-in              |
| anything else     | not-found page with platform links |

All but the not-found page need sign-in; afterwards the requested address opens. The app uses browser history, so the server must answer `/editor`, `/hub` and every address below them with `index.html`. The Vite dev server and `npm run preview` do; a production server or reverse proxy needs a fallback such as nginx's `try_files $uri /index.html;`.

## Tests

```bash
npm install
npm run test:run
npm run build
```

## API contract

`packages/api-client/openapi/VitruviusServer-openapi.yaml` is a copy of the backend's OpenAPI file; line 1 names the backend commit. `dev`, `build` and the test scripts generate its types first (`npm run api:generate`). To take a newer backend version, run `npm run api:sync -- <branch, tag or commit>`; never edit the copy, the CI job `api-contract` compares it with the backend.

## Environment (`.env`, `.env.development`)

| Variable                               | Purpose                                                                                  |
| -------------------------------------- | ---------------------------------------------------------------------------------------- |
| `VITE_VITRUVIUS_SERVER_BASE_URL`       | Server API (`auto` = same host, port 8000)                                               |
| `VITE_OIDC_AUTHORITY`                  | Keycloak realm of the sign-in; development: `http://localhost:7668/realms/methodologist` |
| `VITE_OIDC_CLIENT_ID`                  | Client in that realm (default `devwebhub-frontend`)                                      |
| `VITE_ALLOW_MULTIPLE_SELECTED_OBJECTS` | Multi-select when opening a view                                                         |

## Sign-in

Editor and Hub need sign-in at the shared Keycloak (OpenID Connect, authorization code flow with PKCE); sign-up and password reset are Keycloak's pages. For development, start the local setup of [VitruvAuthService](https://github.com/vitruv-tools/VitruvAuthService) and sign in as `demo` / `vitruv-demo`; open the app at `http://localhost:5173`, the only address the realm accepts by default.

## Features

- Create / open / edit / update VSUMs (async propagation + dialogs)
- Inconsistency Hub: park with **X**, comments, resolve with **+ choice**
- Visualization: snapshot, red inconsistency highlight, blue selection, correspondences
- Optional resolution comment after answering
