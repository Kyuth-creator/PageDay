import { Route, Routes } from 'react-router-dom';
import { BookPage } from './features/book/BookPage';
import { LibraryPage } from './features/library/LibraryPage';

function App() {
  return (
    <Routes>
      <Route path="/" element={<LibraryPage />} />
      <Route path="/books/:bookId" element={<BookPage />} />
    </Routes>
  );
}

export default App;
