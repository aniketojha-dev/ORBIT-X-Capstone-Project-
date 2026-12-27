from typing import Any


class AppError(Exception):
    status_code = 400
    code = "INTERNAL_ERROR"

    def __init__(self, message: str, code: str | None = None, data: Any = None):
        super().__init__(message)
        self.message = message
        if code:
            self.code = code
        self.data = data


class UnauthorizedError(AppError):
    status_code = 401
    code = "UNAUTHORIZED"


class ForbiddenError(AppError):
    status_code = 403
    code = "FORBIDDEN"


class NotFoundError(AppError):
    status_code = 404
    code = "NOT_FOUND"


class ConflictError(AppError):
    status_code = 409
    code = "CONFLICT"


class InvalidAOIError(AppError):
    status_code = 400
    code = "INVALID_AOI"


class AOITooLargeError(AppError):
    status_code = 400
    code = "AOI_TOO_LARGE"


class InvalidDateRangeError(AppError):
    status_code = 400
    code = "INVALID_DATE_RANGE"


class NoSatelliteSceneError(AppError):
    status_code = 404
    code = "NO_SATELLITE_SCENE"


class SatelliteSourceError(AppError):
    status_code = 502
    code = "SATELLITE_SOURCE_UNAVAILABLE"


class SatelliteAuthError(AppError):
    status_code = 502
    code = "SATELLITE_AUTH_FAILED"


class ProcessingError(AppError):
    status_code = 500
    code = "PROCESSING_FAILED"


class RateLimitedError(AppError):
    status_code = 429
    code = "RATE_LIMITED"


class ValidationAppError(AppError):
    status_code = 422
    code = "VALIDATION_ERROR"


class InsufficientDataError(AppError):
    status_code = 422
    code = "INSUFFICIENT_CLEAR_PIXELS"


class AnalysisTimeoutError(AppError):
    status_code = 504
    code = "ANALYSIS_TIMEOUT"


class ServiceUnavailableError(AppError):
    status_code = 503
    code = "SERVICE_UNAVAILABLE"
