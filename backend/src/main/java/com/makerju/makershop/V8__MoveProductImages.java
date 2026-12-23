package com.makerju.makershop;

import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.Arrays;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import org.springframework.stereotype.Component;

@Component
class V8__MoveProductImages extends BaseJavaMigration {
    private final ProductImages images;
    V8__MoveProductImages(ProductImages images) { this.images=images; }

    @Override public void migrate(Context context) throws Exception {
        var db=context.getConnection();
        try (var read=db.prepareStatement("SELECT id,image FROM product WHERE image IS NOT NULL ORDER BY id LIMIT 1");
             var save=db.prepareStatement("UPDATE product SET image_key=?,image=NULL WHERE id=? AND image=?");
             var http=HttpClient.newHttpClient()) {
            while (true) {
                long id;
                byte[] bytes;
                try (var row=read.executeQuery()) {
                    if (!row.next()) break;
                    id=row.getLong(1);
                    bytes=row.getBytes(2);
                }
                String key=images.store(bytes);
                var request=HttpRequest.newBuilder(URI.create("https://storage.seungjuh.com/"+key))
                    .timeout(Duration.ofSeconds(15)).build();
                var response=http.send(request,HttpResponse.BodyHandlers.ofByteArray());
                if (response.statusCode()!=200 || !Arrays.equals(bytes,response.body()))
                    throw new IllegalStateException("CloudFront verification failed for product "+id);
                save.setString(1,key);
                save.setLong(2,id);
                save.setBytes(3,bytes);
                if (save.executeUpdate()!=1) throw new IllegalStateException("Product changed during migration: "+id);
            }
        }
    }
}
