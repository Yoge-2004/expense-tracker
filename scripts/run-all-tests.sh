#!/usr/bin/env bash
#
# run-all-tests.sh — Run all test suites in the Expense Tracker project.
#
# Usage:
#   ./scripts/run-all-tests.sh [options]
#
# Options:
#   --backend          Run only backend Java tests (JUnit + Mockito + Cucumber)
#   --playwright-java  Run only Playwright Java E2E tests (requires browser binary)
#   --playwright-ts    Run only Playwright TypeScript E2E tests (requires Node.js)
#   --mobile-unit      Run only mobile Jest unit tests (requires Node.js)
#   --mobile-e2e       Run only mobile Detox E2E tests (requires simulator/emulator)
#   --all              Run all test suites (default)
#   --install-deps     Install dependencies before running tests
#   --help, -h         Show this help message
#
# Examples:
#   ./scripts/run-all-tests.sh                    # run all tests
#   ./scripts/run-all-tests.sh --backend          # backend only
#   ./scripts/run-all-tests.sh --mobile-unit      # mobile unit tests only
#   ./scripts/run-all-tests.sh --install-deps     # install deps then run all
#
# Prerequisites:
#   - Java 27 (JDK) + Maven (or use ./mvnw)
#   - Node.js 18+ and npm
#   - For Playwright: npx playwright install chromium
#   - For mobile E2E: detox-cli + iOS simulator or Android emulator
#
set -euo pipefail

# ─── Colors ─────────────────────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

info()    { echo -e "${BLUE}[INFO]${NC}  $*"; }
success() { echo -e "${GREEN}[PASS]${NC}  $*"; }
warn()    { echo -e "${YELLOW}[WARN]${NC}  $*"; }
fail()    { echo -e "${RED}[FAIL]${NC}  $*"; }

# ─── Defaults ───────────────────────────────────────────────────────────────
RUN_BACKEND=true
RUN_PLAYWRIGHT_JAVA=false
RUN_PLAYWRIGHT_TS=false
RUN_MOBILE_UNIT=false
RUN_MOBILE_E2E=false
INSTALL_DEPS=false
TOTAL_FAIL=0

# ─── Parse Arguments ────────────────────────────────────────────────────────
while [[ $# -gt 0 ]]; do
    case "$1" in
        --backend)          RUN_BACKEND=true; RUN_PLAYWRIGHT_JAVA=false; RUN_PLAYWRIGHT_TS=false; RUN_MOBILE_UNIT=false; RUN_MOBILE_E2E=false; shift ;;
        --playwright-java)  RUN_BACKEND=false; RUN_PLAYWRIGHT_JAVA=true; shift ;;
        --playwright-ts)    RUN_BACKEND=false; RUN_PLAYWRIGHT_TS=true; shift ;;
        --mobile-unit)      RUN_BACKEND=false; RUN_MOBILE_UNIT=true; shift ;;
        --mobile-e2e)       RUN_BACKEND=false; RUN_MOBILE_E2E=true; shift ;;
        --all)              RUN_BACKEND=true; RUN_PLAYWRIGHT_JAVA=true; RUN_PLAYWRIGHT_TS=true; RUN_MOBILE_UNIT=true; RUN_MOBILE_E2E=false; shift ;;
        --install-deps)     INSTALL_DEPS=true; shift ;;
        --help|-h)
            head -35 "$0" | tail -33
            exit 0
            ;;
        *)
            fail "Unknown option: $1"
            exit 1
            ;;
    esac
done

# ─── Detect Platform ────────────────────────────────────────────────────────
PLATFORM=$(uname -s)
case "$PLATFORM" in
    Darwin*) PLATFORM="macOS" ;;
    Linux*)  PLATFORM="Linux" ;;
    MINGW*|MSYS*|CYGWIN*|Windows_NT) PLATFORM="Windows" ;;
esac
info "Detected platform: $PLATFORM"

# ─── Check Prerequisites ────────────────────────────────────────────────────
check_prereq() {
    if ! command -v "$1" &>/dev/null; then
        warn "$1 not found — skipping related tests"
        return 1
    fi
    return 0
}

# ─── Install Dependencies ──────────────────────────────────────────────────
if [[ "$INSTALL_DEPS" == true ]]; then
    info "Installing dependencies..."
    if check_prereq java; then
        info "  Installing Maven dependencies..."
        ./mvnw dependency:resolve -q || warn "Maven dependency install failed (may need network)"
    fi
    if check_prereq npm; then
        info "  Installing e2e/ Playwright dependencies..."
        (cd e2e && npm install) || warn "e2e npm install failed"
        info "  Installing mobile/ Jest dependencies..."
        (cd mobile && npm install) || warn "mobile npm install failed"
    fi
fi

# ─── Backend Java Tests ─────────────────────────────────────────────────────
source "$(dirname "${BASH_SOURCE[0]}")/lib/test-suites.sh"

# ─── Run Selected Suites ────────────────────────────────────────────────────
if [[ "$RUN_BACKEND" == true ]]; then         run_backend; fi
if [[ "$RUN_PLAYWRIGHT_JAVA" == true ]]; then run_playwright_java; fi
if [[ "$RUN_PLAYWRIGHT_TS" == true ]]; then   run_playwright_ts; fi
if [[ "$RUN_MOBILE_UNIT" == true ]]; then     run_mobile_unit; fi
if [[ "$RUN_MOBILE_E2E" == true ]]; then      run_mobile_e2e; fi

# ─── Summary ────────────────────────────────────────────────────────────────
echo ""
info "═══════════════════════════════════════════════════════════════"
if [[ $TOTAL_FAIL -eq 0 ]]; then
    success "  ALL TEST SUITES PASSED ✓"
else
    fail "  $TOTAL_FAIL TEST SUITE(S) FAILED ✗"
fi
info "═══════════════════════════════════════════════════════════════"

exit $TOTAL_FAIL
