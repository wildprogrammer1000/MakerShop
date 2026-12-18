package com.makerju.makershop;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.assertEquals;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = "springdoc.paths-to-match=/api/**")
@EnabledIfEnvironmentVariable(named = "EXPORT_DOCS", matches = "true")
class DocumentationTests {
    @Test
    void export(@LocalServerPort int port, @Autowired JdbcTemplate db) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/v3/api-docs")).build();
        var response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());
        assertEquals(200, response.statusCode());
        Files.writeString(Path.of("build/openapi.json"), response.body());

        // Export metadata only. No rows, connection details or column defaults.
        var schema = db.queryForList("""
            SELECT c.TABLE_NAME AS tableName, c.COLUMN_NAME AS field, c.COLUMN_TYPE AS dataType,
                   c.IS_NULLABLE AS nullable, c.COLUMN_KEY AS keyType, c.EXTRA AS extra,
                   k.REFERENCED_TABLE_NAME AS parentTable, k.REFERENCED_COLUMN_NAME AS parentField
            FROM information_schema.COLUMNS c
            LEFT JOIN information_schema.KEY_COLUMN_USAGE k
              ON k.TABLE_SCHEMA=c.TABLE_SCHEMA AND k.TABLE_NAME=c.TABLE_NAME
             AND k.COLUMN_NAME=c.COLUMN_NAME AND k.REFERENCED_TABLE_NAME IS NOT NULL
            WHERE c.TABLE_SCHEMA=DATABASE() AND c.TABLE_NAME <> 'flyway_schema_history'
            ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION
            """);
        new JsonMapper().writeValue(Path.of("build/schema.json").toFile(), schema);
    }
}
