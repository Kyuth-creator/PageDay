import type {
  BookMeta,
  BookSummary,
  ChapterProgress,
  HealthResponse,
  PageCompletionResult,
  PageQuiz,
  PageRecord,
  Progress,
  Settings,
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
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...init?.headers,
      },
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new ApiError(
        'Cannot reach the PageADay server. Check that it is running, then try again.',
        0,
        '',
      );
    }
    throw error;
  }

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

export function getBookChapters(bookId: string): Promise<ChapterProgress[]> {
  return request<ChapterProgress[]>(`/api/books/${bookId}/chapters`);
}

export function getPageQuiz(bookId: string, pageNumber: number): Promise<PageQuiz> {
  return request<PageQuiz>(`/api/books/${bookId}/pages/${pageNumber}/quiz`, {
    method: 'POST',
  });
}

export function completeBookPage(
  bookId: string,
  pageNumber: number,
  score: number,
): Promise<PageCompletionResult> {
  return request<PageCompletionResult>(`/api/books/${bookId}/pages/${pageNumber}/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ score }),
  });
}

export function uploadBook(file: File): Promise<BookMeta> {
  const body = new FormData();
  body.append('file', file);
  return request<BookMeta>('/api/books', { method: 'POST', body });
}

export function uploadBookCover(bookId: string, file: File): Promise<{ ok: boolean }> {
  const body = new FormData();
  body.append('file', file);
  return request<{ ok: boolean }>(`/api/books/${bookId}/cover`, {
    method: 'PUT',
    body,
  });
}

export function resetBookCover(bookId: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/books/${bookId}/cover`, { method: 'DELETE' });
}

export function deleteBook(bookId: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/books/${bookId}`, { method: 'DELETE' });
}

export function getDevice(): Promise<{ code: string }> {
  return request<{ code: string }>('/api/device');
}

export function switchLibrary(code: string): Promise<{ code: string }> {
  return request<{ code: string }>('/api/device', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
}

export function getProgress(): Promise<Progress> {
  return request<Progress>('/api/progress');
}

export function updateSettings(
  settings: Partial<Pick<Settings, 'quiz_mode' | 'streak_mode' | 'reading_view'>>,
): Promise<Settings> {
  return request<Settings>('/api/progress/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
}

export function resetProgress(): Promise<Progress> {
  return request<Progress>('/api/progress', { method: 'DELETE' });
}
