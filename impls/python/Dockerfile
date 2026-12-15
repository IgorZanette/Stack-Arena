FROM python:3.15.3-slim-trixie AS build
ENV PIP_DISABLE_PIP_VERSION_CHECK=1 PIP_NO_CACHE_DIR=1
# As dependências vêm com hash conferido, das wheels já compiladas.
COPY requirements.txt requirements-dev.txt ./
RUN python -m venv /venv \
    && /venv/bin/pip install --require-hashes --only-binary :all: -r requirements.txt \
    && python -m venv /ferramentas \
    && /ferramentas/bin/pip install --require-hashes --only-binary :all: -r requirements.txt -r requirements-dev.txt
WORKDIR /src
COPY pyproject.toml ./
COPY app app
# O Python não confere tipos: quem confere é o mypy. Qualquer aviso interrompe o build.
RUN /ferramentas/bin/ruff format --check && /ferramentas/bin/ruff check \
    && /ferramentas/bin/mypy app

FROM python:3.15.3-slim-trixie
ENV PATH=/venv/bin:$PATH PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY --from=build /venv /venv
WORKDIR /app
COPY --from=build /src/app app
# Compila os .py na construção, e não a cada partida.
RUN python -m compileall -q app && useradd --system api
USER api
EXPOSE 8080
CMD ["python", "-m", "app.main"]
