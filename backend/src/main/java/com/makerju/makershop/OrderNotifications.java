package com.makerju.makershop;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.*;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
record OrderNotifications(FulfillmentMapper db,MailSender sender,
                          @Value("${MAIL_FROM:no-reply@makershop.seungjuh.com}") String from) {
    @Scheduled(fixedDelay=10000,scheduler="noticeScheduler")
    public void deliver() {
        for (var n:db.notices()) {
            if (db.take(n.id())!=1) continue;
            var mail=new SimpleMailMessage();
            mail.setFrom(from);
            mail.setTo(n.email());
            mail.setSubject("[MakerShop] 주문 안내");
            mail.setText(n.message()+"\n주문번호: "+n.number()+"\n자세한 내용은 주문 상세에서 확인해 주세요.");
            try { sender.send(mail); db.sent(n.id()); }
            catch (MailException e) { /* DB lease expires in five minutes; retry up to six times. */ }
        }
    }
}
