# Task runner. `just check` is the gate, locally and in CI.
# Installed by harness-setup; the recipes wrap the npm scripts of package.json.

# Shell: sh (the owner works on macOS and Linux; the kit's Windows block needs
# just >= 1.31 and was dropped — see docs/harness/ when it matters).

# List the available recipes
default:
    @just --list

# Start the application locally (Vite dev server, http://localhost:5173)
dev:
    npm run dev

# Run the test suite once; `just test <filter>` runs a subset (Vitest filter on file paths)
test *args:
    npx vitest run {{args}}

# Type-check with JSDoc + tsc on src/utils (jsconfig.json). ADVISORY ONLY, by the
# owner's documented decision (see jsconfig.json): not part of preflight or check.
typecheck:
    npm run types

# Lint; warnings fail
lint:
    npx eslint . --max-warnings 0

# Dead code: unused files, exports and dependencies (knip; functions/ is its own workspace).
# Dependency boundaries between layers are enforced by the lint (eslint.config.js).
deadcode:
    npx knip

# Edit-loop gate, run after every change (check stays the gate before a commit).
# typecheck is deliberately absent: see its recipe.
preflight: lint test deadcode

# Everything that must pass before a commit: preflight plus the production build
check: preflight
    npm run build
