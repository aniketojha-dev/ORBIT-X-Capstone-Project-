import pytest

from app.core.errors import AOITooLargeError, InvalidAOIError
from app.geospatial.validate import validate_aoi
from tests.conftest import AOI


def test_valid_aoi_area():
    _, area = validate_aoi(AOI)
    assert area == pytest.approx(4.7, rel=0.1)


def test_rejects_large_aoi():
    big = {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]]}
    with pytest.raises(AOITooLargeError):
        validate_aoi(big)


def test_rejects_self_intersecting_and_points():
    bowtie = {"type": "Polygon", "coordinates": [[[0, 0], [0.01, 0.01], [0.01, 0], [0, 0.01], [0, 0]]]}
    with pytest.raises(InvalidAOIError):
        validate_aoi(bowtie)
    with pytest.raises(InvalidAOIError):
        validate_aoi({"type": "Point", "coordinates": [0, 0]})
