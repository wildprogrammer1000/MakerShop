package com.makerju.makershop;

import java.util.*;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import static com.makerju.makershop.AccountController.error;
import static com.makerju.makershop.FulfillmentMapper.*;
import static com.makerju.makershop.OrderController.Item;

@Service
record FulfillmentService(BenefitService benefits,FulfillmentMapper db,PaymentMapper payments,OrderMapper orders,MemberMapper members,
                          TransactionTemplate tx,TestGateway pg) {
    static final Set<String> CLOSED=Set.of("REFUNDED","EXCHANGED","REJECTED","WITHDRAWN");
    static String uuid() { return UUID.randomUUID().toString().replace("-",""); }
    static void require(boolean ok) { if (!ok) throw error(409,"처리할 수 없는 상태입니다. 주문과 수량을 다시 확인해 주세요."); }
    static Item units(long sku,int qty) { return new Item(sku,"","",0,qty); }

    void paid(String n) {
        var order=payments.lock(n);
        require(order!=null && order.status().equals("PAID"));
    }
    void ship(String n,FulfillmentController.Parcel parcel,long actor) {
        tx.executeWithoutResult(t->{
            paid(n);
            require(db.shipment(n)==null);
            db.ship(n,parcel.carrier(),parcel.tracking(),actor);
            members.audit(actor,"ORDER_SHIPPED");
            db.notifyOrder(n,"상품을 발송했습니다. "+parcel.carrier()+" "+parcel.tracking());
        });
    }
    void delivered(String n,Long actor) {
        tx.executeWithoutResult(t->{
            paid(n);
            require(db.delivered(n)==1);
            benefits.earn(n);
            if (actor!=null) members.audit(actor,"ORDER_DELIVERED");
            db.notifyOrder(n,"상품 수령이 확인되었습니다.");
        });
    }
    Claim request(String n,FulfillmentController.Application a) {
        return tx.execute(t->{
            paid(n);
            var shipment=db.shipment(n);
            require(shipment!=null && shipment.delivered()!=null);
            var prior=db.claims(n);
            require(prior.stream().allMatch(c->CLOSED.contains(c.state())));
            var item=orders.items(n).stream().filter(i->i.sku()==a.sku()).findFirst()
                .orElseThrow(()->error(400,"주문한 상품을 선택해 주세요."));
            int used=prior.stream().filter(c->c.sku()==a.sku() && Set.of("REFUNDED","EXCHANGED").contains(c.state()))
                .mapToInt(Claim::quantity).sum();
            require(a.quantity()<=item.quantity()-used);
            if ("EXCHANGE".equals(a.kind())) {
                require(a.replacement()!=null);
                var option=orders.snapshot(a.replacement(),a.quantity());
                if (option==null || db.options(n).stream().noneMatch(o->o.original()==a.sku() && o.sku()==a.replacement())
                    || orders.reserve(option)!=1) throw error(409,"교환 옵션의 가격이나 재고가 변경됐습니다. 다른 옵션 또는 반품을 선택해 주세요.");
            } else require(a.replacement()==null);
            var id=uuid();
            db.create(id,n,a.kind(),a.reason().strip());
            db.item(id,a.sku(),a.quantity(),a.replacement());
            db.notifyOrder(n,"교환·반품 신청을 접수했습니다.");
            return db.claim(id);
        });
    }
    Claim process(String n,String id,FulfillmentController.Step step,Long actor) {
        var result=tx.execute(t->{
            paid(n);
            var c=db.claim(id);
            require(c!=null && n.equals(c.number()));
            var parcel=step.parcel();
            String next=step.state();
            switch(next) {
                case "REJECTED","WITHDRAWN" -> {
                    require(c.state().equals("REQUESTED"));
                    if (next.equals("REJECTED")) require(step.note()!=null && !step.note().isBlank());
                    if (c.replacement()!=null) require(orders.restore(units(c.replacement(),c.quantity()))==1);
                }
                case "COLLECTING" -> {
                    require(c.state().equals("REQUESTED") && parcel!=null);
                    db.collect(id,parcel.carrier(),parcel.tracking());
                }
                case "INSPECTED" -> {
                    require(c.state().equals("COLLECTING") && step.restock()!=null && step.restock()<=c.quantity());
                    db.inspect(id,step.restock());
                }
                case "RESHIPPED" -> {
                    require(c.state().equals("INSPECTED") && c.replacement()!=null && parcel!=null);
                    require(payments.sell(units(c.replacement(),c.quantity()))==1);
                    restore(c);
                    db.resend(id,parcel.carrier(),parcel.tracking());
                }
                case "EXCHANGED" -> require(c.state().equals("RESHIPPED"));
                case "REFUNDING" -> {
                    require(c.state().equals("INSPECTED") && c.kind().equals("RETURN"));
                    var p=payments.latest(n);
                    require(p.provider().equals(pg.mode) && p.status().equals("DONE"));
                    long previous=db.claims(n).stream().filter(x->x.state().equals("REFUNDED")).mapToLong(Claim::amount).sum();
                    var split=benefits.quote(n,c);
                    long amount=split.cash();
                    benefits.db().setAdjustment(id,split.credit(),split.debit(),split.restore());
                    require(amount>=0 && amount<=p.amount()-previous && step.amount()!=null && amount==step.amount());
                    db.refund(id,amount,p.amount()-previous);
                }
                default -> throw error(400,"처리 단계를 확인해 주세요.");
            }
            db.transition(id,next,actor,step.note());
            if (actor!=null) members.audit(actor,"CLAIM_"+next);
            db.notifyOrder(n,"교환·반품 처리 상태가 변경되었습니다.");
            return db.claim(id);
        });
        return result.state().equals("REFUNDING")?settle(result,true,false):result;
    }
    private void restore(Claim c) {
        if (c.restock()>0) require(payments.restock(units(c.sku(),c.restock()))==1);
    }
    Claim retry(String n,String id,long actor) {
        var c=db.claim(id);
        require(c!=null && n.equals(c.number()) && c.state().equals("REFUNDING"));
        members.audit(actor,"CLAIM_RECHECK");
        return settle(c,false,true);
    }
    private Claim settle(Claim c,boolean submit,boolean retry) {
        var p=payments.latest(c.number());
        var response=c.amount()==0?new TestGateway.Result("REFUNDED",p.method(),null):pg.refund(p,c,submit);
        if (retry && response.state().equals("UNCHANGED")) response=pg.refund(p,c,true);
        if (!response.state().equals("REFUNDED")) return db.claim(c.id());
        return tx.execute(t->{
            paid(c.number());
            var current=db.claim(c.id());
            if (current.state().equals("REFUNDING")) {
                benefits.settle(c.number(),c.id());
                restore(current);
                db.transition(c.id(),"REFUNDED",null,null);
                payments.event(p.attempt(),"RETURN_"+c.id());
                db.notifyOrder(c.number(),c.amount()+"원 환불이 완료되었습니다.");
            }
            return db.claim(c.id());
        });
    }
    void checkRefund(String n) {
        for (var c:db.claims(n)) if (c.state().equals("REFUNDING")) settle(c,false,false);
    }
    @Scheduled(fixedDelay=30000,scheduler="paymentScheduler")
    public void reconcile() {
        for (var id:db.due()) if (db.lease(id)==1) settle(db.claim(id),false,false);
    }
}
