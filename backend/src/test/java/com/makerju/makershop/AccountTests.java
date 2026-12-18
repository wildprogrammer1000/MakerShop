package com.makerju.makershop;

import java.net.*;
import java.net.http.*;
import java.util.Map;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties={"server.servlet.session.cookie.secure=false", "makershop.admin-email=operator@example.org",
                "ADMIN_BOOTSTRAP_PASSWORD=only-for-isolated-account-tests"})
@EnabledIfEnvironmentVariable(named="EXPORT_DOCS", matches="true")
class AccountTests {
    @LocalServerPort int port;
    @MockitoBean JavaMailSender mail;
    @Autowired MemberMapper db;
    private final JsonMapper json = new JsonMapper();
    private final String password = "Test123!";
    private String code;

    class Browser {
        final HttpClient client = HttpClient.newBuilder().cookieHandler(new CookieManager()).build();
        String request(String method, String path, Object data, int expected, boolean csrf) throws Exception {
            var req = HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/"+path));
            if (csrf) req.header("X-CSRF-TOKEN",json.readTree(get("auth/session",200)).get("csrf").asString());
            if (data != null) req.header("Content-Type","application/json")
                .method(method,HttpRequest.BodyPublishers.ofString(json.writeValueAsString(data)));
            var res = client.send(req.build(),HttpResponse.BodyHandlers.ofString());
            assertEquals(expected,res.statusCode(),path+" "+res.body());
            return res.body();
        }
        String get(String path, int status) throws Exception {return request("GET",path,null,status,false);}
        String post(String path,Object data,int status) throws Exception {return request("POST",path,data,status,true);}
    }

    @Test void lifecycle() throws Exception {
        doAnswer(call -> {
            var message = (SimpleMailMessage)call.getArgument(0);
            var match = Pattern.compile("[0-9]{8}").matcher(message.getText());
            assertTrue(match.find());
            code = match.group();
            return null;
        }).when(mail).send(any(SimpleMailMessage.class));
        var user = new Browser();
        var other = new Browser();
        var address = Map.of("email","guest@example.org");
        var login = Map.of("account",address,"password",password);
        user.get("admin/dashboard",401);
        user.request("POST","auth/login",login,403,false);
        user.post("auth/signup/code",address,200);
        var proof = Map.of("account",address,"code",code);
        var registration = Map.of("proof",proof,"nickname","고양이","terms",true,"privacy",true,"password",password);
        other.post("auth/signup",registration,400);
        user.post("auth/signup",Map.of("proof",proof,"nickname","cat","terms",false,"privacy",true,"password",password),400);
        user.post("auth/signup",Map.of("proof",proof,"nickname","cat","terms",true,"privacy",true,"password","Test12!"),400);
        assertTrue(user.post("auth/signup",registration,200).contains("MEMBER"));
        user.post("auth/signup",registration,400);
        assertNotEquals(password,db.byEmail("guest@example.org").hash());
        user.get("admin/dashboard",403);
        user.get("admin/audit",403);
        user.request("PATCH","me",Map.of("nickname","별이"),200,true);
        other.post("auth/login",login,200);
        user.post("auth/reset/code",address,200);
        user.post("auth/reset",Map.of("proof",Map.of("account",address,"code",code),"password","Next12!"),400);
        user.post("auth/reset",Map.of("proof",Map.of("account",address,"code",code),"password","Next123!"),200);
        assertTrue(other.get("auth/session",200).contains("\"user\":null"));
        user.post("auth/login",login,401);
        user.post("auth/login",Map.of("account",address,"password","Next123!"),200);
        user.post("me/password",Map.of("current","Next123!","password","Test12!"),400);
        user.post("me/password",Map.of("current","Next123!","password",password),200);
        user.post("auth/login",login,200);
        user.request("DELETE","me",Map.of("password",password),200,true);
        assertNull(db.byEmail("guest@example.org"));

        var admin = new Browser();
        var owner = Map.of("email","operator@example.org");
        var credentials = Map.of("account",owner,"password","only-for-isolated-account-tests");
        admin.post("auth/login",credentials,401);
        admin.post("auth/admin/code",credentials,200);
        admin.get("admin/dashboard",401);
        admin.post("auth/admin/verify",Map.of("account",owner,"code","00000000"),400);
        admin.post("auth/admin/verify",Map.of("account",owner,"code",code),200);
        admin.get("admin/dashboard",200);
        assertTrue(admin.get("admin/audit",200).contains("ADMIN_LOGIN"));
        admin.post("auth/logout",Map.of(),200);
        admin.get("admin/dashboard",401);
    }
}
