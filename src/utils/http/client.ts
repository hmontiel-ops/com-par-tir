export interface HttpRequestOptions extends Omit<RequestInit, "signal"> {
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
}

export class HttpClientError extends Error {
  readonly status: number | null;
  readonly url: string;

  constructor(message: string, url: string, status: number | null = null) {
    super(message);
    this.name = "HttpClientError";
    this.url = url;
    this.status = status;
  }
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchWithRetry(
  url: string,
  options: HttpRequestOptions = {},
): Promise<Response> {
  const {
    timeoutMs = 10_000,
    retries = 2,
    retryDelayMs = 300,
    ...fetchInit
  } = options;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...fetchInit,
        signal: controller.signal,
      });

      if (response.ok || !isRetryableStatus(response.status) || attempt === retries) {
        return response;
      }

      lastError = new HttpClientError(
        `HTTP ${response.status} al consultar ${url}`,
        url,
        response.status,
      );
    } catch (error) {
      lastError =
        error instanceof Error
          ? new HttpClientError(error.message, url)
          : new HttpClientError("Error de red desconocido", url);

      if (attempt === retries) {
        throw lastError;
      }
    } finally {
      clearTimeout(timer);
    }

    await sleep(retryDelayMs * 2 ** attempt);
  }

  throw lastError ?? new HttpClientError("Solicitud fallida", url);
}

