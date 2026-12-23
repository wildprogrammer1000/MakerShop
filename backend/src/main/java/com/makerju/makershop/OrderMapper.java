package com.makerju.makershop;

import java.util.List;
import org.apache.ibatis.annotations.*;
import static com.makerju.makershop.OrderController.*;

@Mapper
interface OrderMapper {
    @Select("SELECT id FROM member WHERE id=#{owner} FOR UPDATE")
    Long lockOwner(long owner);
    @Select("SELECT id,recipient,phone,postcode,street,detail,is_default FROM address WHERE member_id=#{owner} ORDER BY is_default DESC,id DESC")
    List<Saved> addresses(long owner);
    @Update("UPDATE address SET is_default=(id=#{id}) WHERE member_id=#{owner}")
    void choose(long owner,long id);
    @Insert("""
        INSERT INTO address(member_id,recipient,phone,postcode,street,detail,is_default)
        VALUES(#{owner},#{a.recipient},#{a.phone},#{a.postcode},#{a.street},#{a.detail},#{primary})
        """)
    void add(long owner,Destination a,boolean primary);
    @Update("""
        UPDATE address SET recipient=#{a.recipient},phone=#{a.phone},postcode=#{a.postcode},
        street=#{a.street},detail=#{a.detail},is_default=#{primary} WHERE member_id=#{owner} AND id=#{id}
        """)
    int edit(long owner,long id,Destination a,boolean primary);
    @Delete("DELETE FROM address WHERE member_id=#{owner} AND id=#{id}")
    int delete(long owner,long id);

    record Claim(String number,String fingerprint) {}
    @Insert("""
        INSERT INTO orders(number,member_id,customer_scope,request_key,fingerprint,buyer,email,recipient,
            phone,postcode,street,detail,note,subtotal,shipping,created_at,expires_at)
        VALUES(#{number},#{member},#{scope},#{key},#{hash},#{b.buyer},#{email},#{b.address.recipient},
            #{b.address.phone},#{b.address.postcode},#{b.address.street},#{b.address.detail},#{b.note},
            #{subtotal},#{b.shipping},UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)+INTERVAL 15 MINUTE)
        ON DUPLICATE KEY UPDATE number=number
        """)
    void claim(String number,Long member,String scope,String key,String hash,Checkout b,String email,long subtotal);
    @Select("SELECT number,fingerprint FROM orders WHERE customer_scope=#{scope} AND request_key=#{key} FOR UPDATE")
    Claim claimed(String scope,String key);

    @Select("""
        SELECT s.id,p.name,s.label,s.price,#{qty} FROM sku s JOIN product p ON p.id=s.product_id
        WHERE s.id=#{sku} AND p.status='ACTIVE' FOR UPDATE
        """)
    Item snapshot(long sku,int qty);
    @Select("SELECT fee,free_from FROM shipping_policy WHERE id=1 LOCK IN SHARE MODE")
    ShopController.Shipping policy();
    @Update("UPDATE sku SET reserved=reserved+#{quantity},revision=revision+1 WHERE id=#{sku} AND stock-reserved>=#{quantity}")
    int reserve(Item item);
    @Insert("INSERT INTO order_item VALUES(#{number},#{i.sku},#{i.name},#{i.label},#{i.price},#{i.quantity})")
    void item(String number,Item i);
    @Insert("INSERT INTO stock_reservation(order_number,sku_id) VALUES(#{number},#{sku})")
    void hold(String number,long sku);

    String SUMMARY = """
        SELECT number,buyer,status,subtotal+shipping-coupon_discount-points_used,DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%sZ'),
        DATE_FORMAT(expires_at,'%Y-%m-%dT%H:%i:%sZ'),
        CASE WHEN status='PAID' THEN COALESCE(
          (SELECT IF(delivered_at IS NULL,'SHIPPED','DELIVERED') FROM shipment WHERE order_number=orders.number),
          IF(packing_at IS NULL,'WAITING','PACKING')) END AS delivery_stage FROM orders
        """;
    @Select(SUMMARY+" WHERE member_id=#{owner} ORDER BY created_at DESC,number LIMIT 21 OFFSET #{offset}")
    List<Summary> mine(long owner,int offset);
    @Select(SUMMARY+"""
        WHERE (#{status}='' OR status=#{status}) AND (LOCATE(#{q},number)>0 OR LOCATE(#{q},buyer)>0)
        ORDER BY created_at DESC,number LIMIT 21 OFFSET #{offset}
        """)
    List<Summary> search(String q,String status,int offset);
    @Select(SUMMARY+" WHERE number=#{number}")
    Summary summary(String number);
    @Select("SELECT email,recipient,phone,postcode,street,detail,note,subtotal,shipping,coupon_discount,points_used FROM orders WHERE number=#{number}")
    Delivery delivery(String number);
    @Select("SELECT sku_id,name,label,unit_price,quantity FROM order_item WHERE order_number=#{number} ORDER BY sku_id")
    List<Item> items(String number);
    @Select("SELECT COUNT(*) FROM orders WHERE number=#{number} AND member_id=#{owner}")
    boolean owns(String number,long owner);
    @Select("SELECT COUNT(*) FROM orders WHERE number=#{number} AND email=#{email} AND customer_scope LIKE 'g:%'")
    boolean guest(String number,String email);

    @Select("SELECT number FROM orders WHERE status='PENDING' AND expires_at<=UTC_TIMESTAMP(3) ORDER BY expires_at LIMIT 100")
    List<String> overdue();
    @Update("UPDATE orders SET status='EXPIRED' WHERE number=#{number} AND status='PENDING' AND expires_at<=UTC_TIMESTAMP(3)")
    int expire(String number);
    @Update("UPDATE stock_reservation SET released_at=UTC_TIMESTAMP(3) WHERE order_number=#{number} AND sku_id=#{sku} AND released_at IS NULL")
    int release(String number,long sku);
    @Update("UPDATE sku SET reserved=reserved-#{quantity},revision=revision+1 WHERE id=#{sku} AND reserved>=#{quantity}")
    int restore(Item item);
}
