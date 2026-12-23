package com.makerju.makershop;

import java.util.*;
import jakarta.servlet.http.HttpSession;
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
import static com.makerju.makershop.FulfillmentMapper.*;
import static com.makerju.makershop.MemberMapper.Member;

@RestController
@RequestMapping("/api")
record FulfillmentController(FulfillmentService service,FulfillmentMapper db,OrderController orders,
                             TransactionTemplate tx,MemberMapper members) {
    record Parcel(@NotNull @Pattern(regexp="CJ대한통운|우체국택배|한진택배|롯데택배|로젠택배") String carrier,
                  @NotNull @Pattern(regexp="[0-9]{8,20}") String tracking) {}
    record Application(@NotNull @Pattern(regexp="RETURN|EXCHANGE") String kind,@Positive long sku,
                       @Positive int quantity,Long replacement,@NotBlank @Size(max=200) String reason) {}
    record Step(@NotBlank String state,@Valid Parcel parcel,@Min(0) Integer restock,
                @Size(max=200) String note,Long amount) {}
    record Message(@NotBlank @Size(max=1000) String text) {}
    record Result(boolean ok) {}
    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<?> failure(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).body(Map.of("message",e.getReason()));
    }
    @ExceptionHandler(DuplicateKeyException.class)
    ResponseEntity<?> duplicate() {
        return ResponseEntity.status(409).body(Map.of("message","이미 등록한 운송장입니다."));
    }
    @GetMapping("/admin/fulfillment/{queue}") @Operation(summary="배송·교환/반품·문의 업무 목록")
    List<Ticket> list(@PathVariable String queue,@RequestParam(defaultValue="false") boolean all,@RequestParam(defaultValue="false") boolean waiting,
                      @RequestParam(defaultValue="") String q,@RequestParam(defaultValue="1") int page) {
        if (page<1 || page>100000 || q.length()>32) throw error(400,"검색 조건을 확인해 주세요.");
        int offset=(page-1)*20;
        return switch(queue) {
            case "shipments" -> db.shipments(all,waiting,q,offset);
            case "claims" -> db.queue(all,q,offset);
            case "inquiries" -> db.questions(all,q,offset);
            default -> throw error(404,"목록을 찾을 수 없어요.");
        };
    }
    @PostMapping("/admin/orders/{n}/pack") @Operation(summary="상품 준비 시작 · 송장 등록 전까지 취소 가능")
    Result pack(@PathVariable String n,@AuthenticationPrincipal Member user) {
        tx.executeWithoutResult(t->{
            service.paid(n);
            FulfillmentService.require(db.shipment(n)==null && db.pack(n)==1);
            members.audit(user.id(),"ORDER_PACKING");
            db.notifyOrder(n,"상품을 준비 중입니다.");
        });
        return new Result(true);
    }
    @PostMapping("/admin/orders/{n}/ship") @Operation(summary="결제 완료 주문 발송 · 택배사와 운송장 등록")
    Result ship(@PathVariable String n,@Valid @RequestBody Parcel body,@AuthenticationPrincipal Member user) {
        service.ship(n,body,user.id()); return new Result(true);
    }
    @PostMapping("/admin/orders/{n}/delivered") @Operation(summary="관리자 배송 완료 확인")
    Result delivered(@PathVariable String n,@AuthenticationPrincipal Member user) {
        service.delivered(n,user.id()); return new Result(true);
    }
    @PostMapping("/shop/orders/{n}/received") @Operation(summary="구매자 수령 확인")
    Result receive(@PathVariable String n,@AuthenticationPrincipal Member user,HttpSession session) {
        orders.authorize(user,session,n); service.delivered(n,null); return new Result(true);
    }
    @PostMapping("/shop/orders/{n}/claims") @Operation(summary="품목별 부분 반품 또는 동일가 옵션 교환 신청")
    Claim apply(@PathVariable String n,@Valid @RequestBody Application body,@AuthenticationPrincipal Member user,HttpSession session) {
        orders.authorize(user,session,n); return service.request(n,body);
    }
    @PostMapping("/shop/orders/{n}/claims/{id}/withdraw") @Operation(summary="회수 전 신청 철회 및 교환 재고 해제")
    Claim withdraw(@PathVariable String n,@PathVariable String id,@AuthenticationPrincipal Member user,HttpSession session) {
        orders.authorize(user,session,n);
        return service.process(n,id,new Step("WITHDRAWN",null,null,null,null),null);
    }
    @PostMapping("/admin/orders/{n}/claims/{id}") @Operation(summary="반려·회수·검수·재발송·교환 완료·반품 환불 및 대사")
    Claim process(@PathVariable String n,@PathVariable String id,@Valid @RequestBody Step step,@AuthenticationPrincipal Member user) {
        if (step.state().equals("WITHDRAWN")) throw error(400,"신청자만 철회할 수 있습니다.");
        return step.state().equals("RECHECK")?service.retry(n,id,user.id()):service.process(n,id,step,user.id());
    }
    @PostMapping("/shop/orders/{n}/inquiries") @Operation(summary="본인 주문 비공개 문의 등록")
    Result ask(@PathVariable String n,@Valid @RequestBody Message body,@AuthenticationPrincipal Member user,HttpSession session) {
        orders.authorize(user,session,n);
        db.ask(FulfillmentService.uuid(),n,body.text().strip()); return new Result(true);
    }
    @PostMapping("/admin/orders/{n}/inquiries/{id}") @Operation(summary="주문 문의 답변 및 고객 알림")
    Result answer(@PathVariable String n,@PathVariable String id,@Valid @RequestBody Message body,@AuthenticationPrincipal Member user) {
        tx.executeWithoutResult(t->{
            FulfillmentService.require(db.answer(n,id,body.text().strip(),user.id())==1);
            members.audit(user.id(),"INQUIRY_ANSWERED");
            db.notifyOrder(n,"주문 문의에 답변이 등록되었습니다.");
        });
        return new Result(true);
    }
}
