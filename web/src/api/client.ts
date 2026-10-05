import type {
  BookMeta,
  BookProgress,
  BookSummary,
  HealthResponse,
  PageRecord,
  Progress,
} from '../types';

export class ApiError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(message: string, status: number, body: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

function messageFromBody(body: string, fallback: string): string {
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed === 'object' && parsed !== null && 'detail' in parsed) {
      const detail = (parsed as { detail: unknown }).detail;
      if (typeof detail === 'string' && detail.length > 0) {
        return detail;
      }
    }
  } catch {
    /* use raw body */
  }
  return body || fallback;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new ApiError(
      messageFromBody(body, response.statusText || 'Request failed'),
      response.status,
      body,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function getHealth(): Promise<HealthResponse> {
  return request<HealthResponse>('/api/health');
}

export function listBooks(): Promise<BookSummary[]> {
  return request<BookSummary[]>('/api/books');
}

export function getBookPages(bookId: string): Promise<PageRecord[]> {
  return request<PageRecord[]>(`/api/books/${bookId}/pages`);
}

export function completeBookPage(bookId: string, pageNumber: number): Promise<BookProgress> {
  return request<BookProgress>(`/api/books/${bookId}/pages/${pageNumber}/complete`, {
    method: 'POST',
  });
}

export function uploadBook(file: File): Promise<BookMeta> {
  const body = new FormData();
  body.append('file', file);
  return request<BookMeta>('/api/books', { method: 'POST', body });
}

export function deleteBook(bookId: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/books/${bookId}`, { method: 'DELETE' });
}

export function getProgress(): Promise<Progress> {
  return request<Progress>('/api/progress');
}
