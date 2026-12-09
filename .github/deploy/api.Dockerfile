FROM rust:1.100-bookworm AS build
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY src src
COPY migrations migrations
RUN cargo build --locked --release

FROM debian:bookworm-slim
RUN mkdir /data && chown 10001:10001 /data
COPY --from=build /app/target/release/survey-word-cloud /usr/local/bin/
USER 10001:10001
ENTRYPOINT ["survey-word-cloud"]
