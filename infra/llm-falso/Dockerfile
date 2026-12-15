FROM golang:1.27.5 AS build
WORKDIR /src
COPY go.mod ./
COPY *.go ./
RUN test -z "$(gofmt -l .)" && go vet ./...
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /llm .

FROM scratch
COPY --from=build /llm /llm
USER 65532:65532
EXPOSE 8090
ENTRYPOINT ["/llm"]
