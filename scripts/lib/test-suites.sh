#!/usr/bin/env bash
# Modular test-suite runner functions sourced by scripts/run-all-tests.sh.

run_backend() {
    echo ""
    info "═══════════════════════════════════════════════════════════════"
    info "  Backend Java Tests (JUnit + Mockito + Cucumber BDD)"
    info "═══════════════════════════════════════════════════════════════"

    if ! check_prereq java; then
        fail "Java not installed — skipping backend tests"
        TOTAL_FAIL=$((TOTAL_FAIL + 1))
        return
    fi

    info "Running: ./mvnw test"
    if ./mvnw test 2>&1 | tail -30; then
        success "Backend tests passed ✓"
    else
        fail "Backend tests failed ✗"
        TOTAL_FAIL=$((TOTAL_FAIL + 1))
    fi
}

# ─── Playwright Java E2E Tests ──────────────────────────────────────────────
run_playwright_java() {
    echo ""
    info "═══════════════════════════════════════════════════════════════"
    info "  Playwright Java E2E Tests (29 browser tests)"
    info "═══════════════════════════════════════════════════════════════"

    if ! check_prereq java; then
        fail "Java not installed — skipping Playwright Java tests"
        TOTAL_FAIL=$((TOTAL_FAIL + 1))
        return
    fi

    info "These tests require a Playwright browser binary."
    info "If this is your first run, the binary will be downloaded automatically."

    info "Running: ./mvnw test -Dtest=PlaywrightE2ETest -Dplaywright=true"
    if ./mvnw test -Dtest=PlaywrightE2ETest -Dplaywright=true 2>&1 | tail -30; then
        success "Playwright Java E2E tests passed ✓"
    else
        fail "Playwright Java E2E tests failed ✗"
        TOTAL_FAIL=$((TOTAL_FAIL + 1))
    fi
}

# ─── Playwright TypeScript E2E Tests ────────────────────────────────────────
run_playwright_ts() {
    echo ""
    info "═══════════════════════════════════════════════════════════════"
    info "  Playwright TypeScript E2E Tests (162 browser tests)"
    info "═══════════════════════════════════════════════════════════════"

    if ! check_prereq npm; then
        fail "npm not installed — skipping Playwright TypeScript tests"
        TOTAL_FAIL=$((TOTAL_FAIL + 1))
        return
    fi

    if [[ ! -d e2e/node_modules ]]; then
        info "Installing e2e dependencies..."
        (cd e2e && npm install) || { fail "npm install failed"; TOTAL_FAIL=$((TOTAL_FAIL + 1)); return; }
    fi

    info "Ensuring Chromium browser is installed..."
    (cd e2e && npx playwright install chromium) || warn "Playwright browser install failed"

    info "Running: cd e2e && npm test"
    if (cd e2e && npm test) 2>&1 | tail -30; then
        success "Playwright TypeScript E2E tests passed ✓"
    else
        fail "Playwright TypeScript E2E tests failed ✗"
        TOTAL_FAIL=$((TOTAL_FAIL + 1))
    fi
}

# ─── Mobile Jest Unit Tests ─────────────────────────────────────────────────
run_mobile_unit() {
    echo ""
    info "═══════════════════════════════════════════════════════════════"
    info "  Mobile Jest Unit Tests (60+ tests)"
    info "═══════════════════════════════════════════════════════════════"

    if ! check_prereq npm; then
        fail "npm not installed — skipping mobile unit tests"
        TOTAL_FAIL=$((TOTAL_FAIL + 1))
        return
    fi

    if [[ ! -d mobile/node_modules ]]; then
        info "Installing mobile dependencies..."
        (cd mobile && npm install) || { fail "npm install failed"; TOTAL_FAIL=$((TOTAL_FAIL + 1)); return; }
    fi

    info "Running: cd mobile && npm test"
    if (cd mobile && npm test) 2>&1 | tail -30; then
        success "Mobile Jest unit tests passed ✓"
    else
        fail "Mobile Jest unit tests failed ✗"
        TOTAL_FAIL=$((TOTAL_FAIL + 1))
    fi
}

# ─── Mobile Detox E2E Tests ─────────────────────────────────────────────────
run_mobile_e2e() {
    echo ""
    info "═══════════════════════════════════════════════════════════════"
    info "  Mobile Detox E2E Tests (20+ tests)"
    info "═══════════════════════════════════════════════════════════════"

    if [[ "$PLATFORM" == "macOS" ]]; then
        info "Platform: macOS — using iOS simulator"
        CONFIG="ios.sim.debug"
    elif [[ "$PLATFORM" == "Linux" ]]; then
        info "Platform: Linux — using Android emulator"
        CONFIG="android.emu.debug"
    else
        warn "Detox E2E tests are best run on macOS (iOS) or Linux (Android). Skipping on $PLATFORM"
        return
    fi

    if ! command -v detox &>/dev/null; then
        warn "detox-cli not found. Install with: npm install -g detox-cli"
        warn "Skipping mobile E2E tests"
        TOTAL_FAIL=$((TOTAL_FAIL + 1))
        return
    fi

    if [[ ! -d mobile/node_modules ]]; then
        info "Installing mobile dependencies..."
        (cd mobile && npm install) || { fail "npm install failed"; TOTAL_FAIL=$((TOTAL_FAIL + 1)); return; }
    fi

    info "Building app for $CONFIG..."
    (cd mobile && detox build -c "$CONFIG") || { fail "detox build failed"; TOTAL_FAIL=$((TOTAL_FAIL + 1)); return; }

    info "Running: cd mobile && detox test -c $CONFIG"
    if (cd mobile && detox test -c "$CONFIG") 2>&1 | tail -30; then
        success "Mobile Detox E2E tests passed ✓"
    else
        fail "Mobile Detox E2E tests failed ✗"
        TOTAL_FAIL=$((TOTAL_FAIL + 1))
    fi
}

