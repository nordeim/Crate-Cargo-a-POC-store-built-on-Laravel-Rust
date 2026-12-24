# ---------------------------------------------------------------------------
# Crate & Cargo — single-container build (development environment)
#
# Base: official postgres:17-trixie (PostgreSQL 17 lives inside the same
# container as the Rust backend and frontend build — no separate DB service).
# Runtime user is rootless: app user `pete` (uid=1000, gid=1000) owns the
# app and /opt/venv, mirroring the host setup.
# ---------------------------------------------------------------------------
FROM postgres:17-trixie

# --- System packages -------------------------------------------------------
# This container is a development environment, so the base toolchain is
# installed alongside the runtime essentials:
#   curl/wget/ca-certificates -> downloads (Node.js tarball, installers)
#   xz-utils                  -> extract .tar.xz packages
#   iproute2                  -> `ss` used by start_application_services.sh
#   util-linux                -> `setsid` used by start_application_services.sh
#   git                       -> version control inside the container
#   build-essential/pkg-config-> C toolchain for native module builds
#   unzip/zip/jq/file         -> archive & data wrangling
#   vim/nano/less             -> editors & pagers
#   htop/procps/lsof/net-tools-> process & network diagnostics
#   openssh-client            -> git-over-ssh and remote access
RUN apt-get update && apt-get -y upgrade \
    && apt-get install -y --no-install-recommends \
        curl \
        wget \
        ca-certificates \
        xz-utils \
        iproute2 \
        util-linux \
        git \
        build-essential \
        pkg-config \
        unzip \
        zip \
        jq \
        file \
        vim \
        nano \
        less \
        htop \
        procps \
        lsof \
        net-tools \
        openssh-client \
    && rm -rf /var/lib/apt/lists/*

# --- App user (rootless, mirrors the host's pete: uid=1000 gid=1000) --------
# The app and /opt/venv are owned by this user; services run as it.
RUN groupadd -g 1000 pete \
    && useradd -u 1000 -g 1000 -m -s /bin/bash pete

# --- App directory ---------------------------------------------------------
ENV APP_DIR=/app/crate-Cargo-a-POC-store-built-on-Laravel-Rust
RUN mkdir -p "$APP_DIR"
WORKDIR $APP_DIR

# --- Application code ------------------------------------------------------
# Copies everything in the folder except .agents/, .git/, skills/,
# node_modules/ (exclusions live in .dockerignore). .toolchain/, target/,
# .env, and everything else are included.
COPY . .

# --- Node.js v24.24.0 (linux-x64), installed manually ----------------------
RUN curl -fsSL https://nodejs.org/dist/v24.24.0/node-v24.24.0-linux-x64.tar.xz -o /tmp/node.tar.xz \
    && tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 \
    && rm /tmp/node.tar.xz \
    && node --version \
    && npm --version

# --- Python/JS toolchain (per docs/install_tools.md) -------------------------
# Latest uv and bun binaries into /usr/bin/, then a seeded Python 3.13+
# virtualenv with pip at /opt/venv/ (single uv command per the doc).
# UV_PYTHON_INSTALL_DIR keeps uv-managed Python outside /root so the
# runtime user can read it.
RUN curl -LsSf https://astral.sh/uv/install.sh | UV_INSTALL_DIR=/usr/bin bash \
    && curl -fsSL https://bun.com/install | bash \
    && install -m 0755 "$HOME/.bun/bin/bun" /usr/bin/bun \
    && export UV_PYTHON_INSTALL_DIR=/opt/uv/python \
    && uv venv --seed --python ">=3.13" --prompt venv /opt/venv \
    && chown -R pete:pete /opt/venv /opt/uv \
    && uv --version \
    && /usr/bin/bun --version \
    && /opt/venv/bin/python --version \
    && /opt/venv/bin/pip --version

# --- Frontend dependencies ---------------------------------------------------
RUN npm install

# --- Container-adapted startup script ---------------------------------------
COPY docker/start-application-services.container.sh /usr/local/bin/start-application-services.sh
RUN chmod +x /usr/local/bin/start-application-services.sh

# --- Ownership for the rootless app user ------------------------------------
# App dir (incl. .toolchain/pgdata, logs, backend binary) owned by pete;
# /opt/venv ownership was set in the toolchain step above.
RUN chown -R pete:pete "$APP_DIR"

USER pete

# 8008 = Rust backend (serves app + built frontend from public/build/)
# 5433 = in-container PostgreSQL 17 (not exposed; optional line in compose)
EXPOSE 8008

# The postgres image's entrypoint execs this; the script starts PostgreSQL,
# then the Rust backend, and waits so the container stays alive.
CMD ["start-application-services.sh"]