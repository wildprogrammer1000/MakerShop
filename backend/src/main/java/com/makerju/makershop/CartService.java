package com.makerju.makershop;

import jakarta.servlet.http.HttpSession;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import static com.makerju.makershop.MemberMapper.Member;

@Service
class CartService {
    private final ShopMapper db;
    CartService(ShopMapper db) { this.db=db; }

    Long current(Member user,HttpSession session,boolean create) {
        Long member=user==null?null:user.id();
        String guest=null;
        if (member==null) synchronized(session) {
            guest=(String)session.getAttribute("cartKey");
            if (guest==null && create) {
                guest=UUID.randomUUID().toString();
                session.setAttribute("cartKey",guest);
            }
            if (guest==null) return null;
        }
        if (create) db.ensure(member,guest);
        return db.cart(member,guest);
    }

    @org.springframework.scheduling.annotation.Scheduled(cron="0 15 * * * *")
    public void purgeGuests() { db.purgeGuests(); }

    @Transactional
    public void merge(HttpSession session,Member user) {
        var source=current(null,session,false);
        if (source==null) return;
        var target=current(user,session,true);
        db.merge(source,target);
        db.remove(source);
    }
}
