package com.makerju.makershop;

import java.util.List;
import org.apache.ibatis.annotations.*;
import com.fasterxml.jackson.annotation.JsonIgnore;

@Mapper
interface PaymentMapper {
    record Payment(String attempt,String number,String provider,long amount,@JsonIgnore String pgKey,
                   String status,String method,String reason,String created,String updated) {}
    record Event(String type,String time) {}
    record Refund(String reason,long amount,String requested,String completed,Long actor) {}
    record Locked(String status,long amount,boolean expired) {}

    @Select("SELECT status,subtotal+shipping-coupon_discount-points_used,expires_at<=UTC_TIMESTAMP(3) FROM orders WHERE number=#{number} FOR UPDATE")
    Locked lock(String number);
    @Update("UPDATE orders SET status=#{status} WHERE number=#{number}")
    void orderStatus(String number,String status);
    String FIELDS="""
        SELECT attempt,order_number,provider,amount,pg_key,status,method,reason,
          DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%sZ'),DATE_FORMAT(updated_at,'%Y-%m-%dT%H:%i:%sZ') FROM payment
        """;
    @Select(FIELDS+" WHERE order_number=#{number} ORDER BY id DESC LIMIT 1")
    Payment latest(String number);
    @Select(FIELDS+" WHERE attempt=#{attempt}")
    Payment get(String attempt);
    @Select(FIELDS+"""
        WHERE (#{status}='' OR status=#{status})
          AND (LOCATE(#{q},order_number)>0 OR LOCATE(#{q},attempt)>0)
          AND (#{review}=0 OR status IN ('UNKNOWN','IN_PROGRESS','CANCELING'))
          AND created_at>=#{start} AND created_at<#{end} ORDER BY id DESC LIMIT 21 OFFSET #{offset}
        """)
    List<Payment> search(String q,String status,boolean review,String start,String end,int offset);
    @Insert("""
        INSERT INTO payment(attempt,order_number,provider,amount,status,created_at,updated_at)
        VALUES(#{attempt},#{number},#{provider},#{amount},'READY',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))
        """)
    void create(String attempt,String number,String provider,long amount);
    @Update("""
        UPDATE payment SET status=#{state},pg_key=COALESCE(#{key},pg_key),method=COALESCE(#{method},method),
          reason=#{reason},updated_at=UTC_TIMESTAMP(3),
          next_check=IF(#{state} IN ('UNKNOWN','IN_PROGRESS','CANCELING'),UTC_TIMESTAMP(3)+INTERVAL 60 SECOND,NULL)
        WHERE attempt=#{attempt}
        """)
    void change(String attempt,String state,String key,String method,String reason);
    @Insert("""
        INSERT INTO payment_event(attempt,event_type,occurred_at) VALUES(#{attempt},#{type},UTC_TIMESTAMP(3))
        ON DUPLICATE KEY UPDATE event_type=event_type
        """)
    void event(String attempt,String type);
    @Select("SELECT event_type,DATE_FORMAT(occurred_at,'%Y-%m-%dT%H:%i:%sZ') FROM payment_event WHERE attempt=#{attempt} ORDER BY id")
    List<Event> events(String attempt);
    @Insert("""
        INSERT INTO refund(attempt,actor,reason,amount,requested_at)
        VALUES(#{p.attempt},#{actor},#{reason},#{p.amount},UTC_TIMESTAMP(3))
        """)
    void refund(Payment p,Long actor,String reason);
    @Select("""
        SELECT reason,amount,DATE_FORMAT(requested_at,'%Y-%m-%dT%H:%i:%sZ'),
          DATE_FORMAT(completed_at,'%Y-%m-%dT%H:%i:%sZ'),actor FROM refund WHERE attempt=#{attempt}
        """)
    Refund refundInfo(String attempt);
    @Update("UPDATE refund SET completed_at=UTC_TIMESTAMP(3) WHERE attempt=#{attempt} AND completed_at IS NULL")
    int complete(String attempt);
    @Update("UPDATE sku SET stock=stock-#{quantity},reserved=reserved-#{quantity},revision=revision+1 WHERE id=#{sku} AND reserved>=#{quantity}")
    int sell(OrderController.Item item);
    @Update("UPDATE sku SET stock=stock+#{quantity},revision=revision+1 WHERE id=#{sku}")
    int restock(OrderController.Item item);
    @Select("SELECT attempt FROM payment WHERE next_check<=UTC_TIMESTAMP(3) ORDER BY next_check LIMIT 20")
    List<String> due();
    @Update("UPDATE payment SET next_check=UTC_TIMESTAMP(3)+INTERVAL 2 MINUTE WHERE attempt=#{attempt} AND next_check<=UTC_TIMESTAMP(3)")
    int lease(String attempt);
}
