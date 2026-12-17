.PHONY: run build tidy web-install web-build web-dev

tidy:
	go mod tidy

web-install:
	pnpm --dir web install

web-build:
	pnpm --dir web build

web-dev:
	pnpm --dir web dev

run:
	@test -f internal/web/dist/index.html || pnpm --dir web build
	mkdir -p ./data
	SWISSY_DB=./data/swissy.db SMTP_ADDR=:2525 go run ./cmd

build: web-build
	CGO_ENABLED=0 go build -ldflags="-s -w" -o bin/swissy ./cmd
