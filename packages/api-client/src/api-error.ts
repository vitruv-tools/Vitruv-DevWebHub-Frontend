const PROBLEM_JSON = 'application/problem+json'

interface ApiErrorFields {
    status: number
    code: string | undefined
    detail: string
    rawText: string
    cause?: unknown
}

/**
 * Thrown by the generated client for every non-2xx response and every network failure
 * (spec 007 contracts/api-client.md). Callers match on `status` (and `code`), not on the message.
 */
export class ApiError extends Error {
    /** HTTP status; 0 for a network failure. */
    readonly status: number
    /** `code` of an `application/problem+json` body; otherwise undefined. */
    readonly code: string | undefined
    /** `detail` of an `application/problem+json` body; otherwise the response text. */
    readonly detail: string
    /** Response body as text; empty for a network failure. */
    readonly rawText: string

    constructor({ status, code, detail, rawText, cause }: ApiErrorFields) {
        super(detail || `HTTP ${status}`, { cause })
        this.name = 'ApiError'
        this.status = status
        this.code = code
        this.detail = detail
        this.rawText = rawText
    }

    static async fromResponse(response: Response): Promise<ApiError> {
        const rawText = await response.text()
        const problem = isProblemJson(response) ? parseObject(rawText) : undefined
        return new ApiError({
            status: response.status,
            code: stringField(problem, 'code'),
            detail: stringField(problem, 'detail') ?? rawText,
            rawText,
        })
    }

    static fromNetworkFailure(cause: unknown): ApiError {
        const detail = cause instanceof Error ? cause.message : String(cause)
        return new ApiError({ status: 0, code: undefined, detail, rawText: '', cause })
    }
}

function isProblemJson(response: Response): boolean {
    const contentType = response.headers.get('Content-Type') ?? ''
    return contentType.split(';')[0].trim().toLowerCase() === PROBLEM_JSON
}

function parseObject(text: string): Record<string, unknown> | undefined {
    try {
        const value: unknown = JSON.parse(text)
        return typeof value === 'object' && value !== null
            ? (value as Record<string, unknown>)
            : undefined
    } catch {
        return undefined
    }
}

function stringField(object: Record<string, unknown> | undefined, key: string): string | undefined {
    const value = object?.[key]
    return typeof value === 'string' ? value : undefined
}
