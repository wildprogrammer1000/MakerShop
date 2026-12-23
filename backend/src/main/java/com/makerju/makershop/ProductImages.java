package com.makerju.makershop;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.http.urlconnection.UrlConnectionHttpClient;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import static com.makerju.makershop.AccountController.error;

@Configuration(proxyBeanMethods=false)
class ImageConfiguration {
    @Bean @Lazy
    S3Client productS3() {
        return S3Client.builder().region(Region.AP_NORTHEAST_2)
            .httpClientBuilder(UrlConnectionHttpClient.builder())
            .overrideConfiguration(c -> c.apiCallTimeout(Duration.ofSeconds(20))
                .apiCallAttemptTimeout(Duration.ofSeconds(8))).build();
    }
}

@Service
class ProductImages {
    private final S3Client client;
    private final String prefix;

    ProductImages(@Lazy S3Client client,@Value("${PRODUCT_PREFIX:makershop-local}") String prefix) {
        if (!Set.of("makershop","makershop-local").contains(prefix))
            throw new IllegalArgumentException("Invalid product image prefix");
        this.client=client;
        this.prefix=prefix;
    }

    // Content-addressed keys make migration retries safe and avoid stale CloudFront images.
    String store(byte[] jpeg) {return store(jpeg,"/products/");}
    String review(byte[] jpeg) {return store(jpeg,"/reviews/");}
    private String store(byte[] jpeg,String folder) {
        try {
            String key=prefix+folder+HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(jpeg))+".jpg";
            client.putObject(r -> r.bucket("seungjuh").key(key).contentType("image/jpeg")
                .cacheControl("public,max-age=31536000,immutable"),RequestBody.fromBytes(jpeg));
            return key;
        } catch (SdkException e) {
            throw error(503,"상품 이미지 저장에 실패했어요. S3 연결과 업로드 권한을 확인해 주세요.");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
