import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Button } from '../../components/Button';
import { useLibraryStore } from '../../stores/libraryStore';
import styles from './UploadDropzone.module.css';

export function UploadDropzone() {
  const inputRef = useRef<HTMLInputElement>(null);
  const uploading = useLibraryStore((state) => state.uploading);
  const uploadFile = useLibraryStore((state) => state.uploadFile);
  const [dragging, setDragging] = useState(false);

  function takeFile(file: File | undefined) {
    if (!file) {
      return;
    }
    void uploadFile(file);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    takeFile(event.dataTransfer.files[0]);
  }

  function onDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(true);
  }

  function onInputChange(event: ChangeEvent<HTMLInputElement>) {
    takeFile(event.target.files?.[0]);
    event.target.value = '';
  }

  return (
    <div
      className={styles.zone}
      data-dragging={dragging}
      onDragOver={onDragOver}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      <p className={styles.title}>Drop a book PDF here</p>
      <p className={styles.hint}>or pick a file from your computer</p>
      <input
        ref={inputRef}
        className={styles.input}
        type="file"
        accept="application/pdf,.pdf"
        onChange={onInputChange}
      />
      <Button disabled={uploading} onClick={() => inputRef.current?.click()}>
        {uploading ? 'Uploading…' : 'Choose PDF'}
      </Button>
    </div>
  );
}
