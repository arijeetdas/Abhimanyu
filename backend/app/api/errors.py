"""The documented error shape (docs/API_SPECIFICATION.md section 1.5)."""

import uuid
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class ApiException(Exception):
    def __init__(self, status: int, code: str, message: str, details: dict[str, Any] | None = None):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.details = details or {}


def _body(code: str, message: str, details: dict[str, Any], request: Request) -> dict[str, Any]:
    request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
    return {
        "error": {"code": code, "message": message, "details": details, "request_id": request_id}
    }


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiException)
    async def _api_error(request: Request, exc: ApiException) -> JSONResponse:
        return JSONResponse(
            _body(exc.code, exc.message, exc.details, request), status_code=exc.status
        )

    @app.exception_handler(RequestValidationError)
    async def _validation(request: Request, exc: RequestValidationError) -> JSONResponse:
        details = {"errors": [{"loc": list(e["loc"]), "msg": e["msg"]} for e in exc.errors()]}
        body = _body("VALIDATION_ERROR", "The request is not valid.", details, request)
        return JSONResponse(body, status_code=422)
