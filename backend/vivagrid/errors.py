import logging
import traceback
import uuid
from collections.abc import Awaitable, Callable
from typing import ClassVar, Self

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, model_validator
from starlette.exceptions import HTTPException

log = logging.getLogger("vivagrid")


class AppError(Exception):
    def __init__(self, status: int, code: str, message: str, fields: dict | None = None) -> None:
        super().__init__(code)
        self.status = status
        self.code = code
        self.message = message
        self.fields = fields


class Input(BaseModel):
    """Base for every request body: unknown fields and NUL characters are refused."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    @model_validator(mode="before")
    @classmethod
    def _no_nul(cls, data: object) -> object:
        if isinstance(data, dict) and any(isinstance(v, str) and "\0" in v for v in data.values()):
            raise ValueError("Text can't contain NUL characters.")
        return data


class Patch(Input):
    """Base for partial updates. Null is refused unless the field is in `nullable`."""

    nullable: ClassVar[frozenset[str]] = frozenset()

    @model_validator(mode="after")
    def _no_empty(self) -> Self:
        for name in sorted(self.model_fields_set - self.nullable):
            if getattr(self, name) is None:
                raise ValueError(f"{name} can't be empty.")
        return self


def _answer(request: Request, error: AppError) -> JSONResponse:
    return JSONResponse(
        {
            "code": error.code,
            "message": error.message,
            "fields": error.fields,
            "request_id": request.state.request_id,
        },
        status_code=error.status,
    )


async def _app_error(request: Request, error: Exception) -> Response:
    assert isinstance(error, AppError)
    return _answer(request, error)


async def _invalid(request: Request, error: Exception) -> Response:
    assert isinstance(error, RequestValidationError)
    fields = {}
    for item in error.errors():
        place = ".".join(str(part) for part in item["loc"][1:]) or "request"
        fields[place] = item["msg"].removeprefix("Value error, ")
    return _answer(request, AppError(422, "INVALID", "Some fields need fixing.", fields))


async def _http_error(request: Request, error: Exception) -> Response:
    assert isinstance(error, HTTPException)
    code = "NOT_FOUND" if error.status_code == 404 else "REQUEST_REFUSED"
    return _answer(request, AppError(error.status_code, code, str(error.detail)))


async def _outermost(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    request.state.request_id = uuid.uuid4().hex
    try:
        response = await call_next(request)
    except Exception as error:  # noqa: BLE001 - the one place unknown errors end up
        # Database errors quote row contents, so log the type and the frames, never the message.
        log.error(
            "unexpected %s request_id=%s\n%s",
            type(error).__name__,
            request.state.request_id,
            "".join(traceback.format_tb(error.__traceback__)),
        )
        response = _answer(
            request, AppError(500, "UNEXPECTED", "Something went wrong on our side. Try again.")
        )
    response.headers["X-Request-ID"] = request.state.request_id
    return response


def install(app: FastAPI) -> None:
    app.add_exception_handler(AppError, _app_error)
    app.add_exception_handler(RequestValidationError, _invalid)
    app.add_exception_handler(HTTPException, _http_error)
    app.middleware("http")(_outermost)
