package com.example.survival;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 集成测试：用 H2 内存库把「注册 → 当前用户 → 存档读写 → 未登录拦截」整条链路跑一遍。
 * 这同时验证了 Java 8 下的 Spring Boot 2.7 + Hibernate 5.6 + Spring Security 5.7 配置可用。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class ApiIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    private static String token;

    @Test
    @Order(1)
    void 注册成功返回201与JWT() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"naiva\",\"email\":\"naiva@example.com\",\"password\":\"123456\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.user.username").value("naiva"))
                .andReturn();

        JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
        token = body.get("token").asText();
        assertThat(token).isNotBlank();
    }

    @Test
    @Order(2)
    void 重复用户名注册返回409() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"naiva\",\"email\":\"other@example.com\",\"password\":\"123456\"}"))
                .andExpect(status().isConflict());
    }

    @Test
    @Order(3)
    void 参数不合法返回400() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"a\",\"email\":\"bad\",\"password\":\"123\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
    }

    @Test
    @Order(4)
    void 未登录访问受保护接口返回401() throws Exception {
        mockMvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("未登录或登录已过期"));
    }

    @Test
    @Order(5)
    void 带JWT可读取当前用户() throws Exception {
        mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("naiva"))
                .andExpect(jsonPath("$.passwordHash").doesNotExist());
    }

    @Test
    @Order(6)
    void 无存档时返回204空响应() throws Exception {
        mockMvc.perform(get("/api/saves/current").header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());
    }

    @Test
    @Order(7)
    void 保存后能读回同一条存档且再次保存为覆盖() throws Exception {
        mockMvc.perform(post("/api/saves/current")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"day\":2,\"phase\":\"day\",\"route\":\"signal\",\"stateJson\":\"{\\\"day\\\":2,\\\"water\\\":2}\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.day").value(2));

        mockMvc.perform(post("/api/saves/current")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"day\":3,\"phase\":\"night\",\"route\":\"signal\",\"stateJson\":\"{\\\"day\\\":3}\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.day").value(3));

        MvcResult result = mockMvc.perform(get("/api/saves/current").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.day").value(3))
                .andExpect(jsonPath("$.phase").value("night"))
                .andExpect(jsonPath("$.route").value("signal"))
                .andReturn();

        JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
        assertThat(body.get("stateJson").asText()).contains("\"day\":3");
    }

    @Test
    @Order(8)
    void 越权写入他人存档不可能发生_接口不接受userId字段() throws Exception {
        mockMvc.perform(post("/api/saves/current")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\":999,\"day\":1,\"phase\":\"day\",\"stateJson\":\"{}\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.day").value(1));
    }

    @Test
    @Order(9)
    void 未登录读取结局收录返回401() throws Exception {
        mockMvc.perform(get("/api/endings"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("未登录或登录已过期"));
    }

    @Test
    @Order(10)
    void 新账号的结局收录为空列表() throws Exception {
        mockMvc.perform(get("/api/endings").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unlocked").isArray())
                .andExpect(jsonPath("$.unlocked.length()").value(0));
    }

    @Test
    @Order(11)
    void 解锁结局后可读回且重复解锁幂等() throws Exception {
        mockMvc.perform(post("/api/endings")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"endingId\":\"rescue\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.endingId").value("rescue"))
                .andExpect(jsonPath("$.firstUnlock").value(true))
                .andExpect(jsonPath("$.unlockedAt").isNotEmpty());

        mockMvc.perform(post("/api/endings")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"endingId\":\"rescue\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.firstUnlock").value(false));

        MvcResult result = mockMvc.perform(get("/api/endings").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unlocked.length()").value(1))
                .andExpect(jsonPath("$.unlocked[0].endingId").value("rescue"))
                .andReturn();

        String body = result.getResponse().getContentAsString();
        assertThat(body).contains("\"unlockedAt\"");
    }

    @Test
    @Order(12)
    void 结局收录按账号隔离_另一个账号看不到() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"naiva2\",\"email\":\"naiva2@example.com\",\"password\":\"123456\"}"))
                .andExpect(status().isCreated())
                .andReturn();

        JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
        String otherToken = body.get("token").asText();

        mockMvc.perform(get("/api/endings").header("Authorization", "Bearer " + otherToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unlocked.length()").value(0));

        mockMvc.perform(post("/api/endings")
                        .header("Authorization", "Bearer " + otherToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"endingId\":\"all_dead\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.firstUnlock").value(true));

        // 第一个账号仍然只有自己解锁的那一条
        mockMvc.perform(get("/api/endings").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unlocked.length()").value(1))
                .andExpect(jsonPath("$.unlocked[0].endingId").value("rescue"));
    }

    @Test
    @Order(13)
    void 非法结局id返回400而不是写库() throws Exception {
        mockMvc.perform(post("/api/endings")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"endingId\":\"BAD ID!\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("endingId 只允许小写字母、数字与下划线"));

        mockMvc.perform(post("/api/endings")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"endingId\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("endingId 不能为空"));
    }
}
