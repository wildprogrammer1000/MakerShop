package com.makerju.makershop;

import java.util.*;
import com.makerju.makershop.ShopController.Pick;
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
import static com.makerju.makershop.ChallengeService.Purpose.GUEST_ORDER;
import static com.makerju.makershop.MemberMapper.Member;

@RestController
@RequestMapping("/api")
class OrderController {
    record Destination(@NotBlank @Size(max=40) String recipient,
        @NotNull @Pattern(regexp="[0-9]{9,11}") String phone,
        @NotNull @Pattern(regexp="[0-9]{5}") String postcode,
        @NotBlank @Size(max=180) String street,@NotNull @Size(max=120) String detail) {}
    record Saved(long id,String recipient,String phone,String postcode,String street,String detail,boolean primary) {}
    record AddressEdit(@NotNull @Valid Destination address,boolean primary) {}
    record Checkout(@NotEmpty @Size(max=100) List<@NotNull @Valid Pick> items,
        @NotNull @Min(0) @Max(1000000) Integer shipping,@NotBlank @Size(max=40) String buyer,
        @NotNull @Valid AccountController.Address contact,@NotNull @Valid Destination address,
        @NotNull @Size(max=200) String note,BenefitService.Use benefits) {
        Checkout(List<Pick> items,Integer shipping,String buyer,AccountController.Address contact,Destination address,String note) {
            this(items,shipping,buyer,contact,address,note,null);
        }
    }
    record Item(long sku,String name,String label,int price,int quantity) {}
    record Summary(String number,String buyer,String status,long total,String created,String expires,String deliveryStage) {}
    record Delivery(String email,String recipient,String phone,String postcode,String street,String detail,
        String note,long subtotal,int shipping,long discount,long points) {}
    record OrderView(Summary order,Delivery delivery,List<Item> items,PaymentMapper.Payment payment,String paymentMode,
                     boolean packing,FulfillmentMapper.Shipment shipment,List<FulfillmentMapper.Claim> claims,
                     List<FulfillmentMapper.Option> options,List<FulfillmentMapper.Inquiry> inquiries,Map<String,BenefitService.Split> refunds) {}
    record Lookup(@NotNull @Pattern(regexp="[a-f0-9]{32}") String number,@NotNull @Valid AccountController.Address contact) {}
    record Verification(@NotNull @Valid Lookup lookup,@NotNull @Pattern(regexp="[0-9]{8}") String code) {}
    private record Grant(String number,long until) {}

    private final OrderMapper db;
    private final OrderService service;
    private final ChallengeService challenges;
    private final PaymentMapper payments;
    private final TestGateway gateway;
    private final FulfillmentMapper fulfillment;
    private final BenefitService benefits;
    OrderController(BenefitService benefits,FulfillmentMapper fulfillment,OrderMapper db,OrderService service,ChallengeService challenges,PaymentMapper payments,TestGateway gateway) {
        this.benefits=benefits;
        this.fulfillment=fulfillment;
        this.payments=payments;
        this.gateway=gateway;
        this.db=db;
        this.service=service;
        this.challenges=challenges;
    }
    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<?> failure(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).body(Map.of("message",e.getReason()));
    }
    @ExceptionHandler(ChallengeService.Limited.class)
    ResponseEntity<?> limited(ChallengeService.Limited e) {
        return ResponseEntity.status(429).header("Retry-After",Long.toString(e.seconds))
            .body(Map.of("message",e.getMessage()+" "+e.seconds+"초 후 다시 시도해 주세요."));
    }

    @GetMapping("/me/addresses") @Operation(summary="내 배송지 목록 · 기본 배송지 우선")
    List<Saved> addresses(@AuthenticationPrincipal Member user) { return db.addresses(user.id()); }

    @PostMapping("/me/addresses") @Transactional @Operation(summary="배송지 등록 · 첫 배송지는 기본으로 지정")
    public List<Saved> add(@AuthenticationPrincipal Member user,@RequestBody @Valid AddressEdit body) {
        long owner=user.id();
        db.lockOwner(owner);
        var list=db.addresses(owner);
        if (list.size()>=30) throw error(409,"배송지는 30개까지 저장할 수 있어요.");
        if (body.primary()) db.choose(owner,0);
        db.add(owner,body.address(),body.primary() || list.isEmpty());
        return db.addresses(owner);
    }

    @PutMapping("/me/addresses/{id}") @Transactional @Operation(summary="내 배송지 수정 및 기본 배송지 지정")
    public List<Saved> edit(@AuthenticationPrincipal Member user,@PathVariable long id,@RequestBody @Valid AddressEdit body) {
        long owner=user.id();
        db.lockOwner(owner);
        var saved=db.addresses(owner).stream().filter(a->a.id()==id).findFirst()
            .orElseThrow(()->error(404,"배송지를 찾을 수 없어요."));
        if (body.primary()) db.choose(owner,0);
        db.edit(owner,id,body.address(),body.primary() || saved.primary());
        return db.addresses(owner);
    }

    @DeleteMapping("/me/addresses/{id}") @Transactional @Operation(summary="배송지 삭제 · 남은 기본 배송지 자동 지정")
    public List<Saved> delete(@AuthenticationPrincipal Member user,@PathVariable long id) {
        long owner=user.id();
        db.lockOwner(owner);
        if (db.delete(owner,id)!=1) throw error(404,"배송지를 찾을 수 없어요.");
        var list=db.addresses(owner);
        if (!list.isEmpty() && !list.getFirst().primary()) db.choose(owner,list.getFirst().id());
        return db.addresses(owner);
    }

    @PostMapping("/shop/orders") @Operation(summary="주문 제출 · 동일 키와 본문은 기존 주문 반환 · 15분 재고 예약")
    public Map<String,String> create(@AuthenticationPrincipal Member user,HttpSession session,
            @RequestHeader("Idempotency-Key") UUID key,@Valid @RequestBody Checkout body) {
        String scope;
        if (user==null) {
            synchronized(session) {
                if (session.getAttribute("orderScope")==null) session.setAttribute("orderScope","g:"+UUID.randomUUID());
                scope=(String)session.getAttribute("orderScope");
            }
        } else {
            scope="m:"+user.id();
            if (!user.email().equalsIgnoreCase(body.contact().email())) throw error(400,"회원 이메일을 확인해 주세요.");
        }
        String number=service.create(user==null?null:user.id(),scope,key,body,body.contact().email());
        if (user==null) grant(session,number);
        return Map.of("number",number);
    }

    private void grant(HttpSession session,String number) {
        session.setAttribute("guestGrant",new Grant(number,System.currentTimeMillis()+600000));
    }

    @PostMapping("/shop/guest/code") @Operation(summary="비회원 주문번호와 이메일 일치 시 인증번호 발송")
    Map<String,Boolean> code(@Valid @RequestBody Lookup body,HttpSession session) {
        String email=body.contact().email();
        challenges.issue(session,email,GUEST_ORDER,null,db.guest(body.number(),email));
        session.setAttribute("verificationNumber",body.number());
        return Map.of("requested",true);
    }
    @PostMapping("/shop/guest/verify") @Operation(summary="이메일 인증 후 해당 비회원 주문만 10분간 조회 허용")
    Map<String,String> verify(@Valid @RequestBody Verification body,HttpSession session) {
        String number=body.lookup().number(), email=body.lookup().contact().email();
        challenges.consume(session,email,GUEST_ORDER,body.code(),null);
        if (!number.equals(session.getAttribute("verificationNumber")) || !db.guest(number,email))
            throw error(400,"주문 정보를 확인해 주세요.");
        grant(session,number);
        return Map.of("number",number);
    }

    private int offset(int page) {
        if (page<1 || page>1000000) throw error(400,"잘못된 페이지예요.");
        return (page-1)*20;
    }

    @GetMapping("/me/orders") @Operation(summary="본인 주문 목록 · 페이지당 20건 + 다음 페이지 확인용 1건")
    List<Summary> mine(@AuthenticationPrincipal Member user,@RequestParam(defaultValue="1") int page) {
        return db.mine(user.id(),offset(page));
    }
    @GetMapping("/admin/orders") @Operation(summary="주문번호·주문자·상태 검색 · 20건 + 다음 페이지 확인용 1건")
    List<Summary> search(@RequestParam(defaultValue="") String q,@RequestParam(defaultValue="") String status,
                         @RequestParam(defaultValue="1") int page) {
        if (q.length()>80 || !Set.of("","PENDING","EXPIRED","VERIFYING","PAID","FAILED","REFUNDING","CANCELED").contains(status)) throw error(400,"검색 조건을 확인해 주세요.");
        return db.search(q.strip(),status,offset(page));
    }
    @GetMapping("/shop/orders/{number}") @Transactional(readOnly=true) @Operation(summary="내 주문 또는 세션에서 인증한 비회원 주문 상세")
    public OrderView detail(@AuthenticationPrincipal Member user,HttpSession session,@PathVariable String number) {
        authorize(user,session,number);
        return view(number);
    }
    void authorize(Member user,HttpSession session,String number) {
        boolean guest=session.getAttribute("guestGrant") instanceof Grant g &&
            g.number().equals(number) && g.until()>System.currentTimeMillis();
        if (!guest && (user==null || !db.owns(number,user.id()))) throw error(404,"주문을 찾을 수 없어요. 로그인 또는 비회원 인증을 확인해 주세요.");
    }
    @GetMapping("/admin/orders/{number}") @Transactional(readOnly=true) @Operation(summary="관리자 주문 상세 · 예약 및 만료 시각")
    public OrderView admin(@PathVariable String number) { return view(number); }
    private OrderView view(String number) {
        var order=db.summary(number);
        if (order==null) throw error(404,"주문을 찾을 수 없어요.");
        var claims=fulfillment.claims(number);
        var refunds=new HashMap<String,BenefitService.Split>();
        for(var c:claims) if(c.kind().equals("RETURN") && c.state().equals("INSPECTED")) refunds.put(c.id(),benefits.quote(number,c));
        return new OrderView(order,db.delivery(number),db.items(number),payments.latest(number),gateway.mode,
            "PACKING".equals(order.deliveryStage()),fulfillment.shipment(number),claims,fulfillment.options(number),fulfillment.inquiries(number),refunds);
    }
}
