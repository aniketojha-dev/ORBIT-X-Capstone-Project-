"""Satellite provider abstraction.

A SatelliteProvider discovers and describes scenes; it does not perform
heavy processing. Additional providers (Landsat, Sentinel-1, ...) can
implement this same interface without touching business logic.
"""
from typing import Protocol

from app.schemas.satellite import SceneOut


class SatelliteProvider(Protocol):
    def search(
        self,
        bbox: list[float],
        start_date: str,
        end_date: str,
        source: str = "sentinel-2",
        max_cloud_cover: float = 10.0,
        limit: int = 10,
    ) -> list[SceneOut]:
        """Return candidate scenes ordered by descending suitability."""
        ...
