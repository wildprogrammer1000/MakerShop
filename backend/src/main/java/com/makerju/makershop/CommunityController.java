package com.makerju.makershop;

import java.time.*;
import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import io.swagger.v3.oas.annotations.Operation;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static com.makerju.makershop.AccountController.error;
import static com.makerju.makershop.CommunityMapper.*;
import static com.makerju.makershop.MemberMapper.Member;

@RestController
@RequestMapping("/api")
record CommunityController(CommunityMapper db,BenefitService benefits,BenefitMapper ledger,MemberMapper members,
                           ProductImages images,TransactionTemplate tx) {
    record Result(boolean ok) {}
    record Toggle(@NotNull Boolean value) {}
    record Write(String number,Long sku,@Min(1) @Max(5) int stars,@NotBlank @Size(max=1000) String body,
                 @Size(max=700000) String photo,Boolean clear) {}
    record Article(@NotNull @Pattern(regexp="NOTICE|FAQ") String kind,@NotBlank @Size(max=120) String title,
                   @NotBlank @Size(max=5000) String body,boolean published) {}
    record Campaign(@NotBlank @Size(max=80) String title,@Positive @Max(100000000) int amount,
                    @Min(0) @Max(100000000) int minimum,@NotNull LocalDate expires) {}
    record Points(@NotNull UUID key,@Min(-10000000) @Max(10000000) long delta,@NotBlank @Size(max=100) String reason) {}
    record Reviews(List<Purchase> eligible,List<Review> reviews) {}
    static final Result OK=new Result(true);
    static int offset(int page) {
        if(page<1||page>100000) throw error(400,"페이지를 확인해 주세요.");
        return (page-1)*20;
    }
    static long member(Member m) {
        if(!m.role().equals("MEMBER")) throw error(403,"회원 전용입니다.");
        return m.id();
    }
    static void check(int rows) { if(rows==0) throw error(409,"처리할 항목이 없거나 상태가 바뀌었어요."); }
    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<?> failure(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).body(Map.of("message",e.getReason()));
    }
    @ExceptionHandler(DuplicateKeyException.class)
    ResponseEntity<?> duplicate() {return ResponseEntity.status(409).body(Map.of("message","이미 처리한 요청입니다."));}
    @GetMapping("/me/wishlist") @Operation(summary="내 찜 목록")
    List<Wish> wishes(@AuthenticationPrincipal Member m){return db.wishes(member(m));}
    @PutMapping("/me/wishlist/{id}") @Operation(summary="판매 중인 상품 찜")
    Result wish(@AuthenticationPrincipal Member m,@PathVariable long id){check(db.wish(member(m),id));return OK;}
    @DeleteMapping("/me/wishlist/{id}") @Operation(summary="찜 해제")
    Result remove(@AuthenticationPrincipal Member m,@PathVariable long id){db.remove(member(m),id);return OK;}
    @GetMapping("/shop/products/{id}/reviews") @Operation(summary="공개 구매 인증 리뷰")
    List<Review> visible(@PathVariable long id){return db.visible(id);}
    @GetMapping("/me/reviews") @Operation(summary="리뷰 작성 가능한 구매 내역과 내 리뷰")
    Reviews mine(@AuthenticationPrincipal Member m){return new Reviews(db.eligible(member(m)),db.mine(m.id()));}
    private String photo(Write w) {return w.photo()==null?null:images.review(CatalogController.jpeg(w.photo()));}
    @PostMapping("/me/reviews") @Operation(summary="수령한 주문 옵션별 구매 인증 리뷰 작성")
    Result add(@AuthenticationPrincipal Member m,@Valid @RequestBody Write w) {
        long owner=member(m);
        if(w.sku()==null || db.eligible(owner).stream().noneMatch(i->i.sku()==w.sku()&&i.number().equals(w.number())))
            throw error(409,"수령한 주문당 옵션별 한 번만 작성할 수 있습니다.");
        check(db.review(owner,w.number(),w.sku(),w.stars(),w.body().strip(),photo(w)));return OK;
    }
    @PutMapping("/me/reviews/{id}") @Operation(summary="내 리뷰 수정")
    Result edit(@AuthenticationPrincipal Member m,@PathVariable long id,@Valid @RequestBody Write w) {
        long owner=member(m);
        if(db.mine(owner).stream().noneMatch(r->r.id()==id)) throw error(404,"리뷰를 찾을 수 없습니다.");
        check(db.edit(owner,id,w.stars(),w.body().strip(),photo(w),Boolean.TRUE.equals(w.clear())));return OK;
    }
    @DeleteMapping("/me/reviews/{id}") @Operation(summary="내 리뷰 삭제")
    Result delete(@AuthenticationPrincipal Member m,@PathVariable long id){check(db.delete(member(m),id));return OK;}
    @GetMapping("/admin/reviews") @Operation(summary="숨김 포함 리뷰 관리")
    List<Review> reviews(@RequestParam(defaultValue="1") int page){return db.moderation(offset(page));}
    @PutMapping("/admin/reviews/{id}") @Operation(summary="리뷰 숨김 또는 공개")
    Result hide(@AuthenticationPrincipal Member m,@PathVariable long id,@Valid @RequestBody Toggle t){
        return audit(m,"REVIEW_MODERATED",()->check(db.hide(id,t.value())));
    }
    @GetMapping("/shop/content") @Operation(summary="공개 공지·FAQ")
    List<Post> content(){return db.content(false);}
    @GetMapping("/admin/content") @Operation(summary="공지·FAQ 관리")
    List<Post> posts(){return db.content(true);}
    @PostMapping("/admin/content") @Operation(summary="공지·FAQ 등록")
    Result publish(@AuthenticationPrincipal Member m,@Valid @RequestBody Article a){return audit(m,"POST_CREATED",()->db.publish(a));}
    @PutMapping("/admin/content/{id}") @Operation(summary="공지·FAQ 수정 및 공개 설정")
    Result revise(@AuthenticationPrincipal Member m,@PathVariable long id,@Valid @RequestBody Article a){return audit(m,"POST_UPDATED",()->check(db.revise(id,a)));}
    @DeleteMapping("/admin/content/{id}") @Operation(summary="공지·FAQ 삭제")
    Result erase(@AuthenticationPrincipal Member m,@PathVariable long id){return audit(m,"POST_DELETED",()->check(db.erase(id)));}
    @GetMapping("/admin/members") @Operation(summary="회원 검색 및 주문·잔액 현황")
    List<Customer> users(@RequestParam(defaultValue="") String q,@RequestParam(defaultValue="1") int page){
        if(q.length()>254) throw error(400,"검색어를 확인해 주세요.");
        return db.customers(q.strip(),offset(page));
    }
    @PutMapping("/admin/members/{id}") @Operation(summary="회원 이용 정지·해제 및 기존 로그인 만료")
    Result suspend(@AuthenticationPrincipal Member m,@PathVariable long id,@Valid @RequestBody Toggle t){
        return audit(m,t.value()?"MEMBER_SUSPENDED":"MEMBER_ENABLED",()->check(db.suspend(id,t.value())));
    }
    @GetMapping("/me/benefits") @Operation(summary="내 쿠폰·적립금 잔액과 최근 원장")
    BenefitService.Wallet wallet(@AuthenticationPrincipal Member m){return benefits.wallet(member(m));}
    @GetMapping("/admin/members/{id}/benefits") @Operation(summary="회원별 혜택 내역")
    BenefitService.Wallet wallet(@PathVariable long id){return benefits.wallet(id);}
    @GetMapping("/admin/promotions") @Operation(summary="쿠폰 발급 및 사용 현황")
    List<BenefitMapper.Coupon> campaigns(){return ledger.campaigns();}
    @PostMapping("/admin/promotions") @Operation(summary="정액 할인 쿠폰 생성")
    Result campaign(@AuthenticationPrincipal Member m,@Valid @RequestBody Campaign c){
        if(c.expires().isBefore(LocalDate.now(ZoneId.of("Asia/Seoul")))) throw error(400,"만료일을 확인해 주세요.");
        return audit(m,"COUPON_CREATED",()->ledger.campaign(c.title().strip(),c.amount(),c.minimum(),c.expires().toString()));
    }
    @PostMapping("/admin/promotions/{id}/issue/{owner}") @Operation(summary="회원당 1회 쿠폰 지급")
    Result issue(@AuthenticationPrincipal Member m,@PathVariable long id,@PathVariable long owner){
        return audit(m,"COUPON_ISSUED",()->check(ledger.issue(id,owner)));
    }
    @PostMapping("/admin/members/{id}/points") @Operation(summary="사유 및 요청 키로 적립금 지급·차감")
    Result adjust(@AuthenticationPrincipal Member m,@PathVariable long id,@Valid @RequestBody Points p){
        return audit(m,"POINTS_ADJUSTED",()->{
            long balance=benefits.lock(id);
            if(!members.byId(id).role().equals("MEMBER")||p.delta()==0||(p.delta()<0 && balance+p.delta()<0))
                throw error(409,"회원과 차감 가능 잔액을 확인해 주세요.");
            ledger.post(id,p.delta(),p.reason().strip(),"manual:"+p.key());
        });
    }
    private Result audit(Member m,String action,Runnable run){
        tx.executeWithoutResult(t->{run.run();members.audit(m.id(),action);});return OK;
    }
}
