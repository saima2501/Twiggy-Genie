FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000

WORKDIR /app

COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r /app/backend/requirements.txt

COPY backend /app/backend
COPY data /app/data

WORKDIR /app/backend

EXPOSE 8000

CMD ["sh", "-c", "if [ -n \"$DATABASE_URL\" ]; then export DATABASE_URL=$(echo \"$DATABASE_URL\" | sed -e 's|^postgres://|postgresql+asyncpg://|' -e 's|^postgresql://|postgresql+asyncpg://|'); fi && python -m scripts.seed && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
