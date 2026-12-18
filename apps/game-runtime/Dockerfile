FROM rust:1.99.1-bookworm@sha256:e6f2cff35d0f309acf8433b4f05878ed77092602c5065cc81801177da0bb3a9c AS build
WORKDIR /build
COPY Cargo.toml Cargo.lock rust-toolchain.toml ./
COPY apps/game-runtime/Cargo.toml apps/game-runtime/Cargo.toml
COPY apps/game-runtime/src apps/game-runtime/src
COPY apps/game-runtime/migrations apps/game-runtime/migrations
COPY apps/platform-api/src/shared/database/migrations/0074_universal_asset_versioning.sql apps/platform-api/src/shared/database/migrations/0074_universal_asset_versioning.sql
COPY crates/aetheria-protocol crates/aetheria-protocol
COPY crates/aetheria-security crates/aetheria-security
COPY crates/aetheria-game-core crates/aetheria-game-core
COPY crates/aetheria-world crates/aetheria-world
COPY crates/aetheria-gateway crates/aetheria-gateway
COPY crates/aetheria-persistence crates/aetheria-persistence
COPY crates/aetheria-pet-arena crates/aetheria-pet-arena
COPY crates/pokiwar-combat-core crates/pokiwar-combat-core
COPY crates/pokiwar-combat-wasm crates/pokiwar-combat-wasm
COPY crates/pokiwar-balance-sim crates/pokiwar-balance-sim
COPY crates/pokiwar-progression crates/pokiwar-progression
COPY packages/pokiwar-catalog/data packages/pokiwar-catalog/data
COPY proto/native proto/native
COPY config/aurora-blockout-collision.json config/aurora-blockout-collision.json
ARG CARGO_BUILD_JOBS=2
ENV CARGO_BUILD_JOBS=${CARGO_BUILD_JOBS}
RUN cargo build --release --locked --package aetheria-game-runtime

FROM debian:bookworm-slim@sha256:734a72b3d6142a71993b4bc580ca01d8ca687f77a2c422d96a961d3376b179bc
ARG SOURCE_REVISION
LABEL org.opencontainers.image.title="Aetheria Pokiwar game runtime"
LABEL org.opencontainers.image.revision="${SOURCE_REVISION}"
COPY --from=build /usr/lib/x86_64-linux-gnu/libssl.so.3 /usr/lib/x86_64-linux-gnu/libssl.so.3
COPY --from=build /usr/lib/x86_64-linux-gnu/libcrypto.so.3 /usr/lib/x86_64-linux-gnu/libcrypto.so.3
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=build /build/target/release/aetheria-game-runtime /usr/local/bin/aetheria-game-runtime
COPY --from=build /build/packages/pokiwar-catalog/data /app/packages/pokiwar-catalog/data
USER 65532:65532
ENV AETHERIA_RUNTIME_BIND=0.0.0.0:4400 POKIWAR_CATALOG_DIR=/app/packages/pokiwar-catalog/data
EXPOSE 4400
HEALTHCHECK --interval=5s --timeout=3s --start-period=2s --retries=3 CMD ["/usr/local/bin/aetheria-game-runtime", "--healthcheck"]
ENTRYPOINT ["/usr/local/bin/aetheria-game-runtime"]
