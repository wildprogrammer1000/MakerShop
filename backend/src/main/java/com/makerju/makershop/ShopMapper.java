package com.makerju.makershop;

import java.util.List;
import org.apache.ibatis.annotations.*;
import static com.makerju.makershop.ShopController.*;

@Mapper
interface ShopMapper {
    @Select("SELECT p.name FROM product p JOIN sku s ON s.product_id=p.id WHERE s.id=#{sku}")
    String productName(long sku);
    String BASE = """
        FROM product p JOIN category c ON c.id=p.category_id
        JOIN (SELECT product_id, MIN(price) price, SUM(stock-reserved) stock FROM sku GROUP BY product_id) s
          ON s.product_id=p.id
        WHERE p.status='ACTIVE'
        """;
    String CARD = """
        SELECT p.id,p.name,c.name,p.series,p.image IS NOT NULL,p.version,s.price,s.stock
        """;
    String FILTER = """
        <if test="q!=''"> AND LOCATE(#{q},p.name)>0 </if>
        <if test="category!=''"> AND c.name=#{category} </if>
        <if test="series!=''"> AND p.series=#{series} </if>
        <if test="available"> AND s.stock>0 </if>
        """;
    @Select("<script>"+CARD+BASE+FILTER+"""
        ORDER BY <choose><when test="sort=='cheap'">s.price ASC,</when>
          <when test="sort=='expensive'">s.price DESC,</when></choose> p.id DESC
        LIMIT 12 OFFSET #{offset}</script>
        """)
    List<Card> search(String q,String category,String series,boolean available,String sort,int offset);

    @Select("<script>SELECT COUNT(*) "+BASE+FILTER+"</script>")
    int count(String q,String category,String series,boolean available);
    @Select(CARD+BASE+" AND p.id=#{id}")
    Card card(long id);
    @Select(CARD+BASE+" AND p.id!=#{id} AND (c.name=#{category} OR (p.series!='' AND p.series=#{series})) ORDER BY p.id DESC LIMIT 4")
    List<Card> related(Card card);
    @Select("SELECT description FROM product WHERE id=#{id} AND status='ACTIVE'")
    String description(long id);
    @Select("SELECT id,label,price,stock-reserved FROM sku WHERE product_id=#{id} ORDER BY id")
    List<Option> options(long id);
    @Select("SELECT id,image FROM product WHERE id=#{id} AND status='ACTIVE' AND image IS NOT NULL")
    CatalogMapper.Photo image(long id);
    @Select("SELECT DISTINCT c.name FROM category c JOIN product p ON p.category_id=c.id WHERE p.status='ACTIVE' ORDER BY c.name")
    List<String> categories();
    @Select("SELECT DISTINCT series FROM product WHERE status='ACTIVE' AND series!='' ORDER BY series")
    List<String> series();
    @Select(CARD+BASE+" AND p.id IN (SELECT product_id FROM product_display) ORDER BY (SELECT position_no FROM product_display WHERE product_id=p.id)")
    List<Card> featured();
    @Select("SELECT title,subtitle,product_id FROM banner WHERE id=1")
    Banner banner();
    @Select("SELECT product_id FROM product_display ORDER BY position_no")
    List<Long> placement();
    @Update("UPDATE banner SET title=#{title},subtitle=#{subtitle},product_id=#{productId} WHERE id=1")
    void bannerUpdate(Banner banner);
    @Delete("DELETE FROM product_display")
    void clearPlacement();
    @Insert("INSERT INTO product_display VALUES(#{id},#{position})")
    void feature(long id,int position);
    @Select("SELECT fee,free_from FROM shipping_policy WHERE id=1")
    Shipping shipping();
    @Update("UPDATE shipping_policy SET fee=#{fee},free_from=#{freeFrom} WHERE id=1")
    void updateShipping(Shipping policy);

    @Insert("""
        INSERT INTO cart(member_id,guest_key) VALUES(#{member},#{guest})
        ON DUPLICATE KEY UPDATE updated_at=CURRENT_TIMESTAMP
        """)
    void ensure(Long member,String guest);
    @Select("SELECT id FROM cart WHERE member_id=#{member} OR guest_key=#{guest} FOR UPDATE")
    Long cart(Long member,String guest);
    @Insert("""
        INSERT INTO cart_item SELECT #{target},sku_id,quantity,unit_price FROM cart_item AS guest_items WHERE cart_id=#{source}
        ON DUPLICATE KEY UPDATE quantity=cart_item.quantity+VALUES(quantity)
        """)
    void merge(long source,long target);
    @Delete("DELETE FROM cart WHERE guest_key IS NOT NULL AND updated_at < CURRENT_TIMESTAMP - INTERVAL 1 DAY")
    int purgeGuests();
    @Delete("DELETE FROM cart WHERE id=#{id}")
    void remove(long id);
    @Select("""
        SELECT s.id,IF(p.status='ACTIVE',p.id,NULL),IF(p.status='ACTIVE',p.name,'판매 종료 상품'),
               IF(p.status='ACTIVE',s.label,''),IF(p.status='ACTIVE',s.price,0),
               IF(p.status='ACTIVE',s.stock-s.reserved,0),i.quantity,i.unit_price
        FROM cart_item i JOIN sku s ON i.sku_id=s.id JOIN product p ON p.id=s.product_id
        WHERE i.cart_id=#{id} ORDER BY i.sku_id
        """)
    List<Line> lines(long id);
    @Select("SELECT quantity FROM cart_item WHERE cart_id=#{cart} AND sku_id=#{sku}")
    Integer quantity(long cart,long sku);
    @Select("""
        SELECT s.id,s.label,s.price,s.stock-s.reserved FROM sku s JOIN product p ON p.id=s.product_id
        WHERE s.id=#{id} AND p.status='ACTIVE'
        """)
    Option option(long id);
    @Insert("""
        INSERT INTO cart_item VALUES(#{cart},#{sku},#{quantity},#{price})
        ON DUPLICATE KEY UPDATE quantity=VALUES(quantity),unit_price=VALUES(unit_price)
        """)
    void save(long cart,long sku,int quantity,int price);
    @Delete("DELETE FROM cart_item WHERE cart_id=#{cart} AND sku_id=#{sku}")
    void delete(long cart,long sku);
}
