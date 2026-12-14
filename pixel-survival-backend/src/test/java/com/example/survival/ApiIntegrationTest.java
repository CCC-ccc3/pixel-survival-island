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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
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

    /* ------------------------------ 忘记密码 ------------------------------ */

    @Test
    @Order(14)
    void 用户名与注册邮箱不匹配时拒绝重置_且不泄露账号是否存在() throws Exception {
        // 邮箱错
        mockMvc.perform(post("/api/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"naiva\",\"email\":\"wrong@example.com\",\"newPassword\":\"newpass123\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("用户名与注册邮箱不匹配"));

        // 用户名不存在：同一句提示，避免被用来枚举注册用户
        mockMvc.perform(post("/api/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"nobody_here\",\"email\":\"nobody@example.com\",\"newPassword\":\"newpass123\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("用户名与注册邮箱不匹配"));
    }

    @Test
    @Order(15)
    void 新密码不合法返回400() throws Exception {
        mockMvc.perform(post("/api/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"naiva\",\"email\":\"naiva@example.com\",\"newPassword\":\"123\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("密码长度需为 6–32 位"));

        mockMvc.perform(post("/api/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"naiva\",\"email\":\"not-an-email\",\"newPassword\":\"newpass123\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    @Order(16)
    void 重置成功后旧密码失效_新密码可登录() throws Exception {
        // 单独开一个账号，避免影响前面用例里的 token 与密码
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"resetuser\",\"email\":\"reset@example.com\",\"password\":\"oldpass123\"}"))
                .andExpect(status().isCreated());

        mockMvc.perform(post("/api/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"resetuser\",\"email\":\"RESET@example.com\",\"newPassword\":\"newpass456\"}"))
                .andExpect(status().isNoContent());

        // 邮箱大小写不影响匹配，但旧密码已经不能用了
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"resetuser\",\"password\":\"oldpass123\"}"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"resetuser\",\"password\":\"newpass456\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.username").value("resetuser"));
    }

    /* ---------------- v4.5：三个存档槽 + 结局时间线 ---------------- */

    @Test
    @Order(17)
    void 三个槽位各存各的_互不覆盖() throws Exception {
        for (int slot = 1; slot <= 3; slot += 1) {
            mockMvc.perform(post("/api/saves/" + slot)
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"stateJson\":\"slot-" + slot + "\",\"day\":" + slot
                                    + ",\"phase\":\"day\",\"route\":null}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.day").value(slot));
        }

        mockMvc.perform(get("/api/saves").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                // 列表必须带 slot，否则主菜单会把三条存档全认成 1 号槽
                .andExpect(jsonPath("$[0].slot").value(1))
                .andExpect(jsonPath("$[1].slot").value(2))
                .andExpect(jsonPath("$[2].slot").value(3));

        mockMvc.perform(get("/api/saves/2").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stateJson").value("slot-2"))
                .andExpect(jsonPath("$.day").value(2));

        // 删掉 2 号槽不影响 1、3 号
        mockMvc.perform(delete("/api/saves/2").header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/saves/2").header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/saves/1").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stateJson").value("slot-1"));
    }

    @Test
    @Order(18)
    void 槽位越界返回400() throws Exception {
        mockMvc.perform(get("/api/saves/9").header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/saves/0")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"stateJson\":\"{}\",\"day\":1,\"phase\":\"day\",\"route\":null}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    @Order(19)
    void 对局历史按时间倒序且允许重复结局() throws Exception {
        for (int i = 1; i <= 2; i += 1) {
            mockMvc.perform(post("/api/endings/history")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"endingId\":\"signal_lost\",\"day\":10,\"alive\":" + i
                                    + ",\"difficulty\":\"normal\",\"route\":\"signal\",\"slot\":1}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.endingId").value("signal_lost"))
                    .andExpect(jsonPath("$.alive").value(i));
        }

        MvcResult result = mockMvc.perform(get("/api/endings/history").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andReturn();
        JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
        // 同一结局可以出现两次，最新的一条在前
        assertThat(body.get(0).get("alive").asInt()).isEqualTo(2);
        assertThat(body.get(1).get("alive").asInt()).isEqualTo(1);
    }

    @Test
    @Order(20)
    void 对局历史参数不合法返回400_未登录返回401() throws Exception {
        mockMvc.perform(post("/api/endings/history")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"endingId\":\"signal_lost\",\"day\":10,\"alive\":9,\"difficulty\":\"normal\"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/endings/history")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"endingId\":\"signal_lost\",\"day\":10,\"alive\":1,\"difficulty\":\"insane\"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/endings/history")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"endingId\":\"signal_lost\",\"day\":10,\"alive\":1,\"difficulty\":\"normal\"}"))
                .andExpect(status().isUnauthorized());
        // 剧本只有 10 天，day 超过 11（第 10 夜进位后的判定日）应被拒
        mockMvc.perform(post("/api/endings/history")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"endingId\":\"signal_lost\",\"day\":12,\"alive\":1,\"difficulty\":\"normal\"}"))
                .andExpect(status().isBadRequest());
    }
}
