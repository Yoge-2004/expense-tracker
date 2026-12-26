package com.example.expensetracker.cucumber;

import com.example.expensetracker.cucumber.CucumberSpringConfig.TestContext;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import io.cucumber.java.Before;
import io.cucumber.java.en.Given;
import io.cucumber.java.en.Then;
import io.cucumber.java.en.When;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import java.util.LinkedHashMap;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

import com.example.expensetracker.domain.user.dto.auth.AuthResponse;
import com.example.expensetracker.domain.user.dto.profile.UserDto;
import com.example.expensetracker.domain.user.model.User;




/**
 * Step definitions for the authentication feature.
 *
 * <p>These steps drive the real Spring Boot application via MockMvc. Registration and
 * login produce a JWT token that is stored in the shared {@link TestContext} and used
 * by subsequent steps (e.g. creating expenses) as a Bearer token.</p>
 */
public class AuthSteps {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private TestContext ctx;

    @Before
    public void resetContext() {
        ctx.reset();
    }

    @Given("the application is running with a test database")
    public void applicationRunning() {
        // No-op — @SpringBootTest in CucumberSpringConfig already started the app with H2.
    }

    @When("I register a new unique user with name {string} username {string} password {string} and currency {string}")
    public void registerUniqueUser(String name, String username, String password, String currency) throws Exception {
        // Generate a unique email+username to avoid duplicate-key conflicts when the Cucumber
        // engine runs scenarios more than once in the same cached Spring context.
        String uniqueSuffix = String.valueOf(System.nanoTime());
        String uniqueEmail = "user" + uniqueSuffix + "@test.com";
        String uniqueUsername = username + "_" + uniqueSuffix;

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("username", uniqueUsername);
        body.put("email", uniqueEmail);
        body.put("password", password);
        body.put("currency", currency);

        MvcResult result = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andReturn();

        ctx.lastResponse = result;
        if (result.getResponse().getStatus() == 201) {
            JsonNode json = objectMapper.readTree(result.getResponse().getContentAsString());
            ctx.userId = json.has("id") ? json.get("id").asLong() : null;
            ctx.email = uniqueEmail;
        }
    }

    @When("I register with name {string} username {string} email {string} password {string} and currency {string}")
    public void register(String name, String username, String email,
            String password, String currency) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("username", username);
        body.put("email", email);
        body.put("password", password);
        body.put("currency", currency);

        MvcResult result = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andReturn();

        ctx.lastResponse = result;
        // Registration returns 201 Created with a UserDto (id, name, email, etc.)
        if (result.getResponse().getStatus() == 201) {
            JsonNode json = objectMapper.readTree(result.getResponse().getContentAsString());
            ctx.userId = json.has("id") ? json.get("id").asLong() : null;
            ctx.email = email;
        }
    }

    @Given("a user with email {string} already exists")
    public void userAlreadyExists(String email) throws Exception {
        register("Existing User", "existing_" + System.currentTimeMillis(), email, "SecurePass123", "INR");
        ctx.reset();
        ctx.email = email;
    }

    @Given("a user with email {string} and password {string} already exists")
    public void userAlreadyExistsWithPassword(String email, String password) throws Exception {
        register("Login User", "loginuser_" + System.currentTimeMillis(), email, password, "INR");
        String savedEmail = ctx.email != null ? ctx.email : email;
        ctx.reset();
        ctx.email = savedEmail;
    }

    @When("I log in with email {string} and password {string}")
    public void login(String email, String password) throws Exception {
        // Use the unique email from ctx.email (set during registration) if available,
        // because the register step appends a timestamp suffix to avoid duplicates.
        String loginEmail = ctx.email != null ? ctx.email : email;
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("email", loginEmail);
        body.put("password", password);

        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andReturn();

        ctx.lastResponse = result;
        // Login returns 200 OK with an AuthResponse (token, userId, name, currency, hasSecurityPin)
        if (result.getResponse().getStatus() == 200) {
            JsonNode json = objectMapper.readTree(result.getResponse().getContentAsString());
            ctx.authToken = json.has("token") ? json.get("token").asString() : null;
            ctx.userId = json.has("userId") ? json.get("userId").asLong() : null;
            ctx.email = email;
        }
    }

    @When("I request expenses for user {int} without authentication")
    public void requestWithoutAuth(int userId) throws Exception {
        ctx.lastResponse = mockMvc.perform(get("/api/expenses/user/" + userId))
                .andReturn();
    }

    @Then("the response status should be {int}")
    public void verifyStatus(int expectedStatus) throws Exception {
        assertNotNull(ctx.lastResponse, "No response was captured — a prior step may have failed");
        assertEquals(expectedStatus, ctx.lastResponse.getResponse().getStatus(),
                "Response body: " + ctx.lastResponse.getResponse().getContentAsString());
    }

    @Then("the response should contain a token")
    public void verifyToken() throws Exception {
        assertNotNull(ctx.lastResponse, "No response captured");
        JsonNode json = objectMapper.readTree(ctx.lastResponse.getResponse().getContentAsString());
        assertTrue(json.has("token"), "Response should contain a 'token' field");
        assertNotNull(json.get("token").asString(), "Token should not be null");
        assertFalse(json.get("token").asString().isBlank(), "Token should not be blank");
    }

    @Then("the response should contain a user id")
    public void verifyUserIdInResponse() throws Exception {
        assertNotNull(ctx.lastResponse, "No response captured");
        JsonNode json = objectMapper.readTree(ctx.lastResponse.getResponse().getContentAsString());
        // Registration returns UserDto with 'id' field; login returns AuthResponse with 'userId' field.
        boolean hasId = json.has("id") || json.has("userId");
        assertTrue(hasId, "Response should contain an 'id' or 'userId' field");
    }

    @Then("the response message should contain {string}")
    public void verifyMessageContains(String fragment) throws Exception {
        assertNotNull(ctx.lastResponse, "No response captured");
        String body = ctx.lastResponse.getResponse().getContentAsString();
        // The error response may be JSON with a "message" field, or plain text.
        if (body.trim().startsWith("{")) {
            JsonNode json = objectMapper.readTree(body);
            String message = json.has("message") ? json.get("message").asString() : "";
            assertTrue(message.toLowerCase().contains(fragment.toLowerCase()),
                    "Expected message to contain '" + fragment + "' but was: " + message);
        } else {
            assertTrue(body.toLowerCase().contains(fragment.toLowerCase()),
                    "Expected body to contain '" + fragment + "' but was: " + body);
        }
    }
}
