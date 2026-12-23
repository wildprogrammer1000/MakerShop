package com.makerju.makershop;

import java.io.*;
import java.util.*;
import javax.imageio.ImageIO;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import io.swagger.v3.oas.annotations.Operation;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static com.makerju.makershop.AccountController.error;
import static com.makerju.makershop.CatalogMapper.*;
import static com.makerju.makershop.MemberMapper.Member;

@RestController
@RequestMapping("/api/admin")
class CatalogController {
    record Catalog(List<Category> categories,List<Product> products,List<Sku> skus) {}
    record CategoryName(@NotBlank @Size(max=60) String name) {}
    record Variant(Long id,@NotBlank @Pattern(regexp="[A-Za-z0-9_-]{1,40}") String code,
                   @NotBlank @Size(max=80) String label,@Min(1) @Max(100000000) int price,
                   @Min(0) @Max(1000000) Integer initialStock) { public Variant { if (initialStock==null) initialStock=0; } }
    record Edit(@NotBlank @Size(max=120) String name,@Positive long categoryId,
                @NotNull @Size(max=80) String series,@NotNull @Size(max=4000) String description,
                @NotNull @Pattern(regexp="DRAFT|ACTIVE|STOPPED") String status,int version,
                @Size(max=700000) String image,@NotEmpty @Size(max=50) List<@NotNull @Valid Variant> variants) {}
    record Adjustment(@NotNull @Min(0) @Max(1000000) Integer stock,@NotNull @PositiveOrZero Integer revision,
                      @NotBlank @Size(max=200) String reason) {}

    private final CatalogMapper db;
    private final MemberMapper members;
    CatalogController(CatalogMapper db,MemberMapper members) {
        this.db=db;
        this.members=members;
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<?> failure(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).body(Map.of("message",e.getReason()));
    }
    @ExceptionHandler(DataIntegrityViolationException.class)
    ResponseEntity<?> conflict() {
        return ResponseEntity.status(409).body(Map.of("message","분류명·SKU 중복 또는 사용 중인 카테고리를 확인해 주세요."));
    }

    @GetMapping("/catalog") @Operation(summary="관리자 상품·분류·옵션 미리보기")
    @Transactional(readOnly=true)
    public Catalog catalog() { return new Catalog(db.categories(),db.products(),db.skus()); }

    @PostMapping("/categories") @Transactional @Operation(summary="카테고리 등록")
    public void createCategory(@Valid @RequestBody CategoryName body,@AuthenticationPrincipal Member user) {
        db.addCategory(body.name().strip());
        members.audit(user.id(),"CATEGORY_CREATED");
    }
    @PutMapping("/categories/{id}") @Transactional @Operation(summary="카테고리 이름 변경")
    public void rename(@PathVariable long id,@Valid @RequestBody CategoryName body,@AuthenticationPrincipal Member user) {
        if (db.rename(id,body.name().strip())==0) throw error(404,"카테고리를 찾을 수 없어요.");
        members.audit(user.id(),"CATEGORY_UPDATED");
    }
    @DeleteMapping("/categories/{id}") @Transactional @Operation(summary="미사용 카테고리 삭제")
    public void remove(@PathVariable long id,@AuthenticationPrincipal Member user) {
        if (db.deleteCategory(id)==0) throw error(404,"카테고리를 찾을 수 없어요.");
        members.audit(user.id(),"CATEGORY_DELETED");
    }

    @GetMapping(value="/products/{id}/image",produces="image/jpeg")
    @Operation(summary="관리자 상품 대표 이미지")
    ResponseEntity<byte[]> image(@PathVariable long id) {
        Photo photo=db.image(id);
        if (photo==null) return ResponseEntity.notFound().build();
        return ResponseEntity.ok().header("Cache-Control","private, no-store").body(photo.bytes());
    }

    // Decode only bounded JPEGs and discard metadata before persisting.
    static byte[] jpeg(String value) {
        if (value==null) return null;
        try (var input=ImageIO.createImageInputStream(new ByteArrayInputStream(Base64.getDecoder().decode(value)));
             var output=new ByteArrayOutputStream()) {
            var reader=ImageIO.getImageReadersByFormatName("JPEG").next();
            try {
                reader.setInput(input);
                if (reader.getWidth(0)>1200 || reader.getHeight(0)>1200) throw new IOException();
                ImageIO.write(reader.read(0),"jpg",output);
                if (output.size()==0) throw new IOException();
                return output.toByteArray();
            } finally { reader.dispose(); }
        } catch (IOException | IllegalArgumentException e) {
            throw error(400,"1200px 이하의 올바른 JPEG 파일이 필요해요.");
        }
    }

    @PostMapping("/products") @Transactional @Operation(summary="상품·옵션 등록 및 초기 재고 기록")
    public long create(@Valid @RequestBody Edit body,@AuthenticationPrincipal Member user) {
        db.create(body,jpeg(body.image()));
        long id=db.insertedId();
        saveOptions(id,body,user);
        members.audit(user.id(),"PRODUCT_CREATED");
        return id;
    }

    @PutMapping("/products/{id}") @Transactional @Operation(summary="상품 수정·임시저장·판매 상태 변경")
    public long update(@PathVariable long id,@Valid @RequestBody Edit body,@AuthenticationPrincipal Member user) {
        if (db.update(id,body,jpeg(body.image()))!=1) throw error(409,"상품이 변경됐어요. 새로고침 후 다시 시도해 주세요.");
        saveOptions(id,body,user);
        members.audit(user.id(),"PRODUCT_"+body.status());
        return id;
    }

    private void saveOptions(long product,Edit body,Member user) {
        var remaining=new HashSet<>(db.skuIds(product));
        for (Variant v:body.variants()) {
            if (v.id()==null) {
                db.addSku(product,v);
                long id=db.insertedId();
                if (v.initialStock()>0) {
                    db.adjust(id,v.initialStock(),0);
                    db.log(id,user.id(),0,v.initialStock(),"최초 입고");
                }
            } else {
                if (!remaining.remove(v.id()) || v.initialStock()!=0) throw error(400,"기존 옵션과 재고를 확인해 주세요.");
                db.editSku(v);
            }
        }
        if (!remaining.isEmpty()) throw error(409,"기존 옵션을 누락할 수 없어요.");
    }

    @GetMapping("/inventory/{id}") @Operation(summary="SKU별 최근 입출고 이력 100건")
    List<Movement> history(@PathVariable long id) { return db.history(id); }

    @PostMapping("/inventory/{id}") @Transactional @Operation(summary="재고 조정 및 사유·작업자 기록")
    public void adjust(@PathVariable long id,@Valid @RequestBody Adjustment body,@AuthenticationPrincipal Member user) {
        var sku=db.lock(id);
        if (sku==null) throw error(404,"옵션을 찾을 수 없어요.");
        if (body.stock()<sku.reserved()) throw error(409,"예약된 수량보다 적게 설정할 수 없어요.");
        if (sku.revision()!=body.revision() || sku.stock()==body.stock() || db.adjust(id,body.stock(),body.revision())!=1)
            throw error(409,"수량이 동일하거나 이미 변경됐어요. 최신 재고를 확인해 주세요.");
        db.log(id,user.id(),sku.stock(),body.stock(),body.reason().strip());
        members.audit(user.id(),"STOCK_ADJUSTED");
    }
}
