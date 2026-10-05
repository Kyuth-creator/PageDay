from contextlib import asynccontextmanager

from fastapi import FastAPI

from routes.books import router as books_router
from routes.health import router as health_router
from routes.progress import router as progress_router
import storage


@asynccontextmanager
async def lifespan(_app: FastAPI):
    storage.ensure_layout()
    yield


app = FastAPI(title="PageADay", version="0.1.0", lifespan=lifespan)
app.include_router(health_router, prefix="/api")
app.include_router(books_router, prefix="/api")
app.include_router(progress_router, prefix="/api")
