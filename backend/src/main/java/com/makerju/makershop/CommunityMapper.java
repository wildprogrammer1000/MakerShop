package com.makerju.makershop;

import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
interface CommunityMapper {
    record Wish(long id,String name,String imageKey,boolean active) {}
    record Purchase(String number,long sku,String name,String label) {}
    record Review(long id,long product,String name,String label,String author,int stars,String body,String photo,boolean hidden,String created) {}
    record Post(long id,String kind,String title,String body,boolean published,String updated) {}
    record Customer(long id,String email,String nickname,boolean suspended,String created,long orders,long balance) {}

    @Select("""
        SELECT p.id,p.name,IF(p.status='ACTIVE',p.image_key,NULL),p.status='ACTIVE'
        FROM wishlist w JOIN product p ON p.id=w.product_id WHERE w.member_id=#{owner} ORDER BY w.created_at DESC
        """)
    List<Wish> wishes(long owner);
    @Insert("""
        INSERT INTO wishlist SELECT #{owner},id,UTC_TIMESTAMP(3) FROM product WHERE id=#{id} AND status='ACTIVE'
        ON DUPLICATE KEY UPDATE created_at=UTC_TIMESTAMP(3)
        """)
    int wish(long owner,long id);
    @Delete("DELETE FROM wishlist WHERE member_id=#{owner} AND product_id=#{id}")
    void remove(long owner,long id);
    String ELIGIBLE="""
        FROM orders o JOIN shipment h ON h.order_number=o.number JOIN order_item i ON i.order_number=o.number
        WHERE o.member_id=#{owner} AND h.delivered_at IS NOT NULL AND o.status='PAID'
        AND i.quantity>(SELECT COALESCE(SUM(ci.quantity),0) FROM claim c JOIN claim_item ci ON c.id=ci.claim_id
          WHERE c.order_number=o.number AND ci.sku_id=i.sku_id AND c.state IN ('REFUNDED','REFUNDING'))
        """;
    @Select("SELECT o.number,i.sku_id,i.name,i.label "+ELIGIBLE+"""
        AND NOT EXISTS(SELECT 1 FROM review r WHERE r.order_number=o.number AND r.sku_id=i.sku_id)
        ORDER BY h.delivered_at DESC
        """)
    List<Purchase> eligible(long owner);
    @Insert("""
        INSERT INTO review(member_id,order_number,sku_id,stars,body,photo,created_at)
        SELECT #{owner},o.number,i.sku_id,#{stars},#{body},#{photo},UTC_TIMESTAMP(3)
        """+ELIGIBLE+" AND o.number=#{number} AND i.sku_id=#{sku}")
    int review(long owner,String number,long sku,int stars,String body,String photo);
    @Update("""
        UPDATE review SET stars=#{stars},body=#{body},photo=IF(#{clear},NULL,COALESCE(#{photo},photo))
        WHERE id=#{id} AND member_id=#{owner}
        """)
    int edit(long owner,long id,int stars,String body,String photo,boolean clear);
    @Delete("DELETE FROM review WHERE member_id=#{owner} AND id=#{id}")
    int delete(long owner,long id);
    String REVIEWS="""
        SELECT r.id,p.id AS product,p.name,s.label,CONCAT(LEFT(m.nickname,1),'***'),r.stars,r.body,r.photo,r.hidden,r.created_at
        FROM review r JOIN member m ON m.id=r.member_id JOIN sku s ON s.id=r.sku_id JOIN product p ON p.id=s.product_id
        """;
    @Select(REVIEWS+" WHERE r.member_id=#{owner} ORDER BY r.id DESC")
    List<Review> mine(long owner);
    @Select(REVIEWS+" WHERE p.id=#{product} AND p.status='ACTIVE' AND NOT r.hidden ORDER BY r.id DESC LIMIT 100")
    List<Review> visible(long product);
    @Select(REVIEWS+" ORDER BY r.id DESC LIMIT 21 OFFSET #{offset}")
    List<Review> moderation(int offset);
    @Update("UPDATE review SET hidden=#{hidden} WHERE id=#{id}")
    int hide(long id,boolean hidden);
    @Select("SELECT id,kind,title,body,published,updated_at FROM bulletin WHERE #{admin} OR published ORDER BY updated_at DESC,id DESC")
    List<Post> content(boolean admin);
    @Insert("INSERT INTO bulletin(kind,title,body,published,updated_at) VALUES(#{kind},#{title},#{body},#{published},UTC_TIMESTAMP())")
    void publish(CommunityController.Article a);
    @Update("UPDATE bulletin SET kind=#{a.kind},title=#{a.title},body=#{a.body},published=#{a.published},updated_at=UTC_TIMESTAMP() WHERE id=#{id}")
    int revise(long id,CommunityController.Article a);
    @Delete("DELETE FROM bulletin WHERE id=#{id}")
    int erase(long id);
    @Select("""
        SELECT m.id,email,nickname,suspended,m.created_at,
        (SELECT COUNT(*) FROM orders o WHERE o.member_id=m.id),
        (SELECT COALESCE(SUM(delta),0) FROM point_ledger l WHERE l.member_id=m.id)
        FROM member m WHERE role='MEMBER' AND (LOCATE(#{q},email)>0 OR LOCATE(#{q},nickname)>0 OR CAST(m.id AS CHAR)=#{q})
        ORDER BY m.id DESC LIMIT 21 OFFSET #{offset}
        """)
    List<Customer> customers(String q,int offset);
    @Update("UPDATE member SET suspended=#{value},session_version=session_version+1 WHERE role='MEMBER' AND id=#{id}")
    int suspend(long id,boolean value);
}
