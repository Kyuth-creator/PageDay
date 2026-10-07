"""Gemini-backed page quiz generation."""

from __future__ import annotations

import logging
import os
import time
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from google.genai import errors, types
from pydantic import ValidationError

from schemas import PageQuiz

load_dotenv(Path(__file__).resolve().parent / ".env")

logger = logging.getLogger(__name__)
MAX_TRANSIENT_RETRIES = 3
AI_BUSY_MESSAGE = "The AI is busy right now, try again in a minute"

_QUIZ_RESPONSE_SCHEMA = types.Schema(
    type=types.Type.OBJECT,
    properties={
        "questions": types.Schema(
            type=types.Type.ARRAY,
            items=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "question": types.Schema(type=types.Type.STRING),
                    "choices": types.Schema(
                        type=types.Type.ARRAY,
                        items=types.Schema(type=types.Type.STRING),
                    ),
                    "correct_index": types.Schema(type=types.Type.INTEGER),
                    "explanation": types.Schema(type=types.Type.STRING),
                },
                required=[
                    "question",
                    "choices",
                    "correct_index",
                    "explanation",
                ],
            ),
        ),
    },
    required=["questions"],
)


class QuizGenerationError(Exception):
    """Raised when Gemini cannot return a valid page quiz."""


def generate_quiz(page_text: str) -> PageQuiz:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise QuizGenerationError(
            "Gemini API key is missing. Add GEMINI_API_KEY to server/.env."
        )

    client = genai.Client(api_key=api_key)
    model = os.getenv("AI_MODEL", "gemini-2.5-flash")
    generation_attempt = 0
    last_validation_error: ValidationError | ValueError | None = None

    while generation_attempt < 2:
        transient_retries = 0
        while True:
            try:
                response = client.models.generate_content(
                    model=model,
                    contents=(
                        "Create exactly 3 multiple-choice reading-comprehension questions "
                        "using only the page text below. Each question must have exactly "
                        "4 distinct choices and exactly one correct answer. Do not use "
                        "outside knowledge or infer facts not stated on this page. The "
                        "correct choice and explanation must be directly supported by "
                        "details explicitly stated in the page text. Include the correct "
                        "choice index (0-based) and a short explanation. Return only the "
                        "requested structured data.\n\n"
                        f"PAGE TEXT:\n{page_text}"
                    ),
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        response_schema=_QUIZ_RESPONSE_SCHEMA,
                        temperature=0.2,
                    ),
                )
                break
            except errors.APIError as error:
                if error.code not in (429, 503):
                    raise
                if transient_retries >= MAX_TRANSIENT_RETRIES:
                    raise QuizGenerationError(AI_BUSY_MESSAGE) from error
                delay = 2**transient_retries
                logger.warning(
                    "Gemini returned HTTP %s; retrying quiz generation in %s seconds.",
                    error.code,
                    delay,
                )
                time.sleep(delay)
                transient_retries += 1

        generation_attempt += 1
        try:
            if not response.text:
                raise ValueError("Gemini returned an empty quiz response.")
            return PageQuiz.model_validate_json(response.text)
        except (ValidationError, ValueError) as error:
            last_validation_error = error
            logger.warning(
                "Gemini returned invalid quiz output (attempt %s of 2).",
                generation_attempt,
            )

    raise QuizGenerationError(
        "Gemini returned invalid quiz output twice."
    ) from last_validation_error
