package com.makerju.makershop;

import java.time.LocalDate;
import java.util.*;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import io.swagger.v3.oas.annotations.Operation;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static com.makerju.makershop.AccountController.error;
import static com.makerju.makershop.PaymentMapper.*;
import static com.makerju.makershop.MemberMapper.Member;

@RestController
@RequestMapping("/api")
class PaymentController {
    record Approval(@NotNull @Pattern(regexp="[a-f0-9]{32}") String orderId,
                    @NotNull @Pattern(regexp="[a-zA-Z0-9_=-]{1,200}") String paymentKey,@Positive long amount) {}
    record Cancellation(@NotBlank @Size(max=160) String reason) {}
    record Window(Payment payment,String clientKey) {}
    record History(Payment payment,List<Event> events,Refund refund,boolean shipped,long returned) {}
    record Hook(String eventType,HookData data) {}
    record HookData(String orderId,String paymentKey,String status) {}

    private final PaymentMapper db;
    private final PaymentService service;
    private final OrderController orders;
    private final TestGateway pg;
    private final FulfillmentMapper fulfillment;
    private final FulfillmentService returns;
    PaymentController(FulfillmentService returns,FulfillmentMapper fulfillment,PaymentMapper db,PaymentService service,OrderController orders,TestGateway pg) {
        this.returns=returns;
        this.fulfillment=fulfillment;
        this.db=db; this.service=service; this.orders=orders; this.pg=pg;
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<?> failure(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).body(Map.of("message",e.getReason()));
    }
    private Payment find(String id) {
        var p=db.get(id);
        if (p==null) throw error(404,"결제 정보를 찾을 수 없어요.");
        return p;
    }
    private Payment own(String id,Member user,HttpSession session) {
        var p=find(id);
        orders.authorize(user,session,p.number());
        return p;
    }

    @PostMapping("/shop/orders/{number}/payment") @Operation(summary="테스트 결제창 준비 · 서버 주문 금액과 시도 번호")
    Window start(@PathVariable String number,@AuthenticationPrincipal Member user,HttpSession session) {
        orders.authorize(user,session,number);
        return new Window(service.prepare(number),pg.clientKey);
    }
    @PostMapping("/shop/payments/confirm") @Operation(summary="금액과 소유권 검증 후 결제 승인 · 동일 승인 재호출 방지")
    Payment approve(@Valid @RequestBody Approval body,@AuthenticationPrincipal Member user,HttpSession session) {
        return service.approve(own(body.orderId(),user,session),body.paymentKey(),body.amount());
    }
    @PostMapping("/shop/payments/{id}/abandon") @Operation(summary="승인 요청 전 인증 이탈 · 예약 기한 내 재시도 가능")
    Payment abandon(@PathVariable String id,@AuthenticationPrincipal Member user,HttpSession session) {
        service.abandon(own(id,user,session));
        return find(id);
    }
    @PostMapping("/shop/payments/{id}/cancel") @Operation(summary="본인 배송 전 주문 전액 취소")
    Payment cancel(@PathVariable String id,@Valid @RequestBody Cancellation body,@AuthenticationPrincipal Member user,HttpSession session) {
        return service.cancel(own(id,user,session),user==null?null:user.id(),body.reason().strip(),false);
    }
    @PostMapping("/admin/payments/{id}/cancel") @Operation(summary="관리자 전액 취소 및 사유 기록")
    Payment cancelAdmin(@PathVariable String id,@Valid @RequestBody Cancellation body,@AuthenticationPrincipal Member user) {
        return service.cancel(find(id),user.id(),body.reason().strip(),true);
    }
    @GetMapping("/admin/payments") @Operation(summary="결제·대사 목록 · 결제번호, 주문번호, 기간(한국 시간), 상태, 확인 필요 필터")
    List<Payment> list(@RequestParam(defaultValue="") String q,@RequestParam(defaultValue="") String status,
            @RequestParam(defaultValue="false") boolean review,@RequestParam(defaultValue="1") int page,
            @RequestParam(defaultValue="2000-01-01") LocalDate start,@RequestParam(defaultValue="2099-12-31") LocalDate end) {
        if (page<1 || page>1000000 || q.length()>200 || status.length()>24 || end.isBefore(start))
            throw error(400,"검색 조건을 확인해 주세요.");
        return db.search(q.strip(),status,review,start.atStartOfDay().minusHours(9).toString(),
            end.plusDays(1).atStartOfDay().minusHours(9).toString(),(page-1)*20);
    }
    @GetMapping("/admin/payments/{id}") @Operation(summary="결제 상세, 검증한 이벤트 및 전액 취소 기록")
    History history(@PathVariable String id) { var p=find(id);
        return new History(p,db.events(id),db.refundInfo(id),fulfillment.shipment(p.number())!=null,
            p.status().equals("DONE")?fulfillment.claims(p.number()).stream().filter(c->c.state().equals("REFUNDED")).mapToLong(FulfillmentMapper.Claim::amount).sum():0); }
    @PostMapping("/admin/payments/{id}/reconcile") @Operation(summary="PG 거래 재조회 · 취소 미완료 시 동일 멱등 키로 취소 재시도")
    Payment check(@PathVariable String id) { return service.reconcile(find(id),"MANUAL"); }

    @PostMapping("/shop/payments/webhook") @Operation(summary="결제 상태 변경 알림 · 본문을 신뢰하지 않고 PG API 재조회")
    ResponseEntity<Void> webhook(@RequestBody Hook hook) {
        var d=hook.data();
        if ("PAYMENT_STATUS_CHANGED".equals(hook.eventType()) && d!=null && d.orderId()!=null && d.orderId().matches("[a-f0-9]{32}")) {
            var p=db.get(d.orderId());
            if (p!=null && p.pgKey()!=null && p.pgKey().equals(d.paymentKey()) && !p.status().equals(d.status())) {
                if (p.status().equals("DONE") && fulfillment.shipment(p.number())!=null) {
                    returns.checkRefund(p.number());
                    return ResponseEntity.ok().build();
                }
                var updated=service.reconcile(p,"WEBHOOK");
                if (updated.status().equals("DONE") && "CANCELED".equals(d.status()))
                    return ResponseEntity.status(503).build();
            }
        }
        return ResponseEntity.ok().build();
    }
}
