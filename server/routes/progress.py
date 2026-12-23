from fastapi import APIRouter

from schemas import Progress, ProgressResponse, Settings, SettingsUpdate
import storage

router = APIRouter()


@router.get("/progress", response_model=ProgressResponse)
def get_progress() -> ProgressResponse:
    return storage.load_progress()


@router.patch("/progress/settings", response_model=Settings)
def update_settings(update: SettingsUpdate) -> Settings:
    progress = storage.load_progress()
    if update.quiz_mode is not None:
        progress.settings.quiz_mode = update.quiz_mode
    if update.streak_mode is not None:
        progress.settings.streak_mode = update.streak_mode
    if update.reading_view is not None:
        progress.settings.reading_view = update.reading_view
    storage.save_progress(progress)
    return progress.settings


@router.delete("/progress", response_model=ProgressResponse)
def reset_progress() -> ProgressResponse:
    progress = Progress()
    storage.save_progress(progress)
    return progress
