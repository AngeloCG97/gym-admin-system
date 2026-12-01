import { redirectToLogin } from './auth';
import { config } from './config';
import { getSession } from './session';
import { fetchWhileWaking } from './wake';

/** Error of a protected Hapi endpoint; `message` is Hapi's Spanish message (or a generic one). */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const GENERIC_ERROR = 'Ocurrió un error en el servidor. Intenta de nuevo.';

/**
 * POSTs JSON to a protected Hapi endpoint as the logged-in user (e.g. `POST /customers`) and returns the
 * JSON answer. Retries while Render wakes the API (`onWaking` on each retry, see `fetchWhileWaking`).
 * A 401 clears the session and redirects to /login (like `gqlRequest`); other errors throw `ApiError`
 * with Hapi's message (4xx) or a generic one.
 */
export async function apiPost<TData>(
  path: string,
  body: unknown = {},
  { onWaking }: { onWaking?: () => void } = {},
): Promise<TData> {
  const session = getSession();
  if (!session) {
    redirectToLogin();
    throw new ApiError(401, 'Sesión expirada');
  }

  let response: Response;
  try {
    response = await fetchWhileWaking(
      (signal) =>
        fetch(`${config.apiUrl}${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${session.token}` },
          body: JSON.stringify(body),
          signal,
        }),
      { onRetry: onWaking },
    );
  } catch {
    throw new ApiError(0, 'El servidor no respondió. Espera un momento e intenta de nuevo.');
  }

  const payload = (await response.json().catch(() => ({}))) as { message?: string };
  if (response.status === 401) {
    redirectToLogin();
    throw new ApiError(401, 'Sesión expirada');
  }
  if (!response.ok) {
    const isClientError = response.status >= 400 && response.status < 500;
    throw new ApiError(response.status, isClientError && payload.message ? payload.message : GENERIC_ERROR);
  }
  return payload as TData;
}
