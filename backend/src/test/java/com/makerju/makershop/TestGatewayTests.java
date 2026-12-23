package com.makerju.makershop;

import java.net.http.*;
import java.util.ArrayList;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class TestGatewayTests {
    @Test void onlyTestKeys() {
        assertEquals("DISABLED",new TestGateway("","",false).mode);
        assertThrows(IllegalArgumentException.class,()->new TestGateway("live_ck_invalid","live_sk_invalid",true));
        assertThrows(IllegalArgumentException.class,()->new TestGateway("test_ck_example","",true));
    }

    @Test @SuppressWarnings("unchecked")
    void verifyTossResponsesAndIdempotency() throws Exception {
        var client=mock(HttpClient.class);
        var requests=new ArrayList<HttpRequest>();
        HttpResponse<String> response=mock(HttpResponse.class);
        when(client.send(any(),org.mockito.ArgumentMatchers.<HttpResponse.BodyHandler<String>>any()))
            .thenAnswer(call->{ requests.add(call.getArgument(0)); return response; });
        var gateway=new TestGateway("test_ck_example","test_sk_example",false,client);
        var payment=new PaymentMapper.Payment("order1","number","TOSS",6000,"pg1","IN_PROGRESS",null,null,null,null);
        String done="""
            {"orderId":"order1","paymentKey":"pg1","currency":"KRW","totalAmount":6000,
             "balanceAmount":6000,"status":"DONE","method":"카드"}
            """;
        when(response.statusCode()).thenReturn(200);
        when(response.body()).thenReturn(done);
        assertEquals("DONE",gateway.confirm(payment).state());
        assertEquals("/v1/payments/confirm",requests.getFirst().uri().getPath());
        assertEquals("approve-order1",requests.getFirst().headers().firstValue("Idempotency-Key").orElseThrow());
        for (String mismatch:new String[]{"order1","pg1","KRW","6000","DONE"}) {
            when(response.body()).thenReturn(done.replace(mismatch,"0"));
            assertEquals("UNKNOWN",gateway.lookup(payment).state());
        }
        assertEquals("/v1/payments/orders/order1",requests.getLast().uri().getPath());
        when(response.body()).thenReturn(done.replace("DONE","CANCELED").replace("balanceAmount\":6000","balanceAmount\":0"));
        assertEquals("CANCELED",gateway.cancel(payment,"테스트").state());
        assertEquals("/v1/payments/pg1/cancel",requests.getLast().uri().getPath());
        assertEquals("cancel-order1",requests.getLast().headers().firstValue("Idempotency-Key").orElseThrow());
        var claim=new FulfillmentMapper.Claim("abc","number","RETURN","REFUNDING","반품",null,null,null,
                null,null,3000,6000L,1,1,null,null,1,"");
        String partial="""
            {"orderId":"order1","paymentKey":"pg1","currency":"KRW","totalAmount":6000,
             "balanceAmount":3000,"status":"PARTIAL_CANCELED","method":"카드",
             "cancels":[{"cancelReason":"return-abc","cancelAmount":3000,"cancelStatus":"DONE"}]}
            """;
        when(response.body()).thenReturn(partial);
        assertEquals("REFUNDED",gateway.refund(payment,claim,true).state());
        assertEquals("return-abcorder1",requests.getLast().headers().firstValue("Idempotency-Key").orElseThrow());
        when(response.body()).thenReturn(partial.replace("return-abc","return-other"));
        assertEquals("UNKNOWN",gateway.refund(payment,claim,false).state());
        when(response.body()).thenReturn(done);
        assertEquals("UNCHANGED",gateway.refund(payment,claim,false).state());
        when(response.statusCode()).thenReturn(500);
        assertEquals("UNKNOWN",gateway.confirm(payment).state());
        when(response.statusCode()).thenReturn(400);
        when(response.body()).thenReturn("{\"code\":\"REJECT_CARD_COMPANY\"}");
        assertEquals("FAILED",gateway.confirm(payment).state());
    }
}
