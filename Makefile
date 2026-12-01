# Developer commands. Run `make` for the list. Requires Docker; Node 24 for host-side targets.
.DEFAULT_GOAL := help
SHELL := /bin/bash

# Use the Node version pinned in .nvmrc when nvm has it, even if the shell default is older.
NODE_BIN := $(shell v=$$(tr -d 'v \n' < .nvmrc); ls -d $${NVM_DIR:-$$HOME/.nvm}/versions/node/v$$v.*/bin $$HOME/.nvm/versions/node/v$$v.*/bin /usr/local/opt/nvm/versions/node/v$$v.*/bin /opt/homebrew/opt/nvm/versions/node/v$$v.*/bin 2>/dev/null | sort -V | tail -1)
ifneq ($(NODE_BIN),)
export PATH := $(NODE_BIN):$(PATH)
endif

# Optional .env overrides the defaults below (docker compose reads the same file).
-include .env

POSTGRES_USER ?= app
POSTGRES_PASSWORD ?= app
POSTGRES_DB ?= app
POSTGRES_PORT ?= 5432
WEB_PORT ?= 8080
DATABASE_URL ?= postgresql://$(POSTGRES_USER):$(POSTGRES_PASSWORD)@localhost:$(POSTGRES_PORT)/$(POSTGRES_DB)
TEST_DATABASE_URL ?= postgresql://$(POSTGRES_USER):$(POSTGRES_PASSWORD)@localhost:$(POSTGRES_PORT)/app_test
E2E_BASE_URL ?= http://localhost:$(WEB_PORT)

.PHONY: help setup env up down logs ps dev test test-unit test-int test-web e2e verify lint fix \
	typecheck db-migrate db-reset clean db-up db-test-prepare

help: ## Show this help
	@echo "Usage: make <target>"
	@echo
	@grep -E '^[a-zA-Z0-9_-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "} {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

env:
	@test -f .env || { cp .env.example .env && echo "Created .env from .env.example"; }

setup: env ## Install dependencies, Playwright's Chromium and create .env
	npm ci
	npx playwright install chromium

up: ## Build and start the full stack in Docker -> http://localhost:8080
	docker compose up --build -d --wait
	@echo "Ready: http://localhost:$(WEB_PORT)"

down: ## Stop the stack (keeps the database volume)
	docker compose down

logs: ## Follow logs of all running services
	docker compose logs -f --tail=100

ps: ## Show service status
	docker compose ps

db-up:
	docker compose up -d --wait postgres

dev: env db-up ## Postgres in Docker, API + Web on the host with hot reload
	DATABASE_URL=$(DATABASE_URL) npm run db:deploy -w @app/api
	DATABASE_URL=$(DATABASE_URL) npm run dev

db-test-prepare: db-up
	docker compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$$POSTGRES_USER" -d postgres -f /docker-entrypoint-initdb.d/01-create-test-db.sql'
	DATABASE_URL=$(TEST_DATABASE_URL) npm run db:deploy -w @app/api

test: db-test-prepare ## Unit + integration + web tests (starts Postgres, migrates app_test)
	TEST_DATABASE_URL=$(TEST_DATABASE_URL) npm test

test-unit: ## API unit tests (no database needed)
	npm run test:unit

test-int: db-test-prepare ## API integration tests against app_test
	TEST_DATABASE_URL=$(TEST_DATABASE_URL) npm run test:int

test-web: ## Web tests (Vitest + Testing Library)
	npm run test:web

e2e: ## Playwright against the running stack (start it with `make up`)
	@curl -fsS $(E2E_BASE_URL)/api/health/ready >/dev/null || { echo "Stack not reachable at $(E2E_BASE_URL). Run 'make up' first."; exit 1; }
	E2E_BASE_URL=$(E2E_BASE_URL) npm run e2e

lint: ## Biome lint + format check
	npm run lint

fix: ## Biome auto-fix
	npm run fix

typecheck: ## TypeScript check in every workspace
	npm run typecheck

verify: lint typecheck test ## lint + typecheck + test + docker build + e2e (must pass before handoff)
	docker compose build
	docker compose up -d --wait
	@status=0; $(MAKE) --no-print-directory e2e || status=$$?; docker compose down; exit $$status

db-migrate: db-up ## Create a migration: make db-migrate name=add_tags
	@test -n "$(name)" || { echo "Usage: make db-migrate name=<migration_name>"; exit 1; }
	DATABASE_URL=$(DATABASE_URL) npm run db:migrate -w @app/api -- --name $(name)

db-reset: ## Recreate the local dev database from scratch: fresh volume, migrate, seed
	docker compose down -v --remove-orphans
	docker compose up -d --wait postgres
	DATABASE_URL=$(DATABASE_URL) npm run db:deploy -w @app/api
	DATABASE_URL=$(DATABASE_URL) npm run db:seed -w @app/api

clean: ## Remove containers, volumes, build output and node_modules
	docker compose --profile mongo --profile redis down -v --remove-orphans
	rm -rf node_modules apps/*/node_modules packages/*/node_modules e2e/node_modules apps/*/dist apps/api/src/generated e2e/playwright-report e2e/test-results
