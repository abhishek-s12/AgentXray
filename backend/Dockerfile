# Stage 1: Builder stage to install dependencies
FROM python:3.11-slim AS builder

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir --user -r requirements.txt

# Stage 2: Minimal runner stage
FROM python:3.11-slim AS runner

WORKDIR /app

# Copy installed dependencies from the builder
COPY --from=builder /root/.local /root/.local
# Copy project files
COPY . /app

ENV PATH=/root/.local/bin:$PATH
ENV PYTHONUNBUFFERED=1

EXPOSE 8000

# Automatically apply database migrations on start, then run uvicorn server
CMD python migrations/run_migrations.py && uvicorn main:app --host 0.0.0.0 --port 8000
