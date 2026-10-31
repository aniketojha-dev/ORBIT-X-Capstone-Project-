from typing import Any

from pydantic import BaseModel, ConfigDict


class ApiResponse(BaseModel):
    success: bool = True
    data: Any = None
    error: Any = None


class ErrorDetail(BaseModel):
    code: str
    message: str


class ApiErrorResponse(BaseModel):
    success: bool = False
    data: Any = None
    error: ErrorDetail
