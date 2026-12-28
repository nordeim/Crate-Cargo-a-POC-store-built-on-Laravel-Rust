# ---------------------------------------------------------------------------
# Crate & Cargo — multi-stage, clean-checkout image
#
# Builds BOTH the frontend assets and the Rust backend from a clean clone:
#   docker build -t crate-and-cargo:latest .
#   docker compose up --build
#
# Stages:
#   web    node:24-slim      -> npm ci + npm run build   (public/build/)
#   server rust:1.99-slim    -> cargo build --release --locked
#   runtime postgres:17-trixie -> binary + assets + embedded PostgreSQL 17
#
# The build context must NOT contain secrets or local state — .dockerignore
# excludes .env, .toolchain/ and target/. Runtime configuration comes from
# environment variables (see .env.example); migrations and seeding run at
# container start via the binary's own `migrate --force` / `db:seed`
# subcommands, so the image works from an empty database.
# ---------------------------------------------------------------------------
# FROM kept in one place for bumps: base + toolchain stages.
ARG RUST_IMAGE=rust:1.99-slim
ARG NODE_IMAGE=node:24-slim
ARG RUNTIME_IMAGE=postgres:17-trixie

# ---------------------------------------------------------------------------
# Stage 1/3 — frontend assets
# ---------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS web
WORKDIR /app

# Install dependencies first so the layer caches independently of source.
COPY package.json package-lock.json ./
RUN npm ci

# Then the sources the build reads.
COPY vite.config.ts tsconfig.json ./
COPY resources ./resources
COPY public ./public

# vite.config.ts copies public/* (fonts, images) into the build output;
# build:ssr additionally writes the Inertia SSR bundle to bootstrap/ssr/.
RUN npm run build:ssr

# ---------------------------------------------------------------------------
# Stage 2/3 — backend binary
# ---------------------------------------------------------------------------
FROM ${RUST_IMAGE} AS server
WORKDIR /app

# Toolchain bits the build reads at compile time.
COPY Cargo.toml Cargo.lock build.rs ./
COPY .cargo ./.cargo
COPY src ./src
COPY database ./database

# Compile dependencies first so source edits do not recompile the world.
# A stub main keeps the manifest graph intact; the real sources overlay it.
RUN mkdir -p src && \
    printf 'fn main() {}' > src/main.rs && \
    cargo build --release --locked && \
    rm -rf src
COPY src ./src
RUN touch src/main.rs && cargo build --release --locked

# ---------------------------------------------------------------------------
# Stage 3/3 — runtime (rootless, embedded PostgreSQL 17)
# ---------------------------------------------------------------------------
FROM ${RUNTIME_IMAGE}
ARG APP_DIR=/app/crate-Cargo-a-POC-store-built-on-Laravel-Rust

# Runtime essentials only: ss (iproute2) and setsid (util-linux) are used by
# the start script; curl health-checks the backend; ca-certificates for any
# outbound TLS. Node.js runs the Inertia SSR server when INERTIA_SSR=true.
# No compilers, editors, SSH or package managers' caches.
RUN apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        iproute2 \
        util-linux \
        xz-utils \
    && rm -rf /var/lib/apt/lists/*

# Node.js v24 (runtime for the Inertia SSR server).
RUN curl -fsSL https://nodejs.org/dist/v24.24.0/node-v24.24.0-linux-x64.tar.xz -o /tmp/node.tar.xz \
    && tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 \
    && rm /tmp/node.tar.xz \
    && node --version

# Rootless app user, mirroring the host's pete (uid=1000, gid=1000).
RUN groupadd -g 1000 pete \
    && useradd -u 1000 -g 1000 -m -s /bin/bash pete

ENV APP_DIR=${APP_DIR}
RUN mkdir -p "$APP_DIR"
WORKDIR $APP_DIR

# Binary from the server stage; assets from the web stage; runtime files the
# backend serves (Inertia app.html, self-hosted fonts, product images) and
# the SSR bundle the start script launches next to it.
COPY --from=server /app/target/release/crate-and-cargo ./crate-and-cargo
COPY --from=web /app/public ./public
COPY --from=web /app/bootstrap ./bootstrap
COPY resources/views ./resources/views
COPY .env.example ./.env.example
COPY docker/start-application-services.container.sh /usr/local/bin/start-application-services.sh
RUN chmod +x /usr/local/bin/start-application-services.sh \
    && chown -R pete:pete "$APP_DIR"

# The backend binds 0.0.0.0 inside the container so the published port works.
# INERTIA_SSR=true makes the start script run the SSR server too.
ENV SERVER_HOST=0.0.0.0
ENV DATABASE_URL=postgres://postgres@127.0.0.1:5433/laravel
ENV INERTIA_SSR=true

USER pete

# 8008 = backend (app + built frontend); 5433 = embedded PostgreSQL (internal).
EXPOSE 8008

# Starts PostgreSQL, runs `migrate --force` + `db:seed store` (both idempotent),
# then serves and waits so the container stays in the foreground.
CMD ["start-application-services.sh"]
