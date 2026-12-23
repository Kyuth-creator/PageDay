export type HealthResponse = {
  status: string;
  service: string;
};

export type BookMeta = {
  id: string;
  title: string;
  author: string;
  filename: string;
  page_count: number;
  readable_page_count: number;
  chapter_count: number;
  created_at: string;
};

export type BookSummary = BookMeta & {
  completed_count: number;
  current_page: number;
  custom_cover: boolean;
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

export type PageCompletionResult = {
  book_progress: BookProgress;
  streak: Streak;
  previous_streak: number;
  streak_increased: boolean;
  streak_mode: Settings['streak_mode'];
};

export type StreakUpdatedEvent = {
  current: number;
  previous: number;
};

export type PageRecord = {
  page_number: number;
  text: string;
  char_count: number;
  readable: boolean;
};

export type ChapterProgress = {
  title: string;
  start_page: number;
  completed_pages: number;
  total_pages: number;
};

export type QuizQuestion = {
  question: string;
  choices: string[];
  correct_index: number;
  explanation: string;
};

export type PageQuiz = {
  questions: QuizQuestion[];
};

export type Progress = {
  streak: Streak;
  books: Record<string, BookProgress>;
  settings: Settings;
};

export type Settings = {
  streak_mode: 'testing' | 'daily';
  quiz_mode: boolean;
  reading_view: 'page' | 'scroll';
};
