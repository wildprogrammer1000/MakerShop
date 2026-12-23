package com.makerju.makershop;

import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
interface BenefitMapper {
    record Coupon(long id,String title,int amount,int minimum,String expires,String state) {}
    record Entry(long delta,String reason,String created,String expires) {}
    record Bill(Long owner,long subtotal,int shipping,long discount,long points) {}
    record Adjustment(long credit,long debit,boolean restore) {}
    @Select("""
        SELECT i.id,c.title,c.amount,c.minimum,c.expires,
          CASE WHEN i.order_number IS NOT NULL THEN 'USED' WHEN c.expires<DATE(UTC_TIMESTAMP()+INTERVAL 9 HOUR)
          THEN 'EXPIRED' ELSE 'AVAILABLE' END AS state
        FROM issued_coupon i JOIN coupon c ON c.id=i.coupon_id WHERE i.member_id=#{id} ORDER BY c.expires,i.id
        """)
    List<Coupon> coupons(long id);
    @Select("""
        SELECT c.id,c.title,c.amount,c.minimum,c.expires,
          CONCAT(COUNT(i.id),'장 발급 · ',COUNT(i.order_number),'장 사용/예약') AS state
        FROM coupon c LEFT JOIN issued_coupon i ON c.id=i.coupon_id
        GROUP BY c.id,c.title,c.amount,c.minimum,c.expires ORDER BY c.id DESC
        """)
    List<Coupon> campaigns();
    @Insert("INSERT INTO coupon(title,amount,minimum,expires) VALUES(#{title},#{amount},#{minimum},#{expires})")
    void campaign(String title,int amount,int minimum,String expires);
    @Insert("""
        INSERT INTO issued_coupon(coupon_id,member_id)
        SELECT c.id,m.id FROM coupon c JOIN member m ON m.id=#{owner}
        WHERE c.id=#{coupon} AND m.role='MEMBER' AND c.expires>=DATE(UTC_TIMESTAMP()+INTERVAL 9 HOUR)
        """)
    int issue(long coupon,long owner);
    @Update("""
        UPDATE issued_coupon i JOIN coupon c ON c.id=i.coupon_id SET i.order_number=#{n}
        WHERE i.id=#{id} AND i.member_id=#{owner} AND i.order_number IS NULL AND c.minimum<=#{subtotal}
          AND c.amount=#{amount} AND c.expires>=DATE(UTC_TIMESTAMP()+INTERVAL 9 HOUR)
        """)
    int use(long id,long owner,String n,long subtotal,long amount);
    @Update("UPDATE issued_coupon SET order_number=NULL WHERE order_number=#{n}")
    void release(String n);
    @Update("UPDATE orders SET coupon_discount=#{discount},points_used=#{points} WHERE number=#{n}")
    void apply(String n,long discount,long points);
    @Select("SELECT member_id,subtotal,shipping,coupon_discount,points_used FROM orders WHERE number=#{n}")
    Bill bill(String n);
    @Select("SELECT COALESCE(SUM(delta),0) FROM point_ledger WHERE member_id=#{id} FOR UPDATE")
    long balance(long id);
    // Debits consume oldest credits first; previously expired credits already have a debit.
    @Select("""
        SELECT COALESCE(SUM(delta),0) FROM point_ledger WHERE member_id=#{id}
        AND (delta<0 OR expires_at<=UTC_TIMESTAMP(3)) FOR UPDATE
        """)
    long overdue(long id);
    @Select("SELECT DISTINCT member_id FROM point_ledger WHERE expires_at<=UTC_TIMESTAMP(3) GROUP BY member_id")
    List<Long> due();
    @Insert("""
        INSERT INTO point_ledger(member_id,delta,reason,reference_key,created_at,expires_at)
        VALUES(#{owner},#{delta},#{reason},#{ref},UTC_TIMESTAMP(3),IF(#{delta}>0,UTC_TIMESTAMP(3)+INTERVAL 365 DAY,NULL))
        """)
    void post(long owner,long delta,String reason,String ref);
    @Select("SELECT delta,reason,created_at,expires_at FROM point_ledger WHERE member_id=#{id} ORDER BY id DESC LIMIT 100")
    List<Entry> ledger(long id);
    @Select("""
        SELECT COALESCE(SUM(i.quantity*o.unit_price),0) FROM claim c JOIN claim_item i ON i.claim_id=c.id
        JOIN order_item o ON o.order_number=c.order_number AND o.sku_id=i.sku_id
        WHERE c.order_number=#{n} AND c.state='REFUNDED'
        """)
    long grossReturned(String n);
    @Update("UPDATE claim SET point_credit=#{credit},reward_debit=#{debit},restore_coupon=#{restore} WHERE id=#{id}")
    void setAdjustment(String id,long credit,long debit,boolean restore);
    @Select("SELECT point_credit,reward_debit,restore_coupon FROM claim WHERE id=#{id}")
    Adjustment adjustment(String id);
}
