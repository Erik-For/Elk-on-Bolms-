# syntax=docker/dockerfile:1
FROM --platform=$BUILDPLATFORM rust:1-slim AS builder
ARG TARGETARCH
WORKDIR /app

RUN case "$TARGETARCH" in \
      amd64) TARGET=x86_64-unknown-linux-musl ;; \
      arm64) TARGET=aarch64-unknown-linux-musl ;; \
      *) echo "unsupported TARGETARCH: $TARGETARCH" >&2; exit 1 ;; \
    esac && \
    rustup target add "$TARGET" && \
    printf '%s' "$TARGET" > /tmp/rust-target

COPY Cargo.toml Cargo.lock ./
COPY src ./src

RUN --mount=type=cache,id=cargo-registry-${TARGETARCH},target=/usr/local/cargo/registry \
    --mount=type=cache,id=cargo-target-${TARGETARCH},target=/app/target \
    TARGET=$(cat /tmp/rust-target) && \
    RUSTFLAGS="-C linker=rust-lld -C link-self-contained=yes" \
    cargo build --release --locked --target "$TARGET" && \
    cp "target/${TARGET}/release/elk-server" /usr/local/bin/elk-server

FROM scratch
COPY --from=builder /usr/local/bin/elk-server /elk-server
ENV PORT=8080
EXPOSE 8080
USER 65532:65532
ENTRYPOINT ["/elk-server"]
