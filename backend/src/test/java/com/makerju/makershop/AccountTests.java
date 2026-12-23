package com.makerju.makershop;

import java.net.*;
import java.util.function.Consumer;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.core.sync.RequestBody;
import org.mockito.ArgumentCaptor;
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
    properties={"LOCAL_PAYMENT=true","TOSS_CLIENT_KEY=","TOSS_SECRET_KEY=","server.servlet.session.cookie.secure=false", "makershop.admin-email=operator@example.org",
                "ADMIN_BOOTSTRAP_PASSWORD=only-for-isolated-account-tests"})
@EnabledIfEnvironmentVariable(named="EXPORT_DOCS", matches="true")
class AccountTests {
    @LocalServerPort int port;
    @MockitoBean JavaMailSender mail;
    @MockitoBean S3Client s3;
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
            if (message.getSubject().contains("주문 안내")) return null;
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
        var upload=ArgumentCaptor.forClass(RequestBody.class);
        verify(s3).putObject(org.mockito.ArgumentMatchers.<Consumer<PutObjectRequest.Builder>>any(),upload.capture());
        try (var stream=upload.getValue().contentStreamProvider().newStream()) {
            assertEquals(8,javax.imageio.ImageIO.read(stream).getWidth());
        }
        admin.post("admin/products",edit,409);
        admin.request("DELETE","admin/categories/1",Map.of(),409,true);
        var catalog=json.readTree(admin.get("admin/catalog",200));
        assertEquals(1,catalog.get("products").size());
        String imageKey=catalog.get("products").get(0).get("imageKey").asString();
        assertTrue(imageKey.matches("makershop-local/products/[a-f0-9]{64}[.]jpg"));
        var options=catalog.get("skus");
        edit.remove("image");
        edit.put("variants",options);
        edit.put("version",1);
        var guest=new Browser();
        guest.get("shop/products/"+id,404);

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
        assertFalse(guest.get("cart",200).contains(imageKey));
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
        assertTrue(guest.get("shop/products/"+id,200).contains("makershop-local/products/"));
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
        payments(admin,body);
        fulfillment(admin,body);
        membership(admin,member,body);
    }
    private void expireAll() {
        sql.update("UPDATE orders SET expires_at=UTC_TIMESTAMP()-INTERVAL 1 MINUTE");
        orders.releaseExpired();
        orders.releaseExpired();
        assertEquals(0,reserved());
        assertEquals(0,sql.queryForObject("SELECT COUNT(*) FROM stock_reservation WHERE released_at IS NULL",Integer.class));
    }
    @Autowired PaymentService paymentService;
    @Autowired PaymentMapper paymentMapper;
    private int stock() { return sql.queryForObject("SELECT stock FROM sku WHERE id=1",Integer.class); }
    private void payments(Browser admin,Checkout body) throws Exception {
        var guest=new Browser();
        var stranger=new Browser();
        var empty=Map.of();
        String number=json.readTree(guest.post("shop/orders",body,200)).get("number").asString();
        String prepare="shop/orders/"+number+"/payment";
        stranger.post(prepare,empty,404);
        String id=json.readTree(guest.post(prepare,empty,200)).get("payment").get("attempt").asString();
        String key="lost-"+id;
        String confirm="shop/payments/confirm";
        var approval=Map.of("orderId",id,"paymentKey",key,"amount",12500);
        guest.post(confirm,Map.of("orderId",id,"paymentKey",key,"amount",1),409);
        stranger.post(confirm,approval,404);
        guest.request("POST",confirm,approval,403,false);
        String pending=guest.post(confirm,approval,200);
        assertTrue(pending.contains("UNKNOWN"));
        assertFalse(pending.contains(key));
        guest.post(prepare,empty,409);
        sql.update("UPDATE orders SET expires_at=UTC_TIMESTAMP()-INTERVAL 1 MINUTE WHERE number=?",number);
        orders.releaseExpired();
        assertEquals(1,reserved());
        assertEquals(10,stock());
        assertTrue(admin.get("admin/payments?review=true",200).contains(id));
        String webhook="shop/payments/webhook";
        var hook=Map.of("eventType","PAYMENT_STATUS_CHANGED","data",Map.of("orderId",id,"paymentKey",key,"status","CANCELED"));
        stranger.request("POST",webhook,hook,503,false);
        assertEquals("DONE",paymentMapper.get(id).status()); // forged cancellation ignored
        var real=Map.of("eventType","PAYMENT_STATUS_CHANGED","data",Map.of("orderId",id,"paymentKey",key,"status","DONE"));
        for(int i=0;i<100;i++) stranger.request("POST",webhook,real,200,false);
        assertTrue(guest.post(confirm,approval,200).contains("DONE"));
        assertEquals(0,reserved());
        assertEquals(9,stock());
        assertTrue(admin.get("admin/payments?q="+id+"&status=DONE",200).contains(id));
        String cancel="shop/payments/"+id+"/cancel";
        var reason=Map.of("reason","테스트 취소");
        stranger.post(cancel,reason,404);
        guest.get("admin/payments",401);
        admin.post("admin/payments/"+id+"/cancel",reason,200);
        guest.post(cancel,reason,200);
        assertTrue(admin.get("admin/payments/"+id,200).contains("테스트 취소"));
        assertEquals(10,stock());
        assertEquals(1,sql.queryForObject("SELECT COUNT(*) FROM refund WHERE completed_at IS NOT NULL",Integer.class));
        for (String scenario:List.of("decline","ok","expired","crash")) {
            var order=orders.create(null,"g:pay",UUID.randomUUID(),body,body.contact().email());
            var payment=paymentService.prepare(order);
            if (scenario.equals("expired")) {
                expireAll();
                assertThrows(org.springframework.web.server.ResponseStatusException.class,
                    ()->paymentService.approve(payment,"ok-"+payment.attempt(),12500));
            } else if (scenario.equals("crash")) {
                // Durable state after PG success but before local commit.
                paymentMapper.orderStatus(order,"VERIFYING");
                paymentMapper.change(payment.attempt(),"IN_PROGRESS","ok-"+payment.attempt(),null,null);
                sql.update("UPDATE payment SET next_check=UTC_TIMESTAMP()-INTERVAL 1 MINUTE WHERE attempt=?",payment.attempt());
                paymentService.checkPending();
                assertEquals(9,stock());
                paymentService.cancel(payment,null,"복구 후 취소",false);
            } else {
                try(var pool=Executors.newVirtualThreadPerTaskExecutor()) {
                    var calls=new ArrayList<Future<?>>();
                    for(int i=0;i<12;i++) calls.add(pool.submit(()->paymentService.approve(payment,scenario+"-"+payment.attempt(),12500)));
                    for(var call:calls) call.get();
                    if (scenario.equals("ok")) {
                        assertEquals(9,stock());
                        calls.clear();
                        for(int i=0;i<12;i++) calls.add(pool.submit(()->paymentService.cancel(payment,null,"테스트",false)));
                        for(var call:calls) call.get();
                    }
                }
            }
            assertEquals(0,reserved());
            assertEquals(10,stock());
        }
    }
    @Autowired FulfillmentService fulfillment;
    @Autowired OrderNotifications notices;
    private void fulfillment(Browser admin,Checkout body) throws Exception {
        var guest=new Browser();
        var two=new Checkout(List.of(new ShopController.Pick(1,2,10000)),0,"구매자",body.contact(),body.address(),"");
        String n=json.readTree(guest.post("shop/orders",two,200)).get("number").asString();
        var p=paymentService.prepare(n);
        paymentService.approve(p,"ok-"+p.attempt(),20000);
        String shop="shop/orders/"+n+"/", staff="admin/orders/"+n+"/";
        var parcel=Map.of("carrier","우체국택배","tracking","1234567890123");
        var empty=Map.of();
        var other=new Browser();
        other.post(shop+"received",empty,404);
        guest.post(staff+"ship",parcel,401);
        assertTrue(admin.get("admin/fulfillment/shipments",200).contains(n));
        admin.post(staff+"ship",parcel,200);
        admin.post(staff+"ship",parcel,409);
        guest.post("shop/payments/"+p.attempt()+"/cancel",Map.of("reason","발송 후"),409);
        var ret=Map.of("kind","RETURN","sku",1,"quantity",1,"reason","반품");
        guest.post(shop+"claims",ret,409);
        guest.post(shop+"received",empty,200);
        other.post(shop+"claims",ret,404);
        var id=json.readTree(guest.post(shop+"claims",ret,200)).get("id").asString();
        assertTrue(admin.get("admin/fulfillment/claims",200).contains(id));
        var path=staff+"claims/"+id;
        guest.post(shop+"claims",ret,409);
        admin.post(path,Map.of("state","COLLECTING","parcel",parcel),200);
        admin.post(path,Map.of("state","INSPECTED","restock",2),409);
        admin.post(path,Map.of("state","INSPECTED","restock",1),200);
        admin.post(path,Map.of("state","REFUNDING","amount",20000),409);
        assertTrue(admin.post(path,Map.of("state","REFUNDING","amount",10000),200).contains("REFUNDED"));
        admin.post(path,Map.of("state","REFUNDING","amount",10000),409);
        assertEquals(9,stock());
        assertTrue(admin.get("admin/payments/"+p.attempt(),200).contains("\"returned\":10000"));
        sql.update("UPDATE sku SET price=10000,stock=0 WHERE id=2");
        var exchange=Map.of("kind","EXCHANGE","sku",1,"quantity",1,"replacement",2,"reason","색상 교환");
        guest.post(shop+"claims",exchange,409);
        sql.update("UPDATE sku SET stock=1 WHERE id=2");
        var x=json.readTree(guest.post(shop+"claims",exchange,200)).get("id").asString();
        guest.post(shop+"claims/"+x+"/withdraw",empty,200);
        x=json.readTree(guest.post(shop+"claims",exchange,200)).get("id").asString();
        path=staff+"claims/"+x;
        admin.post(path,Map.of("state","COLLECTING","parcel",parcel),200);
        admin.post(path,Map.of("state","INSPECTED","restock",0),200);
        admin.post(path,Map.of("state","RESHIPPED","parcel",Map.of("carrier","한진택배","tracking","9876543210")),200);
        admin.post(path,Map.of("state","EXCHANGED"),200);
        assertEquals(0,sql.queryForObject("SELECT stock+reserved FROM sku WHERE id=2",Integer.class));
        assertEquals(9,stock());
        guest.post(shop+"claims",ret,409);
        guest.post(shop+"inquiries",Map.of("text","교환 확인"),200);
        var question=json.readTree(admin.get("admin/fulfillment/inquiries",200)).get(0).get("id").asString();
        admin.post(staff+"inquiries/"+question,Map.of("text","처리 완료"),200);
        assertTrue(guest.get("shop/orders/"+n,200).contains("처리 완료"));
        notices.deliver();
        assertTrue(sql.queryForObject("SELECT COUNT(*) FROM order_notice WHERE sent_at IS NOT NULL",Integer.class)>0);
        var race=orders.create(null,"g:race",UUID.randomUUID(),body,body.contact().email());
        var pay=paymentService.prepare(race);
        paymentService.approve(pay,"ok-"+pay.attempt(),12500);
        try(var pool=Executors.newVirtualThreadPerTaskExecutor()) {
            var gate=new CountDownLatch(1);
            var actions=List.<Runnable>of(()->fulfillment.ship(race,new FulfillmentController.Parcel("한진택배","87654321"),adminId()),
                    ()->paymentService.cancel(pay,null,"경합",false));
            var futures=actions.stream().map(action->pool.submit(()->{
                gate.await();
                try { action.run(); return 1; }
                catch(org.springframework.web.server.ResponseStatusException e) { assertEquals(409,e.getStatusCode().value()); return 0; }
            })).toList();
            gate.countDown();
            assertEquals(1,futures.get(0).get()+futures.get(1).get());
            assertEquals(paymentMapper.get(pay.attempt()).status().equals("DONE")?8:9,stock());
        }
    }
    private long adminId() { return sql.queryForObject("SELECT id FROM member WHERE role='ADMIN'",Long.class); }
    @Autowired BenefitService benefits;
    private void membership(Browser admin,Browser member,Checkout body) throws Exception {
        var empty=Map.of();
        long owner=db.byEmail(body.contact().email()).id();
        String user="admin/members/"+owner;
        assertTrue(admin.get("admin/members?q=cart",200).contains(body.contact().email()));
        member.request("PUT","me/wishlist/1",empty,200,true);
        assertTrue(member.get("me/wishlist",200).contains("고양이"));
        member.request("DELETE","me/wishlist/1",empty,200,true);
        var article=Map.of("kind","FAQ","title","배송","body","안내","published",true);
        admin.post("admin/content",article,200);
        assertTrue(member.get("shop/content",200).contains("배송"));
        admin.request("DELETE","admin/content/1",empty,200,true);
        var points=Map.of("key",UUID.randomUUID(),"delta",3000,"reason","가입 축하");
        admin.post(user+"/points",points,200);
        admin.post(user+"/points",points,409);
        admin.post("admin/promotions",Map.of("title","겨울","amount",2000,"minimum",10000,"expires","2099-01-01"),200);
        var issue="admin/promotions/1/issue/"+owner;
        admin.post(issue,empty,200);admin.post(issue,empty,409);
        assertTrue(admin.get("admin/promotions",200).contains("겨울"));
        assertTrue(member.get("me/benefits",200).contains("AVAILABLE"));
        var two=new Checkout(List.of(new ShopController.Pick(1,2,10000)),0,"구매자",body.contact(),body.address(),"",new BenefitService.Use(1L,2000,1000));
        var winners=new ArrayList<String>();
        try(var pool=Executors.newVirtualThreadPerTaskExecutor()) {
            var gate=new CountDownLatch(1);
            var calls=new ArrayList<Future<String>>();
            for(int i=0;i<12;i++) calls.add(pool.submit(()->{
                gate.await();
                try{return orders.create(owner,"m:"+owner,UUID.randomUUID(),two,body.contact().email());}
                catch(org.springframework.web.server.ResponseStatusException e){assertEquals(409,e.getStatusCode().value());return null;}
            }));
            gate.countDown();
            for(var call:calls){var n=call.get();if(n!=null)winners.add(n);}
        }
        assertEquals(1,winners.size());
        assertEquals(2000,benefits.wallet(owner).balance());
        expireAll();
        assertEquals(3000,benefits.wallet(owner).balance());
        String n=orders.create(owner,"m:"+owner,UUID.randomUUID(),two,body.contact().email());
        var p=paymentService.prepare(n);
        assertEquals(17000,p.amount());
        paymentService.approve(p,"ok-"+p.attempt(),17000);
        String staff="admin/orders/"+n+"/",shop="shop/orders/"+n+"/";
        var parcel=Map.of("carrier","한진택배","tracking","12343212345");
        var review=new HashMap<String,Object>(Map.of("number",n,"sku",1,"stars",5,"body","좋아요"));
        member.post("me/reviews",review,409);
        admin.post(staff+"ship",parcel,200);
        member.post(shop+"received",empty,200);
        assertEquals(2170,benefits.wallet(owner).balance());
        var image=new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(8,8,1),"jpeg",image);
        review.put("photo",Base64.getEncoder().encodeToString(image.toByteArray()));
        member.post("me/reviews",review,200);
        member.post("me/reviews",review,409);
        assertTrue(member.get("shop/products/1/reviews",200).contains("makershop-local/reviews/"));
        admin.request("PUT","admin/reviews/1",Map.of("value",true),200,true);
        assertEquals("[]",member.get("shop/products/1/reviews",200));
        assertTrue(member.get("me/reviews",200).contains("좋아요"));
        for(int i=1;i<=2;i++) {
            var ret=Map.of("kind","RETURN","sku",1,"quantity",1,"reason","반품");
            var id=json.readTree(member.post(shop+"claims",ret,200)).get("id").asString();
            var path=staff+"claims/"+id;
            admin.post(path,Map.of("state","COLLECTING","parcel",parcel),200);
            admin.post(path,Map.of("state","INSPECTED","restock",1),200);
            assertTrue(admin.get("admin/orders/"+n,200).contains("\"cash\":8500"));
            admin.post(path,Map.of("state","REFUNDING","amount",8500),200);
            assertEquals(2170+415*i,benefits.wallet(owner).balance());
            assertEquals(i==1?"USED":"AVAILABLE",benefits.wallet(owner).coupons().getFirst().state());
        }
        sql.update("UPDATE point_ledger SET expires_at=UTC_TIMESTAMP()-INTERVAL 1 DAY WHERE member_id=? AND delta>0",owner);
        assertEquals(0,benefits.wallet(owner).balance());
        assertEquals(0,benefits.wallet(owner).balance());
        admin.request("PUT",user,Map.of("value",true),200,true);
        member.get("me/benefits",401);
        admin.request("PUT",user,Map.of("value",false),200,true);
    }
}
