from fastapi import APIRouter

from schemas import ProgressResponse
import storage

router = APIRouter()


@router.get("/progress", response_model=ProgressResponse)
def get_progress() -> ProgressResponse:
    return storage.load_progress()
