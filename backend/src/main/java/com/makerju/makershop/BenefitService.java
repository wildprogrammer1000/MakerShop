package com.makerju.makershop;

import java.math.BigInteger;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import static com.makerju.makershop.AccountController.error;
import static com.makerju.makershop.BenefitMapper.*;

@Service
record BenefitService(BenefitMapper db,OrderMapper orders,TransactionTemplate tx) {
    record Wallet(long balance,List<Coupon> coupons,List<Entry> entries) {}
    record Use(Long coupon,long discount,long points) {}
    record Split(long cash,long credit,long debit,boolean restore) {}

    long lock(long owner) {
        if (orders.lockOwner(owner)==null) throw error(404,"회원 정보를 확인해 주세요.");
        long expired=db.overdue(owner);
        if (expired>0) db.post(owner,-expired,"유효기간 만료","expire:"+UUID.randomUUID());
        return db.balance(owner);
    }
    Wallet wallet(long owner) {
        return tx.execute(t->new Wallet(lock(owner),db.coupons(owner),db.ledger(owner)));
    }
    @Scheduled(cron="0 10 0 * * *",zone="Asia/Seoul")
    public void expire() {
        for(long id:db.due()) tx.executeWithoutResult(t->{if(orders.lockOwner(id)!=null) lock(id);});
    }
    void reserve(Long owner,String n,long subtotal,Use use) {
        if (use==null) return;
        long discount=use.discount(),points=use.points();
        if(owner==null || discount<0 || points<0 || discount>=subtotal || points>=subtotal-discount ||
            (discount==0)!=(use.coupon()==null)) throw error(400,"할인 후 상품 금액이 1원 이상이어야 합니다.");
        if(points>0 && points>lock(owner)) throw error(409,"사용 가능한 적립금이 부족합니다.");
        if(discount>0 && db.use(use.coupon(),owner,n,subtotal,discount)!=1)
            throw error(409,"쿠폰이 사용되었거나 적용 조건이 바뀌었습니다.");
        if(points>0) db.post(owner,-points,"주문 사용","use:"+n);
        db.apply(n,discount,points);
    }
    void release(String n) {
        var b=db.bill(n);
        if(b.discount()>0) db.release(n);
        if(b.owner()!=null && b.points()>0) {
            lock(b.owner());
            db.post(b.owner(),b.points(),"주문 취소·만료 복원","release:"+n);
        }
    }
    void earn(String n) {
        var b=db.bill(n);
        long reward=(b.subtotal()-b.discount()-b.points())/100;
        if(b.owner()!=null && reward>0) {
            lock(b.owner());
            db.post(b.owner(),reward,"수령 적립","earn:"+n);
        }
    }
    static long share(long total,long part,long base) {
        return BigInteger.valueOf(total).multiply(BigInteger.valueOf(part)).divide(BigInteger.valueOf(base)).longValueExact();
    }
    // Allocate cumulative deductions, not rounded per-line amounts. The last return takes the remainder.
    static Split split(Bill b,long before,long gross) {
        long after=before+gross,base=b.subtotal(),off=b.discount()+b.points();
        if(gross<=0 || after>base) throw error(409,"반품 금액을 확인해 주세요.");
        long oldNet=before-share(off,before,base),net=after-share(off,after,base);
        long credit=off==0?0:share(b.points(),after-net,off)-share(b.points(),before-oldNet,off);
        long debit=(base-off-oldNet)/100-(base-off-net)/100;
        return new Split(net-oldNet+(after==base?b.shipping():0),credit,debit,after==base);
    }
    Split quote(String n,FulfillmentMapper.Claim c) {
        long gross=orders.items(n).stream().filter(i->i.sku()==c.sku()).findFirst().orElseThrow().price()*(long)c.quantity();
        return split(db.bill(n),db.grossReturned(n),gross);
    }
    void settle(String n,String id) {
        var a=db.adjustment(id);
        var owner=db.bill(n).owner();
        if(owner==null) return;
        lock(owner);
        if(a.restore()) db.release(n);
        if(a.credit()>0) db.post(owner,a.credit(),"반품 사용액 복원","credit:"+id);
        if(a.debit()>0) db.post(owner,-a.debit(),"반품 구매 적립 회수","debit:"+id);
    }
}
