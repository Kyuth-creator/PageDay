export type HealthResponse = {
  status: string;
  service: string;
};

export type BookMeta = {
  id: string;
  title: string;
  filename: string;
  page_count: number;
  readable_page_count: number;
  created_at: string;
};

export type BookSummary = BookMeta & {
  completed_count: number;
  current_page: number;
};

export type Streak = {
  current: number;
  longest: number;
  last_completed_date: string | null;
};

export type BookProgress = {
  completed_pages: number[];
  current_page: number;
};

export type PageRecord = {
  page_number: number;
  text: string;
  char_count: number;
  readable: boolean;
};

export type Progress = {
  streak: Streak;
  books: Record<string, BookProgress>;
  settings: {
    streak_mode: 'testing' | 'daily';
  };
};
