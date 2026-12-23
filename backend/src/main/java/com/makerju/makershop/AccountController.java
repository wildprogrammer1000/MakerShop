package com.makerju.makershop;

import java.nio.charset.StandardCharsets;
import java.util.*;
import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import io.swagger.v3.oas.annotations.Operation;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatusCode;
import static com.makerju.makershop.ChallengeService.Purpose.*;
import static com.makerju.makershop.MemberMapper.Member;

@RestController
@RequestMapping("/api")
class AccountController {
    record Address(@NotBlank @Email @Size(max=254) @Pattern(regexp="[!-~]+") String email) {
        public String email() { return email.toLowerCase(Locale.ROOT); }
    }
    record Login(@NotNull @Valid Address account, @NotBlank @Size(max=72) String password) {}
    record Code(@NotNull @Valid Address account, @NotNull @Pattern(regexp="[0-9]{8}") String code) {}
    record Registration(@NotNull @Valid Code proof, @NotBlank @Size(max=40) String nickname,
                        @NotBlank String password, @AssertTrue boolean terms, @AssertTrue boolean privacy) {}
    record Reset(@NotNull @Valid Code proof, @NotBlank String password) {}
    record Profile(@NotBlank @Size(max=40) String nickname) {}
    record Secret(@NotBlank @Size(max=72) String password) {}
    record Change(@NotBlank @Size(max=72) String current, @NotBlank String password) {}
    record Account(String email, String nickname, String role) {}
    record SessionInfo(String csrf, Account user) {}
    record Dashboard(long members,long pendingPayments,long unshipped,long openClaims,long unanswered) {}

    private final MemberMapper db;
    private final CartService carts;
    private final BCryptPasswordEncoder encoder;
    private final ChallengeService challenges;
    private final String admin;
    private final String dummy;

    AccountController(MemberMapper db, CartService carts, BCryptPasswordEncoder encoder, ChallengeService challenges,
                      @Value("${makershop.admin-email}") String admin) {
        this.db = db;
        this.carts = carts;
        this.encoder = encoder;
        this.challenges = challenges;
        this.admin = admin;
        this.dummy = encoder.encode(UUID.randomUUID().toString());
    }

    static ResponseStatusException error(int status, String message) {
        return new ResponseStatusException(HttpStatusCode.valueOf(status), message);
    }

    @ExceptionHandler(ChallengeService.Limited.class)
    ResponseEntity<Map<String,Object>> limited(ChallengeService.Limited e) {
        return ResponseEntity.status(429).header("Retry-After",Long.toString(e.seconds))
            .body(Map.of("message",e.getMessage(),"retryAfter",e.seconds));
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String,String>> failure(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).body(Map.of("message", Objects.requireNonNull(e.getReason())));
    }

    @ExceptionHandler({org.springframework.web.bind.MethodArgumentNotValidException.class,
            org.springframework.http.converter.HttpMessageNotReadableException.class})
    ResponseEntity<Map<String,String>> invalidInput() {
        return ResponseEntity.badRequest().body(Map.of("message","필수 항목과 입력 형식을 확인해 주세요."));
    }

    void validatePassword(String password) {
        if (password.codePointCount(0, password.length()) < 8 || password.getBytes(StandardCharsets.UTF_8).length > 72)
            throw error(400,"비밀번호는 8자 이상, UTF-8 기준 72바이트 이하로 입력해 주세요.");
    }

    private boolean matches(String raw, String hash) {
        return raw.getBytes(StandardCharsets.UTF_8).length <= 72 && encoder.matches(raw, hash);
    }

    private Account view(Member user) {
        return user == null ? null : new Account(user.email(), user.nickname(), user.role());
    }

    Account start(HttpServletRequest req, Member user) {
        if(user.suspended()) throw error(403,"이용이 정지된 계정입니다.");
        carts.merge(req.getSession(),user);
        req.getSession().invalidate();
        req.getSession(true).setAttribute(SecurityConfig.KEY, new SecurityConfig.Identity(user.id(),user.version()));
        db.audit(user.id(), user.role()+"_LOGIN");
        return view(user);
    }

    @GetMapping("/auth/session")
    @Operation(summary="현재 로그인 상태와 CSRF 토큰 조회",description="변경 요청은 X-CSRF-TOKEN 헤더로 전송합니다. 로그인·로그아웃 후 다시 조회하세요.")
    SessionInfo session(@AuthenticationPrincipal Member user, @io.swagger.v3.oas.annotations.Parameter(hidden=true) CsrfToken csrf) {
        return new SessionInfo(csrf.getToken(), view(user));
    }

    @PostMapping("/auth/signup/code")
    @Operation(summary="가입 인증번호 요청")
    void signupCode(@Valid @RequestBody Address body, HttpSession session) {
        String email = body.email();
        challenges.issue(session,email,SIGNUP,null,!email.equalsIgnoreCase(admin) && db.byEmail(email)==null);
    }

    @PostMapping("/auth/signup")
    @Operation(summary="이메일 인증 및 필수 약관 동의 후 가입")
    @org.springframework.transaction.annotation.Transactional
    public Account signup(@Valid @RequestBody Registration body, HttpServletRequest req) {
        var proof = body.proof();
        String email = proof.account().email();
        validatePassword(body.password());
        challenges.consume(req.getSession(),email,SIGNUP,proof.code(),null);
        if (email.equalsIgnoreCase(admin)) throw error(400,"가입할 수 없는 주소입니다.");
        try { db.signup(email,encoder.encode(body.password()),body.nickname().strip()); }
        catch (DuplicateKeyException e) { throw error(409,"이미 가입된 계정입니다."); }
        return start(req,db.byEmail(email));
    }

    private Member authenticate(Login body, boolean operator) {
        String email = body.account().email();
        challenges.limit("login:" + email, 10, 300);
        Member user = db.byEmail(email);
        if (!matches(body.password(), user == null ? dummy : user.hash()) || user == null
                || operator != "ADMIN".equals(user.role())) {
            if (operator) db.audit(null, "ADMIN_LOGIN_FAILED");
            throw error(401,"이메일 또는 비밀번호를 확인해 주세요.");
        }
        return user;
    }

    @PostMapping("/auth/login")
    @Operation(summary="회원 로그인")
    Account login(@Valid @RequestBody Login body, HttpServletRequest req) {
        return start(req, authenticate(body,false));
    }

    @PostMapping("/auth/admin/code")
    @Operation(summary="관리자 비밀번호 확인 및 추가 인증 요청")
    void adminCode(@Valid @RequestBody Login body, HttpSession session) {
        var user = authenticate(body,true);
        challenges.issue(session,user.email(),ADMIN,user,true);
        db.audit(user.id(),"ADMIN_CODE_SENT");
    }

    @PostMapping("/auth/admin/verify")
    @Operation(summary="관리자 일회용 인증번호 검증")
    Account adminVerify(@Valid @RequestBody Code body, HttpServletRequest req) {
        String email = body.account().email();
        Member user = db.byEmail(email);
        try { challenges.consume(req.getSession(),email,ADMIN,body.code(),user); }
        catch (ResponseStatusException e) { db.audit(null,"ADMIN_CODE_FAILED"); throw e; }
        if (user == null || !"ADMIN".equals(user.role())) throw error(403,"접근할 수 없습니다.");
        db.verify(user.id());
        return start(req,user);
    }

    @PostMapping("/auth/reset/code")
    @Operation(summary="회원 비밀번호 재설정 인증번호 요청")
    void resetCode(@Valid @RequestBody Address body, HttpSession session) {
        var user = db.byEmail(body.email());
        challenges.issue(session,body.email(),RESET,user,user != null && "MEMBER".equals(user.role()));
    }

    @PostMapping("/auth/reset")
    @Operation(summary="회원 비밀번호 재설정 및 기존 세션 무효화")
    void reset(@Valid @RequestBody Reset body, HttpSession session) {
        validatePassword(body.password());
        var proof = body.proof();
        String email = proof.account().email();
        Member user = db.byEmail(email);
        challenges.consume(session,email,RESET,proof.code(),user);
        if (user==null || !"MEMBER".equals(user.role())) throw error(400,"재설정할 수 없습니다.");
        replacePassword(user,body.password());
        session.invalidate();
    }

    private void replacePassword(Member user, String password) {
        if (db.password(user.id(),user.version(),encoder.encode(password)) != 1)
            throw error(409,"계정 상태가 바뀌었습니다. 다시 로그인해 주세요.");
        db.audit(user.id(),"PASSWORD_CHANGED");
    }

    @PostMapping("/auth/logout")
    @Operation(summary="현재 세션 종료")
    void logout(@AuthenticationPrincipal Member user, HttpSession session) {
        session.invalidate();
        if (user != null) db.audit(user.id(),user.role()+"_LOGOUT");
    }

    @PatchMapping("/me")
    @Operation(summary="내 닉네임 변경")
    Account edit(@AuthenticationPrincipal Member user, @Valid @RequestBody Profile body) {
        if (db.nickname(user.id(),user.version(),body.nickname().strip()) != 1) throw error(409,"재로그인해 주세요.");
        db.audit(user.id(),"PROFILE_CHANGED");
        return view(db.byId(user.id()));
    }

    private void confirm(Member user, String password) {
        challenges.limit("confirm:"+user.id(),8,300);
        if (!matches(password,user.hash())) throw error(400,"현재 비밀번호를 확인해 주세요.");
    }

    @PostMapping("/me/password")
    @Operation(summary="현재 비밀번호 확인 후 변경 및 전체 세션 종료")
    void change(@AuthenticationPrincipal Member user, @Valid @RequestBody Change body, HttpSession session) {
        confirm(user,body.current());
        validatePassword(body.password());
        replacePassword(user,body.password());
        session.invalidate();
    }

    @DeleteMapping("/me")
    @Operation(summary="회원 탈퇴 및 계정 삭제")
    void withdraw(@AuthenticationPrincipal Member user, @Valid @RequestBody Secret body, HttpSession session) {
        if (!"MEMBER".equals(user.role())) throw error(403,"관리자는 탈퇴할 수 없습니다.");
        confirm(user,body.password());
        if (db.withdraw(user.id(),user.version()) != 1) throw error(409,"이미 변경된 계정입니다.");
        session.invalidate();
        db.audit(null,"MEMBER_WITHDRAWN");
    }

    @GetMapping("/admin/dashboard")
    @Operation(summary="관리자 대시보드 회원 수 조회")
    Dashboard dashboard() { return new Dashboard(db.memberCount(),db.pendingPayments(),db.unshipped(),db.openClaims(),db.unanswered()); }

    @GetMapping("/admin/audit")
    @Operation(summary="최근 계정 및 관리자 활동 100건 조회")
    List<MemberMapper.Event> audit() { return db.events(); }
}
