# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183

FROM golang:1.27.5-alpine@sha256:373193bcdbf03ded14f4fce730caddd5fd877bebf719d7829c50a75589e45c8d AS build
WORKDIR /app

COPY . ./
# CGO is disabled so the binary is fully static and can run on distroless static.
# -ldflags "-s -w" strips the symbol table and debug info to shrink the binary.
RUN --mount=type=cache,id=go-mod,target=/go/pkg/mod \
    --mount=type=cache,id=go-build,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /actalog .

FROM gcr.io/distroless/static-debian12:nonroot@sha256:afa5c872c891853ca7fcf1f12c3edb23f7eeef36189728842dd51042ff57f7ab AS runtime
WORKDIR /app
# PORT is intentionally not pinned here: Vercel injects the port its router
# forwards to, and the app defaults to 8080 (see internal/config) for local
# docker-compose/pnpm runs.
COPY --from=build /actalog ./actalog

EXPOSE 8080
ENTRYPOINT ["./actalog", "serve"]
