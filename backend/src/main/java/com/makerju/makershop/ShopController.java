package com.makerju.makershop;

import java.util.*;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import io.swagger.v3.oas.annotations.Operation;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static com.makerju.makershop.AccountController.error;
import static com.makerju.makershop.MemberMapper.Member;

@RestController
@RequestMapping("/api")
class ShopController {
    record Card(long id,String name,String category,String series,boolean hasImage,int version,int price,long stock) {}
    record Option(long id,String label,int price,int stock) {}
    record Detail(Card product,String description,List<Option> options,List<Card> related,Shipping shipping) {}
    record Listing(List<Card> items,int total) {}
    record Banner(@NotBlank @Size(max=60) String title,@NotNull @Size(max=120) String subtitle,Long productId) {}
    record Display(@NotNull @Valid Banner banner,@NotNull @Size(max=24) List<@NotNull Long> featured) {}
    record Shipping(@NotNull @Min(0) @Max(1000000) Integer fee,@NotNull @Min(0) @Max(100000000) Integer freeFrom) {}
    record Home(Banner banner,Card hero,List<Card> featured,List<String> categories,List<String> series) {}
    record Line(long sku,Long productId,String name,String label,int price,int stock,int quantity,int previousPrice) {}
    record Basket(List<Line> items,Shipping shipping) {}
    record Pick(@Positive long sku,@Min(1) @Max(1000000) int quantity,@Positive int price) {}
    record Selection(@NotEmpty @Size(max=100) List<@Valid @NotNull Pick> items) {}
    record Quote(long subtotal,long shipping,long total,List<OrderController.Item> items) {}

    private final ShopMapper db;
    private final CartService carts;
    private final MemberMapper members;
    ShopController(ShopMapper db,CartService carts,MemberMapper members) {
        this.db=db; this.carts=carts; this.members=members;
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<?> failure(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).body(Map.of("message",e.getReason()));
    }

    @GetMapping("/shop/home") @Transactional(readOnly=true)
    @Operation(summary="공개 배너·추천 상품·필터 조회")
    public Home home() {
        var b=db.banner();
        var hero=b.productId()==null?null:db.card(b.productId());
        if (hero==null && b.productId()!=null) b=new Banner("취향 저격 미니 피규어","내 책상에 둘 하나, 친구에게 선물할 하나를 골라보세요.",null);
        return new Home(b,hero,db.featured(),db.categories(),db.series());
    }

    @GetMapping("/shop/products") @Transactional(readOnly=true)
    @Operation(summary="판매 상품 검색·필터·정렬 (페이지당 12개)")
    public Listing products(@RequestParam(defaultValue="") String q,@RequestParam(defaultValue="") String category,
        @RequestParam(defaultValue="") String series,@RequestParam(defaultValue="false") boolean available,
        @RequestParam(defaultValue="new") String sort,@RequestParam(defaultValue="1") int page) {
        if (page<1 || page>1000000 || q.length()>120 || !Set.of("new","cheap","expensive").contains(sort))
            throw error(400,"검색 조건을 확인해 주세요.");
        return new Listing(db.search(q.strip(),category,series,available,sort,(page-1)*12),
            db.count(q.strip(),category,series,available));
    }

    @GetMapping("/shop/products/{id}") @Transactional(readOnly=true)
    @Operation(summary="상품 상세·옵션·관련 상품")
    public Detail detail(@PathVariable long id) {
        Card card=db.card(id);
        if (card==null) throw error(404,"판매 중인 상품이 아니에요.");
        return new Detail(card,db.description(id),db.options(id),db.related(card),db.shipping());
    }

    @GetMapping(value="/shop/products/{id}/image",produces="image/jpeg")
    @Operation(summary="판매 중 상품 이미지")
    ResponseEntity<byte[]> image(@PathVariable long id) {
        var image=db.image(id);
        if (image==null) return ResponseEntity.notFound().build();
        return ResponseEntity.ok().header("Cache-Control","no-store").body(image.bytes());
    }

    @GetMapping("/admin/display") @Operation(summary="관리자 배너·진열 순서 조회")
    @Transactional(readOnly=true)
    public Display display() { return new Display(db.banner(),db.placement()); }

    @PutMapping("/admin/display") @Transactional @Operation(summary="배너 문구와 연결 상품·추천 상품 순서 변경")
    public void displayUpdate(@Valid @RequestBody Display body,@AuthenticationPrincipal Member user) {
        var ids=new LinkedHashSet<>(body.featured());
        if (ids.size()!=body.featured().size()) throw error(400,"추천 상품이 중복됐어요.");
        if (body.banner().productId()!=null) ids.add(body.banner().productId());
        for (long id:ids) if (db.card(id)==null) throw error(409,"판매 중인 상품만 진열할 수 있어요.");
        db.bannerUpdate(body.banner());
        db.clearPlacement();
        int index=0;
        for (long id:body.featured()) db.feature(id,index++);
        members.audit(user.id(),"DISPLAY_UPDATED");
    }

    @GetMapping("/admin/settings") @Operation(summary="배송비 정책 조회")
    Shipping settings() { return db.shipping(); }
    @PutMapping("/admin/settings") @Transactional @Operation(summary="기본 배송비와 무료 배송 기준 변경 (기준 0은 조건부 무료 배송 해제)")
    public void settingsUpdate(@Valid @RequestBody Shipping policy,@AuthenticationPrincipal Member user) {
        db.updateShipping(policy);
        members.audit(user.id(),"SHIPPING_UPDATED");
    }

    @GetMapping("/cart") @Transactional @Operation(summary="현재 장바구니와 최신 가격·재고 조회")
    public Basket basket(@AuthenticationPrincipal Member user,HttpSession session) {
        Long id=carts.current(user,session,false);
        return new Basket(id==null?List.of():db.lines(id),db.shipping());
    }

    private Option check(Pick pick,int quantity) {
        var option=db.option(pick.sku());
        if (option==null || quantity>option.stock()) throw error(409,"판매 상태나 재고가 변경됐어요. 수량을 확인해 주세요.");
        if (pick.price()!=option.price()) throw error(409,"가격이 변경됐어요. 최신 정보를 확인해 주세요.");
        return option;
    }

    @RequestMapping(value="/cart/items",method={RequestMethod.POST,RequestMethod.PUT})
    @Transactional @Operation(summary="옵션 추가(POST 합산) 또는 수량 변경(PUT 대체)")
    public Basket save(@Valid @RequestBody Pick pick,@AuthenticationPrincipal Member user,HttpSession session,
                       jakarta.servlet.http.HttpServletRequest request) {
        long id=carts.current(user,session,true);
        Integer old=db.quantity(id,pick.sku());
        int quantity=pick.quantity();
        if (request.getMethod().equals("POST")) quantity+=old==null?0:old;
        else if (old==null) throw error(409,"장바구니를 다시 확인해 주세요.");
        Option option=check(pick,quantity);
        db.save(id,pick.sku(),quantity,option.price());
        return new Basket(db.lines(id),db.shipping());
    }

    @DeleteMapping("/cart/items/{sku}") @Transactional @Operation(summary="장바구니 옵션 삭제")
    public Basket delete(@PathVariable long sku,@AuthenticationPrincipal Member user,HttpSession session) {
        Long id=carts.current(user,session,false);
        if (id!=null) db.delete(id,sku);
        return basket(user,session);
    }

    @PostMapping("/shop/quote") @Transactional(readOnly=true)
    @Operation(summary="선택 상품·바로 구매 금액 재검증 (주문 및 재고 예약 없음)")
    public Quote quote(@Valid @RequestBody Selection selection) {
        var seen=new HashSet<Long>();
        var items=new ArrayList<OrderController.Item>();
        long total=0;
        for (Pick item:selection.items()) {
            if (!seen.add(item.sku())) throw error(400,"중복된 옵션이에요.");
            var option=check(item,item.quantity());
            total+=(long)option.price()*item.quantity();
            items.add(new OrderController.Item(item.sku(),db.productName(item.sku()),option.label(),option.price(),item.quantity()));
        }
        Shipping policy=db.shipping();
        int fee=policy.freeFrom()>0 && total>=policy.freeFrom()?0:policy.fee();
        return new Quote(total,fee,total+fee,items);
    }
}
