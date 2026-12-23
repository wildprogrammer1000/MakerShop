package com.makerju.makershop;

import java.util.List;
import org.apache.ibatis.annotations.*;
import static com.makerju.makershop.CatalogController.*;

@Mapper
interface CatalogMapper {
    record Category(long id, String name) {}
    record Product(long id,String name,long categoryId,String series,String description,String status,int version,boolean hasImage) {}
    record Sku(long id,long productId,String code,String label,int price,int stock,int revision,int reserved) {}
    record Movement(long id,long skuId,long actor,int previous,int stock,String reason,String time) {}

    @Select("SELECT id,name FROM category ORDER BY name")
    List<Category> categories();
    @Insert("INSERT INTO category(name) VALUES(#{name})")
    void addCategory(String name);
    @Update("UPDATE category SET name=#{name} WHERE id=#{id}")
    int rename(long id,String name);
    @Delete("DELETE FROM category WHERE id=#{id}")
    int deleteCategory(long id);

    @Select("SELECT id,name,category_id,series,description,status,version,image IS NOT NULL FROM product ORDER BY id DESC")
    List<Product> products();
    record Photo(long id, byte[] bytes) {}
    @Select("SELECT id,image FROM product WHERE id=#{id} AND image IS NOT NULL")
    Photo image(long id);
    @Insert("""
        INSERT INTO product(name,category_id,series,description,status,image)
        VALUES(#{p.name},#{p.categoryId},#{p.series},#{p.description},#{p.status},#{image})
        """)
    void create(Edit p,byte[] image);
    @Select("SELECT LAST_INSERT_ID()")
    long insertedId();
    @Update("""
        UPDATE product SET name=#{p.name},category_id=#{p.categoryId},series=#{p.series},
        description=#{p.description},status=#{p.status},version=version+1,image=COALESCE(#{image},image)
        WHERE id=#{id} AND version=#{p.version}
        """)
    int update(long id,Edit p,byte[] image);

    @Select("SELECT id,product_id,code,label,price,stock,revision,reserved FROM sku ORDER BY id")
    List<Sku> skus();
    @Select("SELECT id FROM sku WHERE product_id=#{id} ORDER BY id FOR UPDATE")
    List<Long> skuIds(long id);
    @Insert("INSERT INTO sku(product_id,code,label,price) VALUES(#{product},#{v.code},#{v.label},#{v.price})")
    void addSku(long product,Variant v);
    @Update("UPDATE sku SET code=#{code},label=#{label},price=#{price} WHERE id=#{id}")
    void editSku(Variant v);
    @Update("UPDATE sku SET stock=#{stock},revision=revision+1 WHERE id=#{id} AND revision=#{revision} AND reserved<=#{stock}")
    int adjust(long id,int stock,int revision);
    @Select("SELECT id,product_id,code,label,price,stock,revision,reserved FROM sku WHERE id=#{id} FOR UPDATE")
    Sku lock(long id);
    @Insert("""
        INSERT INTO inventory_movement(sku_id,actor,previous_stock,new_stock,reason,occurred_at)
        VALUES(#{sku},#{actor},#{previous},#{stock},#{reason},UTC_TIMESTAMP())
        """)
    void log(long sku,long actor,int previous,int stock,String reason);
    @Select("""
        SELECT id,sku_id,actor,previous_stock,new_stock,reason,DATE_FORMAT(occurred_at,'%Y-%m-%dT%H:%i:%sZ')
        FROM inventory_movement WHERE sku_id=#{id} ORDER BY id DESC LIMIT 100
        """)
    List<Movement> history(long id);
}
