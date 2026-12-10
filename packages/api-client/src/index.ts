export { createApiClient, type ApiClient, type ApiClientOptions } from './client.ts'
export { ApiError } from './api-error.ts'
export type { components, paths } from './generated/schema.d.ts'
// Hand-written client, removed in PR 6.4 (spec 007 contracts/api-client.md)
export type { VitruviusClient } from './infra/vitruvius-client.ts'
export { VitruviusClientImpl } from './infra/vitruvius-client-impl.ts'
