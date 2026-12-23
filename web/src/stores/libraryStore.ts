import { create } from 'zustand';
import { ApiError, deleteBook, listBooks, uploadBook } from '../api/client';
import type { BookSummary } from '../types';

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

type LibraryState = {
  books: BookSummary[];
  loaded: boolean;
  loading: boolean;
  uploading: boolean;
  error: string | null;
  errorSource: 'library' | 'upload' | 'delete' | null;
  fetchBooks: () => Promise<void>;
  uploadFile: (file: File) => Promise<void>;
  removeBook: (bookId: string) => Promise<void>;
  clearError: () => void;
};

let booksRequest: Promise<void> | null = null;

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return 'Something went wrong.';
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  books: [],
  loaded: false,
  loading: true,
  uploading: false,
  error: null,
  errorSource: null,

  clearError: () => set({ error: null, errorSource: null }),

  fetchBooks: () => {
    if (booksRequest) return booksRequest;
    set({ loading: true, error: null, errorSource: null });
    booksRequest = listBooks()
      .then((books) => {
        set({ books, loaded: true, loading: false });
      })
      .catch((error: unknown) => {
        set({ loading: false, error: errorMessage(error), errorSource: 'library' });
      })
      .finally(() => {
        booksRequest = null;
      });
    return booksRequest;
  },

  uploadFile: async (file: File) => {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      set({ error: 'Please upload a PDF file.', errorSource: 'upload' });
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      set({
        error: 'That file is too large. Please upload a PDF under 100 MB.',
        errorSource: 'upload',
      });
      return;
    }

    set({ uploading: true, error: null, errorSource: null });
    try {
      await uploadBook(file);
      await get().fetchBooks();
      set({ uploading: false });
    } catch (error) {
      set({ uploading: false, error: errorMessage(error), errorSource: 'upload' });
    }
  },

  removeBook: async (bookId: string) => {
    set({ error: null, errorSource: null });
    try {
      await deleteBook(bookId);
      set({ books: get().books.filter((book) => book.id !== bookId) });
    } catch (error) {
      set({ error: errorMessage(error), errorSource: 'delete' });
    }
  },
}));
