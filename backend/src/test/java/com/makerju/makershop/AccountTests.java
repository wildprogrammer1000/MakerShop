package com.makerju.makershop;

import java.net.*;
import java.net.http.*;
import java.util.*;
import java.util.concurrent.*;
import static com.makerju.makershop.OrderController.*;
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
            if (path.equals("shop/orders")) req.header("Idempotency-Key","110e8400-e29b-41d4-a716-446655440000");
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
        var retry=json.readTree(user.post("auth/signup/code",address,429)).get("retryAfter").asInt();
        assertTrue(retry>0 && retry<=60);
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
        user.get("admin/catalog",403);
        user.get("admin/products/1/image",403);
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
        assertTrue(admin.get("admin/audit",200).contains("ADMIN_CODE_FAILED"));
        catalog(admin);
        orders(admin);
        admin.post("auth/logout",Map.of(),200);
        admin.get("admin/dashboard",401);
    }

    private void catalog(Browser admin) throws Exception {
        admin.post("admin/categories",Map.of("name","동물"),200);
        var image=new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(8,8,1),"jpeg",image);
        var edit=new java.util.HashMap<String,Object>();
        edit.put("categoryId",1);
        edit.put("version",0);
        edit.put("name","고양이");
        edit.put("series","산책");
        edit.put("description","미니");
        edit.put("status","DRAFT");
        var a=Map.of("code","CAT-A","label","회색","price",10000,"initialStock",2);
        var b=Map.of("code","CAT-B","label","치즈","price",12000,"initialStock",3);
        edit.put("variants",java.util.List.of(a,b));
        edit.put("image","bad");
        admin.post("admin/products",edit,400);
        edit.put("image",java.util.Base64.getEncoder().encodeToString(image.toByteArray()));
        long id=Long.parseLong(admin.post("admin/products",edit,200));
        var photo=admin.client.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+
            "/api/admin/products/"+id+"/image")).build(),HttpResponse.BodyHandlers.ofByteArray());
        assertEquals(200,photo.statusCode());
        assertEquals(8,javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(photo.body())).getWidth());
        admin.post("admin/products",edit,409);
        admin.request("DELETE","admin/categories/1",Map.of(),409,true);
        var catalog=json.readTree(admin.get("admin/catalog",200));
        assertEquals(1,catalog.get("products").size());
        var options=catalog.get("skus");
        edit.remove("image");
        edit.put("variants",options);
        edit.put("version",1);
        var guest=new Browser();
        guest.get("shop/products/"+id,404);
        guest.get("shop/products/"+id+"/image",404);
        for (var state:java.util.List.of("ACTIVE","STOPPED")) {
            edit.put("status",state);
            admin.request("PUT","admin/products/"+id,edit,200,true);
            admin.request("PUT","admin/products/"+id,edit,409,true);
            if (state.equals("ACTIVE")) shopping(admin,guest,id,options.get(0).get("id").asLong());
            edit.put("version",2);
        }
        guest.get("shop/products/"+id,404);
        assertFalse(guest.get("shop/home",200).contains("고양이"));
        assertFalse(guest.get("cart",200).contains("고양이"));
        var path="admin/inventory/"+options.get(0).get("id").asLong();
        admin.post(path,Map.of("revision",1,"stock",0,"reason"," "),400);
        admin.post(path,Map.of("revision",1,"stock",0,"reason","파손"),200);
        admin.post(path,Map.of("revision",1,"stock",8,"reason","중복"),409);
        var history=json.readTree(admin.get(path,200));
        assertEquals(2,history.size());
        assertEquals(2,history.get(0).get("previous").asInt());
        assertEquals("파손",history.get(0).get("reason").asString());
        var after=json.readTree(admin.get("admin/catalog",200)).get("skus");
        assertEquals(0,after.get(0).get("stock").asInt());
        assertEquals(3,after.get(1).get("stock").asInt());
    }

    private void shopping(Browser admin,Browser guest,long id,long sku) throws Exception {
        guest.get("admin/display",401);
        admin.request("PUT","admin/display",Map.of("banner",Map.of("title","고양이","subtitle","신상","productId",id),
            "featured",java.util.List.of(id)),200,true);
        admin.request("PUT","admin/settings",Map.of("fee",2500,"freeFrom",20000),200,true);
        assertTrue(guest.get("shop/home",200).contains("고양이"));
        assertTrue(guest.get("shop/products?q=고양&category=동물&series=산책&sort=cheap&available=true",200).contains("고양이"));
        assertFalse(guest.get("shop/products?q=abc",200).contains("고양이"));
        guest.get("shop/products/"+id,200);
        var item=Map.of("sku",sku,"quantity",1,"price",10000);
        var two=Map.of("sku",sku,"quantity",2,"price",10000);
        guest.request("POST","cart/items",item,403,false);
        guest.post("cart/items",item,200);
        guest.post("cart/items",two,409);
        guest.post("shop/quote",Map.of("items",java.util.List.of(Map.of("sku",sku,"quantity",1,"price",1))),409);
        assertEquals(12500,json.readTree(guest.post("shop/quote",Map.of("items",java.util.List.of(item)),200)).get("total").asInt());
        assertEquals(20000,json.readTree(guest.post("shop/quote",Map.of("items",java.util.List.of(two)),200)).get("total").asInt());
        var email=Map.of("email","cart@example.org");
        guest.post("auth/signup/code",email,200);
        guest.post("auth/signup",Map.of("proof",Map.of("account",email,"code",code),"nickname","회원","terms",true,"privacy",true,"password",password),200);
        guest.post("auth/logout",Map.of(),200);
        assertTrue(json.readTree(guest.get("cart",200)).get("items").isEmpty());
        guest.post("cart/items",item,200);
        guest.post("auth/login",Map.of("account",email,"password",password),200);
        assertEquals(2,json.readTree(guest.get("cart",200)).get("items").get(0).get("quantity").asInt());
        guest.request("PUT","cart/items",item,200,true);
        assertTrue(json.readTree(guest.request("DELETE","cart/items/"+sku,Map.of(),200,true)).get("items").isEmpty());
        guest.post("cart/items",item,200);
        var outsider=new Browser();
        assertTrue(json.readTree(outsider.get("cart",200)).get("items").isEmpty());
        outsider.post("cart/items",item,200);
        outsider.post("cart/items",item,200);
        assertEquals(2,json.readTree(outsider.get("cart",200)).get("items").get(0).get("quantity").asInt());
        assertEquals(1,json.readTree(guest.get("cart",200)).get("items").get(0).get("quantity").asInt());
    }

    @Autowired OrderService orders;
    @Autowired org.springframework.jdbc.core.JdbcTemplate sql;
    private int reserved() {
        return sql.queryForObject("SELECT reserved FROM sku WHERE id=1",Integer.class);
    }
    private void orders(Browser admin) throws Exception {
        sql.update("UPDATE product SET status='ACTIVE'");
        sql.update("UPDATE sku SET stock=10 WHERE id=1");
        var address=new Destination("수령인","01012345678","12345","서울시 테스트로","101호");
        var contact=new AccountController.Address("cart@example.org");
        var pick=new ShopController.Pick(1,1,10000);
        var body=new Checkout(List.of(pick),2500,"주문자",contact,address,"문 앞");
        var member=new Browser();
        member.post("auth/login",Map.of("account",contact,"password",password),200);
        var edit=new AddressEdit(address,true);
        member.post("me/addresses",edit,200);
        member.post("me/addresses",edit,200);
        admin.request("DELETE","me/addresses/1",Map.of(),404,true);
        member.request("PUT","me/addresses/1",edit,200,true);
        assertTrue(json.readTree(member.request("DELETE","me/addresses/1",Map.of(),200,true)).get(0).get("primary").asBoolean());
        var guest=new Browser();
        guest.get("me/orders",401);
        guest.get("admin/orders",401);
        member.get("admin/orders",403);
        guest.post("shop/orders",new Checkout(List.of(pick,new ShopController.Pick(2,1,1)),2500,"주문자",contact,address,""),409);
        guest.post("shop/orders",new Checkout(List.of(pick),0,"주문자",contact,address,""),409);
        assertEquals(0,reserved());
        assertEquals(0,sql.queryForObject("SELECT COUNT(*) FROM orders",Integer.class));
        String result=guest.post("shop/orders",body,200);
        assertEquals(result,guest.post("shop/orders",body,200));
        guest.post("shop/orders",new Checkout(List.of(pick),2500,"변경",contact,address,""),409);
        String number=json.readTree(result).get("number").asString();
        String path="shop/orders/"+number;
        guest.get(path,200);
        member.get(path,404);
        var other=new Browser();
        other.get(path,404);
        var lookup=new Lookup(number,contact);
        other.post("shop/guest/code",lookup,200);
        other.post("shop/guest/verify",new Verification(lookup,code),200);
        other.get(path,200);
        String own=json.readTree(member.post("shop/orders",body,200)).get("number").asString();
        guest.get("shop/orders/"+own,404);
        assertTrue(member.get("me/orders",200).contains(own));
        member.get("shop/orders/"+own,200);
        assertTrue(admin.get("admin/orders?q="+own+"&status=PENDING",200).contains(own));
        sql.update("UPDATE sku SET price=999 WHERE id=1");
        assertTrue(admin.get("admin/orders/"+number,200).contains("\"price\":10000"));
        sql.update("UPDATE sku SET price=10000 WHERE id=1");
        assertEquals(2,reserved());
        expireAll();
        try (var pool=Executors.newVirtualThreadPerTaskExecutor()) {
            var key=UUID.randomUUID();
            var start=new CountDownLatch(1);
            List<Future<String>> attempts=new ArrayList<>();
            for(int i=0;i<100;i++) attempts.add(pool.submit(()->{
                start.await();
                return orders.create(null,"g:test",key,body,contact.email());
            }));
            start.countDown();
            var results=new HashSet<String>();
            for(var attempt:attempts) results.add(attempt.get());
            assertEquals(1,results.size());
            assertEquals(1,reserved());
            expireAll();
            attempts.clear();
            var gate=new CountDownLatch(1);
            for(int i=0;i<100;i++) attempts.add(pool.submit(()->{
                gate.await();
                try { return orders.create(null,"g:test",UUID.randomUUID(),body,contact.email()); }
                catch(org.springframework.web.server.ResponseStatusException e) {
                    assertEquals(409,e.getStatusCode().value());
                    return null;
                }
            }));
            gate.countDown();
            int success=0;
            for(var attempt:attempts) if(attempt.get()!=null) success++;
            assertEquals(10,success);
            assertEquals(10,reserved());
            assertEquals(0,json.readTree(guest.get("shop/products/1",200)).get("options").get(0).get("stock").asInt());
            expireAll();
        }
    }
    private void expireAll() {
        sql.update("UPDATE orders SET expires_at=UTC_TIMESTAMP()-INTERVAL 1 MINUTE");
        orders.releaseExpired();
        orders.releaseExpired();
        assertEquals(0,reserved());
        assertEquals(0,sql.queryForObject("SELECT COUNT(*) FROM stock_reservation WHERE released_at IS NULL",Integer.class));
    }
}
