package com.makerju.makershop;

import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;
import static com.makerju.makershop.PaymentMapper.Payment;

@Component
class TestGateway {
    record Result(String state,String method,String reason) {}
    static final Result UNKNOWN=new Result("UNKNOWN",null,"결제사 응답 확인 중");
    final String mode;
    final String clientKey;
    private final String authorization;
    private final HttpClient http;
    private final JsonMapper json=new JsonMapper();

    @org.springframework.beans.factory.annotation.Autowired
    TestGateway(@Value("${TOSS_CLIENT_KEY:}") String client,@Value("${TOSS_SECRET_KEY:}") String secret,
                @Value("${LOCAL_PAYMENT:false}") boolean local) {
        this(client,secret,local,HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build());
    }

    TestGateway(String client,String secret,boolean local,HttpClient http) {
        this.http=http;
        if (client.isBlank() && secret.isBlank()) mode=local?"LOCAL":"DISABLED";
        else if (client.startsWith("test_ck_") && secret.startsWith("test_sk_")) mode="TOSS";
        else throw new IllegalArgumentException("결제창 테스트 키 쌍만 사용할 수 있습니다.");
        clientKey=client;
        authorization="Basic "+Base64.getEncoder().encodeToString((secret+":").getBytes(StandardCharsets.UTF_8));
    }

    Result confirm(Payment p) {
        if ("LOCAL".equals(p.provider())) {
            if (!mode.equals("LOCAL")) return UNKNOWN;
            return p.pgKey().equals("lost-"+p.attempt()) ? UNKNOWN : lookup(p);
        }
        return call(p,"confirm",Map.of("paymentKey",p.pgKey(),"orderId",p.attempt(),"amount",p.amount()),"approve-");
    }

    Result lookup(Payment p) {
        if ("LOCAL".equals(p.provider())) {
            if (!mode.equals("LOCAL")) return UNKNOWN;
            if (p.pgKey().equals("decline-"+p.attempt())) return new Result("FAILED",null,"테스트 카드 승인 거절");
            return new Result("DONE","모의 카드",null);
        }
        return call(p,"orders/"+p.attempt(),null,"");
    }

    Result cancel(Payment p,String reason) {
        if ("LOCAL".equals(p.provider())) return mode.equals("LOCAL")?new Result("CANCELED",p.method(),null):UNKNOWN;
        return call(p,p.pgKey()+"/cancel",Map.of("cancelReason",reason),"cancel-");
    }

    // A redirect or webhook is not proof of payment. Trust only the authenticated PG response.
    private Result call(Payment p,String path,Object body,String operation) {
        return call(p,path,body,operation,null);
    }

    Result refund(Payment p,FulfillmentMapper.Claim claim,boolean submit) {
        if (!mode.equals(p.provider())) return UNKNOWN;
        if (mode.equals("LOCAL")) return new Result("REFUNDED",p.method(),null);
        return submit ? call(p,p.pgKey()+"/cancel",
            Map.of("cancelReason","return-"+claim.id(),"cancelAmount",claim.amount()),"return-"+claim.id(),claim)
            : call(p,"orders/"+p.attempt(),null,"",claim);
    }

    private Result call(Payment p,String path,Object body,String operation,FulfillmentMapper.Claim claim) {
        if (!mode.equals("TOSS")) return UNKNOWN;
        try {
            var req=HttpRequest.newBuilder(URI.create("https://api.tosspayments.com/v1/payments/"+path))
                .timeout(Duration.ofSeconds(12)).header("Authorization",authorization);
            if (body!=null) req.header("Content-Type","application/json")
                .header("Idempotency-Key",operation+p.attempt())
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)));
            var res=http.send(req.build(),HttpResponse.BodyHandlers.ofString());
            var data=json.readTree(res.body());
            if (res.statusCode()!=200) {
                if (operation.equals("approve-") && Set.of("REJECT_CARD_COMPANY","REJECT_CARD_PAYMENT",
                        "INVALID_REJECT_CARD","EXCEED_MAX_CARD_INSTALLMENT_PLAN","EXPIRED_SESSION")
                        .contains(data.path("code").asString("")))
                    return new Result("FAILED",null,"카드 승인 거절 또는 인증 만료");
                return UNKNOWN;
            }
            if (!p.attempt().equals(data.path("orderId").asString("")) ||
                !p.pgKey().equals(data.path("paymentKey").asString("")) ||
                !"KRW".equals(data.path("currency").asString("")) ||
                p.amount()!=data.path("totalAmount").asLong(-1)) return UNKNOWN;
            String method=data.path("method").asString("");
            long balance=data.path("balanceAmount").asLong(-1);
            if (claim!=null) {
                String state=data.path("status").asString("");
                if (balance==claim.balance() && Set.of("DONE","PARTIAL_CANCELED").contains(state))
                    return new Result("UNCHANGED",method,null);
                if (balance!=claim.balance()-claim.amount() ||
                    !(balance==0?"CANCELED":"PARTIAL_CANCELED").equals(state)) return UNKNOWN;
                for (var row:data.path("cancels"))
                    if (("return-"+claim.id()).equals(row.path("cancelReason").asString("")) &&
                        row.path("cancelAmount").asLong(-1)==claim.amount() &&
                        "DONE".equals(row.path("cancelStatus").asString("")))
                        return new Result("REFUNDED",method,null);
                return UNKNOWN;
            }
            return switch(data.path("status").asString("")) {
                case "DONE" -> balance==p.amount()?new Result("DONE",method,null):UNKNOWN;
                case "CANCELED" -> balance==0?new Result("CANCELED",method,null):UNKNOWN;
                case "ABORTED","EXPIRED" -> new Result("FAILED",null,"승인 실패 또는 인증 만료");
                default -> UNKNOWN;
            };
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return UNKNOWN;
        } catch (java.io.IOException | RuntimeException ex) { return UNKNOWN; }
    }
}
