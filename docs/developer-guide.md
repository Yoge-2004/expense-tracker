# Production Developer Guide

End-to-end engineering handbook for building, testing, documenting, and shipping changes across all four runtimes of Expense Tracker.

## 1. Prerequisites

| Tool | Minimum Version | Used By |
| --- | --- | --- |
| JDK (Eclipse Temurin) | Java 27 | Spring Boot backend (`./mvnw`) |
| Node.js & npm | Node 22+ / npm 10+ | Web frontend unit tests, stylelint, Expo mobile app |
| Python & `uv` | Python 3.14+ | ML FastAPI service, training pipelines, Playwright E2E |
| Docker / Compose | Docker 26+ | Unified production container builds |

## 2. Environment Configuration

Configure local secrets via `.env` (never commit `.env` files to Git):

```bash
# Backend core (Spring Boot)
SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5432/expense_tracker
SPRING_DATASOURCE_USERNAME=postgres
SPRING_DATASOURCE_PASSWORD=your_secure_password
JWT_SECRET=replace-with-a-64-byte-base64-secret-key
APP_AUTH_EMAIL_VERIFICATION_ENABLED=false

# Optional OAuth & ML sidecar
GOOGLE_OAUTH_CLIENT_ID=your-client-id.apps.googleusercontent.com
APP_ML_SERVICE_URL=http://localhost:8000

# Mobile client (mobile/.env)
EXPO_PUBLIC_API_BASE_URL=http://localhost:8080
```

## 3. Running Each Runtime Locally

### Backend (Java 27 / Spring Boot)

```bash
./mvnw spring-boot:run
# Verify health and runtime stack metadata:
curl -s http://localhost:8080/api/health/architecture | jq
```

### Web Frontend (Zero-Build ES6+ Studio)

Spring Boot serves `frontend/` directly at `http://localhost:8080`. When developing frontend assets standalone, any static server works because `frontend/js/core/api-config.js` auto-discovers `http://localhost:8080`:

```bash
python3 -m http.server 5500 --directory frontend
# Open http://localhost:5500/index.html
```

### Mobile & Adaptive Desktop App (Expo / React Native)

```bash
cd mobile
npm ci
npx expo start          # Interactive menu: Android (a), iOS (i), Web/Desktop (w)
```

### ML Inference Microservice (Python 3.14 / FastAPI)

```bash
cd ml
uv sync
uv run uvicorn api.main:app --host 0.0.0.0 --port 8000 --reload
# Verify prediction endpoint:
curl -s -X POST http://localhost:8000/predict \
  -H "Content-Type: application/json" \
  -d '{"description":"BigBasket Weekly Groceries","amount":2450}' | jq
```

## 4. Verification & Test Suites

Run the targeted test suite for every layer you touch before opening a pull request:

```bash
# 1. Java unit & integration tests
./mvnw test

# 2. Web frontend unit tests & CSS lint
node --test frontend/tests/frontend.unit.test.mjs
npx stylelint "frontend/css/**/*.css"

# 3. Mobile TypeScript typecheck, lint & Jest tests
cd mobile && npx tsc --noEmit && npm test

# 4. Python ML service tests
cd ml && uv run pytest -q
```

## 5. End-to-End API Usage Examples

### Authenticate and Fetch Monthly Report (`curl`)

```bash
# 1. Obtain a JWT Bearer token
TOKEN=$(curl -s -X POST http://localhost:8080/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"alex@example.com","password":"StrongPassword!2026"}' | jq -r '.token')

# 2. Create an expense
curl -s -X POST http://localhost:8080/api/expenses/user/1 \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "description": "Third Wave Coffee",
    "amount": 320.00,
    "date": "2026-12-26",
    "categoryName": "Food & Dining"
  }' | jq

# 3. Export an executive PDF range report
curl -s -L "http://localhost:8080/api/reports/user/1/export/range/pdf?from=2026-12-01&to=2026-12-31&currency=INR" \
  -H "Authorization: Bearer $TOKEN" \
  -o executive-report.pdf
```

## 6. Documentation & Commenting Standards

Every public class, exported function, custom React hook, and FastAPI endpoint must document **purpose**, **parameters/return contracts**, **edge cases/side effects**, and at least one **usage example**.

### Java (Javadoc)

```java
/**
 * Builds an HTTP 200 response carrying {@code body} with {@code Cache-Control: no-store},
 * {@code Pragma: no-cache}, and {@code X-Content-Type-Options: nosniff}.
 *
 * <pre>{@code
 * return HttpResponseSupport.noStoreOk(UserProfileDto.from(user));
 * }</pre>
 *
 * @param body serializable response payload
 * @param <T>  response body type
 * @return hardened HTTP 200 {@link ResponseEntity}
 */
```

### JavaScript (JSDoc — Web Frontend)

```js
/**
 * Subscribes a listener to a named application event and returns an unsubscribe handle.
 *
 * @param {string} event - Namespaced event key (e.g. {@code "expense:created"}).
 * @param {(payload: any) => void} fn - Callback invoked synchronously on emit.
 * @returns {() => void} Cleanup function that detaches the listener.
 * @example
 * const off = bus.on("expense:created", (tx) => refreshLedger(tx.id));
 * // Later during teardown:
 * off();
 */
```

### TypeScript / React Native (TSDoc — Mobile App)

```ts
/**
 * Computes Material 3 adaptive window size classes and navigation chrome geometry.
 *
 * @returns Reactive layout metrics (`widthClass`, `navigationMode`, `contentWidth`).
 * @example
 * const { navigationMode, contentWidth } = useWindowSizeClass();
 * const columns = contentWidth >= 900 ? 3 : contentWidth >= 600 ? 2 : 1;
 */
```

### Python (Google-Style Docstrings — ML Service)

```python
def predict_category(description: str, amount: float) -> dict[str, object]:
    """Predicts the most likely expense category for a transaction.

    Args:
        description: Raw merchant or ledger description text.
        amount: Positive transaction amount in the user's currency.

    Returns:
        Dictionary containing ``category``, ``confidence``, and ``model_version``.

    Examples:
        >>> predict_category("Uber Airport Cab", 820.0)
        {'category': 'Transport', 'confidence': 0.96, 'model_version': 'hybrid-v2'}
    """
```
