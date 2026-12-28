# ORBIT-X API image. Deployed on Render's free web service (see render.yaml),
# but runs anywhere that sets $PORT (Koyeb, Fly.io, a VPS, docker run...).
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# rasterio's bundled GDAL links against the system libexpat, which the slim
# image does not ship. Without it the API starts but every analysis fails.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libexpat1 \
    && rm -rf /var/lib/apt/lists/*

# Run as an unprivileged user.
RUN useradd --create-home --uid 1000 app
WORKDIR /app
RUN chown app:app /app

# Dependencies first so code changes don't reinstall them. rasterio, numpy,
# scipy, shapely and psycopg ship manylinux wheels with most native libraries
# (GDAL, GEOS, libpq) bundled; libexpat above is the exception. The import
# check makes the build fail, not the first analysis, if one is missing.
COPY requirements.txt .
RUN pip install -r requirements.txt \
    && python -c "import rasterio, rasterio.vrt, scipy.ndimage, shapely.geometry, PIL.Image, numpy"

COPY --chown=app:app . .
USER app

# Production defaults; secrets (SECRET_KEY, DATABASE_URL, SUPABASE_*) come
# from the platform's secret settings, never from the image.
# Memory: the free instance has 512 MB. A 100 km2 analysis peaks near 300 MB;
# MALLOC_ARENA_MAX stops glibc from giving each reader thread its own heap
# and GDAL_CACHEMAX caps GDAL's block cache (MB).
ENV APP_ENV=production \
    PORT=10000 \
    ANALYSIS_OUTPUT_DIR=/tmp/orbitx-outputs \
    DATABASE_URL=sqlite:////tmp/orbitx.db \
    MALLOC_ARENA_MAX=2 \
    GDAL_CACHEMAX=64

EXPOSE 10000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD python -c "import os,urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\",\"10000\")}/api/v1/health/live', timeout=4)"

# --proxy-headers: the platform's proxy passes the real client IP in
# X-Forwarded-For; without it every visitor would share one rate-limit bucket.
# One process: the background worker runs as threads inside it.
# --timeout-graceful-shutdown: on redeploy or sleep the host allows ~30 s;
# finish open requests and hand running jobs back to the queue within 20 s.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*' --timeout-graceful-shutdown 20 --timeout-keep-alive 30"]
