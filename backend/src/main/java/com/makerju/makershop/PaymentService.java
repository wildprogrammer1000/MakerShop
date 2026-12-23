package com.makerju.makershop;

import java.util.*;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import static com.makerju.makershop.AccountController.error;
import static com.makerju.makershop.PaymentMapper.Payment;

@Service
class PaymentService {
    private final FulfillmentMapper fulfillment;
    private final PaymentMapper db;
    private final OrderMapper orders;
    private final TestGateway pg;
    private final TransactionTemplate tx;
    private final MemberMapper members;

    private final BenefitService benefits;
    PaymentService(BenefitService benefits,FulfillmentMapper fulfillment,PaymentMapper db,OrderMapper orders,TestGateway pg,TransactionTemplate tx,MemberMapper members) {
        this.benefits=benefits;
        this.fulfillment=fulfillment;
        this.db=db; this.orders=orders; this.pg=pg; this.tx=tx; this.members=members;
    }

    private void change(Payment p,String state,String key,String method,String reason) {
        db.change(p.attempt(),state,key,method,reason);
        db.event(p.attempt(),state);
    }

    Payment prepare(String number) {
        if (pg.mode.equals("DISABLED")) throw error(503,"테스트 결제 설정이 필요해요.");
        return tx.execute(t -> {
            var order=db.lock(number);
            if (!order.status().equals("PENDING") || order.expired()) throw error(409,"결제 가능한 주문이 아니에요.");
            var old=db.latest(number);
            if (old!=null && old.status().equals("READY")) {
                if (old.provider().equals(pg.mode)) return old;
                change(old,"FAILED",null,null,"결제 환경 변경");
            }
            String id=UUID.randomUUID().toString().replace("-","");
            db.create(id,number,pg.mode,order.amount());
            db.event(id,"READY");
            return db.get(id);
        });
    }

    void abandon(Payment initial) {
        tx.executeWithoutResult(t -> {
            db.lock(initial.number());
            var p=db.get(initial.attempt());
            if (p.status().equals("READY")) change(p,"FAILED",null,null,"결제창 종료 또는 인증 실패");
        });
    }

    Payment approve(Payment initial,String key,long amount) {
        String id=initial.attempt();
        Payment claimed=tx.execute(t -> {
            var order=db.lock(initial.number());
            var p=db.get(id);
            if (amount!=order.amount() || amount!=p.amount()) throw error(409,"결제 금액이 일치하지 않아요.");
            if (p.pgKey()!=null && !p.pgKey().equals(key)) throw error(409,"이미 처리한 결제예요.");
            if (p.status().equals("EXPIRED")) throw error(409,"결제 기한이 지났어요.");
            if (!p.status().equals("READY")) return null;
            if (!order.status().equals("PENDING") || order.expired() || !p.provider().equals(pg.mode))
                throw error(409,"주문 또는 결제 기한을 확인해 주세요.");
            if (pg.mode.equals("LOCAL") && !Set.of("ok-"+id,"lost-"+id,"decline-"+id).contains(key))
                throw error(400,"모의 결제 요청을 확인해 주세요.");
            db.orderStatus(p.number(),"VERIFYING");
            change(p,"IN_PROGRESS",key,null,null);
            return db.get(id);
        });
        // Never hold an order lock or a pooled DB connection across a PG call.
        if (claimed!=null) settle(claimed,pg.confirm(claimed),"APPROVAL");
        return db.get(id);
    }

    Payment cancel(Payment initial,Long actor,String reason,boolean admin) {
        String id=initial.attempt();
        Payment claimed=tx.execute(t -> {
            var order=db.lock(initial.number());
            var p=db.get(id);
            if (Set.of("CANCELING","CANCELED").contains(p.status())) return null;
            if (fulfillment.shipment(p.number())!=null || !order.status().equals("PAID") || !p.status().equals("DONE") || !p.provider().equals(pg.mode))
                throw error(409,"배송 전 결제 완료 주문만 취소할 수 있어요.");
            db.refund(p,actor,reason);
            db.orderStatus(p.number(),"REFUNDING");
            change(p,"CANCELING",null,null,null);
            if (admin) members.audit(actor,"PAYMENT_CANCEL_REQUESTED");
            return db.get(id);
        });
        if (claimed!=null) settle(claimed,pg.cancel(claimed,reason),"REFUND");
        return db.get(id);
    }

    Payment reconcile(Payment p,String source) {
        if (Set.of("IN_PROGRESS","UNKNOWN","CANCELING","DONE").contains(p.status())) {
            var result=pg.lookup(p);
            if (source.equals("MANUAL") && p.status().equals("CANCELING") && result.state().equals("DONE"))
                result=pg.cancel(p,db.refundInfo(p.attempt()).reason());
            settle(p,result,source);
        }
        return db.get(p.attempt());
    }

    private void settle(Payment initial,TestGateway.Result result,String source) {
        tx.executeWithoutResult(t -> {
            String number=initial.number(), id=initial.attempt();
            var order=db.lock(number);
            var p=db.get(id);
            if (!p.status().equals(initial.status())) return; // stale result: another worker already won
            db.event(id,source+"_"+result.state());
            boolean verifying=order.status().equals("VERIFYING") && Set.of("UNKNOWN","IN_PROGRESS").contains(p.status());
            if (verifying) {
                if (result.state().equals("UNKNOWN")) {
                    change(p,"UNKNOWN",null,null,result.reason());
                    return;
                }
                boolean paid=result.state().equals("DONE");
                for (var item:orders.items(number)) {
                    if (orders.release(number,item.sku())!=1 || (paid?db.sell(item):orders.restore(item))!=1)
                        throw new IllegalStateException("예약 수량 불일치");
                }
                if (result.state().equals("CANCELED")) {
                    db.refund(p,null,"승인 확인 중 PG 전액 취소");
                    db.complete(id);
                }
                if(!paid) benefits.release(number);
                fulfillment.notifyOrder(number,paid?"결제가 완료되었습니다.":"결제가 실패하거나 취소되었습니다.");
                db.orderStatus(number,paid?"PAID":result.state());
                change(p,result.state(),null,result.method(),result.reason());
            } else if (Set.of("PAID","REFUNDING").contains(order.status()) && result.state().equals("CANCELED")) {
                // Once dispatched, only an inspected claim can return items to inventory.
                if (fulfillment.shipment(number)!=null) return;
                benefits.release(number);
                fulfillment.notifyOrder(number,"주문이 전액 취소되었습니다.");
                if (p.status().equals("DONE")) db.refund(p,null,"PG 전액 취소 확인");
                if (db.complete(id)!=1) throw new IllegalStateException("취소 상태 불일치");
                for (var item:orders.items(number)) if (db.restock(item)!=1)
                    throw new IllegalStateException("재고 복구 실패");
                db.orderStatus(number,"CANCELED");
                change(p,"CANCELED",null,null,null);
            } else if (p.status().equals("CANCELING")) {
                change(p,"CANCELING",null,null,"취소 확인 중 · 필요 시 관리자가 재조회해 주세요.");
            }
        });
    }

    @Scheduled(fixedDelay=30000,scheduler="paymentScheduler")
    public void checkPending() {
        for (String id:db.due()) {
            if (db.lease(id)==1) reconcile(db.get(id),"SCHEDULED");
        }
    }
}
