package com.makerju.makershop;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;
import static com.makerju.makershop.AccountController.error;
import static com.makerju.makershop.OrderController.*;
import static com.makerju.makershop.ShopController.Pick;

@Service
class OrderService {
    private final FulfillmentMapper fulfillment;
    private final OrderMapper db;
    private final TransactionTemplate transactions;
    private final JsonMapper json = new JsonMapper();

    private final PaymentMapper payments;
    private final BenefitService benefits;
    OrderService(BenefitService benefits,FulfillmentMapper fulfillment,OrderMapper db,TransactionTemplate transactions,PaymentMapper payments) {
        this.benefits=benefits;
        this.payments=payments;
        this.fulfillment=fulfillment;
        this.db=db;
        this.transactions=transactions;
    }

    private String digest(Checkout body) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(json.writeValueAsBytes(body)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    @Transactional
    public String create(Long member,String scope,UUID key,Checkout body,String email) {
        var picks=new TreeMap<Long,Pick>();
        long subtotal=0;
        for (Pick p:body.items()) {
            if (picks.put(p.sku(),p)!=null) throw error(400,"중복된 옵션이에요.");
            subtotal+=(long)p.price()*p.quantity();
        }
        String number=UUID.randomUUID().toString().replace("-","");
        String hash=digest(body);
        if(member!=null) db.lockOwner(member);
        // Claim before stock checks: a retry must succeed even after the last unit was reserved.
        db.claim(number,member,scope,key.toString(),hash,body,email,subtotal);
        var claim=db.claimed(scope,key.toString());
        if (!claim.fingerprint().equals(hash)) throw error(409,"이미 제출한 주문서예요. 주문 내역을 확인해 주세요.");
        if (!number.equals(claim.number())) return claim.number();

        benefits.reserve(member,number,subtotal,body.benefits());
        var policy=db.policy();
        int fee=policy.freeFrom()>0 && subtotal>=policy.freeFrom()?0:policy.fee();
        if (fee!=body.shipping()) throw error(409,"배송비가 변경됐어요. 주문서를 다시 확인해 주세요.");
        for (Pick p:picks.values()) {
            var item=db.snapshot(p.sku(),p.quantity());
            if (item==null || item.price()!=p.price()) throw error(409,"판매 상태나 가격이 변경됐어요. 상품을 다시 확인해 주세요.");
            if (db.reserve(item)!=1) throw error(409,"재고가 부족해요. 수량을 다시 확인해 주세요.");
            db.item(number,item);
            db.hold(number,item.sku());
        }
        fulfillment.notifyOrder(number,"주문이 접수되었습니다.");
        return number;
    }

    @Scheduled(fixedDelay=15000)
    public void releaseExpired() {
        for (String number:db.overdue()) {
            transactions.executeWithoutResult(tx -> {
                if (db.expire(number)==0) return;
                benefits.release(number);
                var attempt=payments.latest(number);
                if (attempt!=null && attempt.status().equals("READY")) {
                    payments.change(attempt.attempt(),"EXPIRED",null,null,"예약 기한 만료");
                    payments.event(attempt.attempt(),"EXPIRED");
                }
                for (var item:db.items(number)) {
                    if (db.release(number,item.sku())!=1 || db.restore(item)!=1)
                        throw new IllegalStateException("예약 수량 불일치: "+number);
                }
            });
        }
    }
}
