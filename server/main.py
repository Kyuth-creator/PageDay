from contextlib import asynccontextmanager
import logging
import threading

from fastapi import FastAPI, Request

from services import books as books_service
from routes.books import router as books_router
from routes.device import router as device_router
from routes.health import router as health_router
from routes.progress import router as progress_router
import storage


DEVICE_COOKIE = "pageaday_device"
# Browsers cap cookie lifetime at about 400 days; each visit renews it.
DEVICE_COOKIE_MAX_AGE = 400 * 24 * 60 * 60

logger = logging.getLogger("uvicorn.error")


def backfill_all_covers() -> None:
    for code in storage.list_user_codes():
        with storage.use_user(code):
            books_service.backfill_missing_book_covers()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    storage.ensure_layout()
    if storage.migrate_shared_data():
        logger.warning(
            "Your existing books moved to their own device folder. "
            "Enter the code in data/recovery-code.txt under Settings to see them."
        )
    for code in storage.list_user_codes():
        with storage.use_user(code):
            books_service.migrate_contents_pages()
    threading.Thread(
        target=backfill_all_covers,
        name="cover-backfill",
        daemon=True,
    ).start()
    yield


app = FastAPI(title="PageADay", version="0.1.0", lifespan=lifespan)


@app.middleware("http")
async def identify_device(request: Request, call_next):
    code = request.cookies.get(DEVICE_COOKIE, "")
    if not storage.is_device_code(code):
        code = storage.new_device_code()
    request.state.device_code = code
    with storage.use_user(code):
        response = await call_next(request)
    response.set_cookie(
        DEVICE_COOKIE,
        request.state.device_code,
        max_age=DEVICE_COOKIE_MAX_AGE,
        httponly=True,
        samesite="lax",
    )
    return response


app.include_router(health_router, prefix="/api")
app.include_router(device_router, prefix="/api")
app.include_router(books_router, prefix="/api")
app.include_router(progress_router, prefix="/api")
