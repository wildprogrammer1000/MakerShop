package com.makerju.makershop;

import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
interface FulfillmentMapper {
    record Shipment(String carrier,String tracking,String sent,String delivered) {}
    record Option(long sku,long original,String label,boolean available) {}
    record Claim(String id,String number,String kind,String state,String reason,String note,String carrier,String tracking,
        String replacementCarrier,String replacementTracking,long amount,Long balance,long sku,int quantity,Long replacement,
        String label,int restock,String created) {}
    record Inquiry(String id,String question,String answer,String created) {}
    record Ticket(String number,String id,String state,String title,String created) {}
    record Notice(long id,String number,String email,String message) {}

    @Select("SELECT carrier,tracking,sent_at,delivered_at FROM shipment WHERE order_number=#{n}")
    Shipment shipment(String n);
    @Update("UPDATE orders SET packing_at=UTC_TIMESTAMP() WHERE number=#{n} AND packing_at IS NULL")
    int pack(String n);
    @Insert("INSERT INTO shipment VALUES(#{n},#{carrier},#{tracking},UTC_TIMESTAMP(),NULL,#{actor})")
    void ship(String n,String carrier,String tracking,long actor);
    @Update("UPDATE shipment SET delivered_at=UTC_TIMESTAMP() WHERE order_number=#{n} AND delivered_at IS NULL")
    int delivered(String n);
    @Select("""
        SELECT s.id,i.sku_id,s.label,s.stock>s.reserved FROM order_item i JOIN sku orig ON orig.id=i.sku_id
        JOIN sku s ON s.product_id=orig.product_id JOIN product p ON p.id=s.product_id
        WHERE i.order_number=#{n} AND s.price=i.unit_price AND p.status='ACTIVE' ORDER BY s.id
        """)
    List<Option> options(String n);
    String CLAIMS="""
        SELECT c.id,c.order_number,kind,state,reason,note,carrier,tracking,replacement_carrier,replacement_tracking,
          amount,balance_before,i.sku_id,i.quantity,i.replacement,s.label,i.restock,c.created_at
        FROM claim c JOIN claim_item i ON i.claim_id=c.id LEFT JOIN sku s ON s.id=i.replacement
        """;
    @Select(CLAIMS+" WHERE c.order_number=#{n} ORDER BY c.created_at DESC")
    List<Claim> claims(String n);
    @Select(CLAIMS+" WHERE c.id=#{id}")
    Claim claim(String id);
    @Insert("""
        INSERT INTO claim(id,order_number,kind,state,reason,created_at,updated_at)
        VALUES(#{id},#{n},#{kind},'REQUESTED',#{reason},UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))
        """)
    void create(String id,String n,String kind,String reason);
    @Insert("INSERT INTO claim_item VALUES(#{id},#{sku},#{qty},#{replacement},0)")
    void item(String id,long sku,int qty,Long replacement);
    @Update("UPDATE claim_item SET restock=#{qty} WHERE claim_id=#{id}")
    void inspect(String id,int qty);
    @Update("""
        UPDATE claim SET state=#{state},actor=COALESCE(#{actor},actor),note=COALESCE(#{note},note),
          updated_at=UTC_TIMESTAMP(3) WHERE id=#{id}
        """)
    void transition(String id,String state,Long actor,String note);
    @Update("UPDATE claim SET carrier=#{carrier},tracking=#{tracking} WHERE id=#{id}")
    void collect(String id,String carrier,String tracking);
    @Update("UPDATE claim SET replacement_carrier=#{carrier},replacement_tracking=#{tracking} WHERE id=#{id}")
    void resend(String id,String carrier,String tracking);
    @Update("UPDATE claim SET amount=#{amount},balance_before=#{balance},next_check=UTC_TIMESTAMP()+INTERVAL 1 MINUTE WHERE id=#{id}")
    void refund(String id,long amount,long balance);
    @Select("SELECT id FROM claim WHERE state='REFUNDING' AND next_check<=UTC_TIMESTAMP() ORDER BY next_check LIMIT 10")
    List<String> due();
    @Update("UPDATE claim SET next_check=UTC_TIMESTAMP()+INTERVAL 3 MINUTE WHERE id=#{id} AND state='REFUNDING' AND next_check<=UTC_TIMESTAMP()")
    int lease(String id);
    @Select("SELECT id,question,answer,created_at FROM inquiry WHERE order_number=#{n} ORDER BY created_at DESC")
    List<Inquiry> inquiries(String n);
    @Insert("INSERT INTO inquiry VALUES(#{id},#{n},#{text},NULL,UTC_TIMESTAMP(3),NULL,NULL)")
    void ask(String id,String n,String text);
    @Update("UPDATE inquiry SET answer=#{text},actor=#{actor},answered_at=UTC_TIMESTAMP() WHERE order_number=#{n} AND id=#{id} AND answer IS NULL")
    int answer(String n,String id,String text,long actor);
    @Select("""
        SELECT o.number,o.number AS ticket_id,CASE WHEN s.sent_at IS NULL THEN IF(o.packing_at IS NULL,'PAID','PACKING') WHEN s.delivered_at IS NULL THEN 'SHIPPED' ELSE 'DELIVERED' END AS stage,
          o.buyer,o.created_at FROM orders o LEFT JOIN shipment s ON s.order_number=o.number
        WHERE o.status='PAID' AND LOCATE(#{q},o.number)>0 AND (NOT #{waiting} OR s.sent_at IS NULL) HAVING #{all} OR stage!='DELIVERED'
        ORDER BY o.created_at DESC LIMIT 21 OFFSET #{offset}
        """)
    List<Ticket> shipments(boolean all,boolean waiting,String q,int offset);
    @Select("""
        SELECT order_number,id,state,kind,created_at FROM claim WHERE (#{all} OR state NOT IN ('REFUNDED','EXCHANGED','REJECTED','WITHDRAWN'))
          AND LOCATE(#{q},order_number)>0 ORDER BY created_at DESC LIMIT 21 OFFSET #{offset}
        """)
    List<Ticket> queue(boolean all,String q,int offset);
    @Select("""
        SELECT order_number,id,IF(answer IS NULL,'OPEN','ANSWERED'),LEFT(question,80),created_at FROM inquiry
        WHERE (#{all} OR answer IS NULL) AND LOCATE(#{q},order_number)>0 ORDER BY created_at DESC LIMIT 21 OFFSET #{offset}
        """)
    List<Ticket> questions(boolean all,String q,int offset);
    @Insert("INSERT INTO order_notice(order_number,message,next_send) VALUES(#{n},#{message},UTC_TIMESTAMP())")
    void notifyOrder(String n,String message);
    @Select("""
        SELECT a.id,a.order_number,o.email,a.message FROM order_notice a JOIN orders o ON o.number=a.order_number
        WHERE next_send<=UTC_TIMESTAMP() AND attempts<6 ORDER BY a.id LIMIT 20
        """)
    List<Notice> notices();
    @Update("UPDATE order_notice SET next_send=UTC_TIMESTAMP()+INTERVAL 5 MINUTE,attempts=attempts+1 WHERE id=#{id} AND next_send<=UTC_TIMESTAMP()")
    int take(long id);
    @Update("UPDATE order_notice SET sent_at=UTC_TIMESTAMP(),next_send=NULL WHERE id=#{id}")
    void sent(long id);
}
