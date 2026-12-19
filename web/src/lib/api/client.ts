import type { paths } from './schema';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string> | null;
  readonly requestId: string | null;

  constructor(
    status: number,
    code: string,
    message: string,
    fields: Record<string, string> | null = null,
    requestId: string | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.requestId = requestId;
  }
}

export type SchemaPath = keyof paths extends infer Key
  ? Key extends `/api${infer Rest}`
    ? Rest
    : never
  : never;

export type ApiPath = SchemaPath | (string & {});

export type ApiOptions = Omit<RequestInit, 'body'> & {
  body?: unknown;
  /** Private link token sent as `Authorization: Link <token>`. */
  token?: string;
};

type JsonMethod = 'post' | 'put' | 'patch';

type RequestBodyFor<P extends keyof paths, M extends JsonMethod> = paths[P][M] extends {
  requestBody: { content: { 'application/json': infer Body } };
}
  ? Body
  : never;

/** Helper to type a JSON request body from the generated OpenAPI schema. */
export type JsonBody<P extends SchemaPath, M extends JsonMethod> =
  `/api${P}` extends keyof paths ? RequestBodyFor<`/api${P}`, M> : never;

type ErrorPayload = {
  code?: unknown;
  message?: unknown;
  fields?: unknown;
  request_id?: unknown;
};

function isFormData(value: unknown): value is FormData {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.prototype.toString.call(value) === '[object FormData]'
  );
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function readFields(value: unknown): Record<string, string> | null {
  if (!isObject(value)) {
    return null;
  }
  const fields: Record<string, string> = {};
  let hasEntry = false;
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string') {
      fields[key] = entry;
      hasEntry = true;
    }
  }
  return hasEntry ? fields : null;
}

function isAbortError(error: unknown): boolean {
  return (
    isObject(error) &&
    'name' in error &&
    error.name === 'AbortError'
  );
}

function toApiError(response: Response, payload: ErrorPayload | null): ApiError {
  const requestId =
    readString(payload?.request_id) ?? response.headers.get('X-Request-ID');
  return new ApiError(
    response.status,
    readString(payload?.code) ?? 'REQUEST_FAILED',
    readString(payload?.message) ?? 'The VivaGrid server didn’t answer properly. Try again in a minute.',
    readFields(payload?.fields),
    requestId,
  );
}

/**
 * Calls `/api${path}` once (never retries writes) using same-origin cookies and
 * optional `Authorization: Link <token>` for private pages.
 */
export async function api<T = unknown>(
  path: ApiPath,
  options: ApiOptions = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  let body: BodyInit | undefined;
  if (isFormData(options.body)) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(options.body);
  }
  if (options.token) {
    headers.set('Authorization', `Link ${options.token}`);
  }

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      credentials: options.credentials ?? 'same-origin',
      headers,
      body,
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'The server could not be reached. Check your connection and try again.',
    );
  }

  if (response.status === 204) {
    // 204 responses carry no body; callers expect void/undefined.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return undefined as T;
  }

  const raw = await response.text();
  let parsed: unknown = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    throw toApiError(response, isObject(parsed) ? parsed : null);
  }
  if (parsed === null) {
    throw new ApiError(
      response.status,
      'INVALID_RESPONSE',
      'The VivaGrid server didn’t answer properly. Try again in a minute.',
      null,
      response.headers.get('X-Request-ID'),
    );
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return parsed as T;
}
