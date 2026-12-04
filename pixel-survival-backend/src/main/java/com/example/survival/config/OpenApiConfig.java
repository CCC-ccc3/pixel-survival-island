package com.example.survival.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Swagger UI：http://localhost:8080/swagger-ui.html
 * 受保护接口点 Authorize，输入登录拿到的 token（不用加 Bearer 前缀）。
 */
@Configuration
public class OpenApiConfig {

    @Bean
    public OpenAPI survivalOpenAPI() {
        final String scheme = "bearerAuth";
        return new OpenAPI()
                .info(new Info()
                        .title("像素生存岛 API")
                        .version("1.0.0")
                        .description("认证与存档接口。登录后把 token 填入 Authorize 即可调试受保护接口。"))
                .addSecurityItem(new SecurityRequirement().addList(scheme))
                .components(new Components().addSecuritySchemes(scheme,
                        new SecurityScheme()
                                .type(SecurityScheme.Type.HTTP)
                                .scheme("bearer")
                                .bearerFormat("JWT")));
    }
}
