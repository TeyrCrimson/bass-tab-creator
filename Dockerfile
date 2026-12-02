# One image for the whole `npm run verify` gate: Node + Playwright browsers (Chromium, WebKit) + uv/Python.
FROM mcr.microsoft.com/playwright:v1.65.1-noble AS app
COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /uvx /usr/local/bin/
ENV UV_PYTHON_INSTALL_DIR=/opt/uv-python \
    UV_PROJECT_ENVIRONMENT=/opt/transcribe-venv \
    UV_LINK_MODE=copy \
    CI=1
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tools/transcribe/pyproject.toml tools/transcribe/uv.lock tools/transcribe/
RUN uv sync --project tools/transcribe --frozen --no-install-project
COPY . .
RUN uv sync --project tools/transcribe --frozen
CMD ["npm", "run", "verify"]

# Optional: Demucs source separation for tools/transcribe (not part of `npm run verify`).
#   docker build --target demucs -t bass-tab-creator:demucs .
FROM app AS demucs
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
RUN uv sync --project tools/transcribe --frozen --extra separate \
 && uv run --project tools/transcribe --extra separate python -c "from demucs.pretrained import get_model; get_model('htdemucs')"
CMD ["uv", "run", "--project", "tools/transcribe", "--extra", "separate", "pytest", "-q", "-rs"]

# Default target: the verify image.
FROM app
