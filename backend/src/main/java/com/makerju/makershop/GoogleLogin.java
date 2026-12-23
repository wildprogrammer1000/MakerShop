package com.makerju.makershop;

import java.net.URI;
import java.time.*;
import java.util.*;
import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriComponentsBuilder;
import org.springframework.web.server.ResponseStatusException;
import io.swagger.v3.oas.annotations.Operation;
import static com.makerju.makershop.MemberMapper.Member;
import static com.makerju.makershop.AccountController.error;

@RestController
@RequestMapping("/api/auth/google")
class GoogleLogin {
    private final MemberMapper db;
    private final AccountController accounts;
    private final TransactionTemplate tx;
    private final BCryptPasswordEncoder encoder;
    private final String client,secret,redirect,admin;
    private final RestClient http;
    record State(String value,Long link,Instant until) {}
    record Proof(String sub,String email,Instant until) {}
    record Profile(String sub,String email,boolean email_verified) {}
    record Token(String access_token) {}
    record Join(@NotBlank @Size(max=40) String nickname,@NotBlank @Size(max=72) String password,
                @AssertTrue boolean terms,@AssertTrue boolean privacy) {}
    @org.springframework.beans.factory.annotation.Autowired
    GoogleLogin(MemberMapper db,AccountController accounts,TransactionTemplate tx,BCryptPasswordEncoder encoder,
        @Value("${GOOGLE_CLIENT_ID:}") String client,@Value("${GOOGLE_CLIENT_SECRET:}") String secret,
        @Value("${GOOGLE_REDIRECT_URI:http://127.0.0.1:3300/api/auth/google/callback}") String redirect,
        @Value("${makershop.admin-email}") String admin) {
        this(db,accounts,tx,encoder,client,secret,redirect,admin,clientWithTimeouts());
    }
    GoogleLogin(MemberMapper db, AccountController accounts, TransactionTemplate tx, BCryptPasswordEncoder encoder,
                String client, String secret, String redirect, String admin, RestClient http) {
        this.http=http;
        this.db=db;this.accounts=accounts;this.tx=tx;this.encoder=encoder;
        this.client=client;this.secret=secret;this.redirect=redirect;this.admin=admin;
    }
    private static RestClient clientWithTimeouts() {
        var factory=new org.springframework.http.client.SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(4000);factory.setReadTimeout(8000);
        return RestClient.builder().requestFactory(factory).build();
    }
    private boolean enabled(){return !client.isBlank()&&!secret.isBlank();}
    @GetMapping @Operation(summary="Google 로그인 설정 및 연동 상태")
    Map<String,Object> status(HttpSession session,@AuthenticationPrincipal Member m) {
        var p=session.getAttribute("googleProof");
        return Map.of("enabled",enabled(),"linked",m!=null&&db.linked(m.id()),
            "email",p instanceof Proof proof && proof.until().isAfter(Instant.now())?proof.email():"");
    }
    @PostMapping @Operation(summary="Google 로그인 또는 현재 회원의 Google 연동 시작")
    Map<String,String> begin(HttpSession session,@AuthenticationPrincipal Member m) {
        if(!enabled() || m!=null&&!m.role().equals("MEMBER")) throw error(403,"Google 로그인을 사용할 수 없습니다.");
        var state=new State(UUID.randomUUID().toString(),m==null?null:m.id(),Instant.now().plusSeconds(600));
        session.removeAttribute("googleProof");
        session.setAttribute("googleState",state);
        return Map.of("url",UriComponentsBuilder.fromUriString("https://accounts.google.com/o/oauth2/v2/auth")
            .queryParam("client_id",client).queryParam("redirect_uri",redirect).queryParam("response_type","code")
            .queryParam("scope","openid email").queryParam("prompt","select_account").queryParam("state",state.value())
            .build().encode().toUriString());
    }
    private ResponseEntity<Void> go(String path) {
        return ResponseEntity.status(303).header("Referrer-Policy","no-referrer").location(URI.create(path)).build();
    }
    @GetMapping("/callback") @Operation(summary="서버에서 Google 인증 코드 교환 · 검증된 계정만 허용")
    ResponseEntity<Void> callback(@RequestParam(defaultValue="") String state,@RequestParam(defaultValue="") String code,
                                  HttpServletRequest req,@AuthenticationPrincipal Member m) {
        var session=req.getSession();
        String fail=m==null?"/login?google=failed":"/my/profile?google=failed";
        synchronized(session) {
            if(!enabled() || !(session.getAttribute("googleState") instanceof State s)
               || !s.value().equals(state)||!s.until().isAfter(Instant.now())||!Objects.equals(s.link(),m==null?null:m.id()))
                return go(fail);
            session.removeAttribute("googleState");
        }
        if(code.isBlank()) return go(fail);
        try {
            var form=new LinkedMultiValueMap<String,String>();
            form.add("client_id",client);form.add("client_secret",secret);form.add("code",code);
            form.add("redirect_uri",redirect);form.add("grant_type","authorization_code");
            var token=http.post().uri("https://oauth2.googleapis.com/token").contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form).retrieve().body(Token.class);
            if(token==null || token.access_token()==null || token.access_token().isBlank()) return go(fail);
            var profile=http.get().uri("https://openidconnect.googleapis.com/v1/userinfo")
                .headers(h->h.setBearerAuth(token.access_token())).retrieve().body(Profile.class);
            if(profile==null||!profile.email_verified()||profile.sub()==null||profile.sub().isBlank()||profile.email()==null
               ||!profile.email().matches("[!-~]{1,254}")||profile.email().equalsIgnoreCase(admin)) return go(fail);
            String email=profile.email().toLowerCase(Locale.ROOT);
            if(m!=null){
                if(!m.role().equals("MEMBER")||!m.email().equalsIgnoreCase(email)||db.link(m.id(),profile.sub())!=1)return go(fail);
                db.audit(m.id(),"GOOGLE_LINKED");
                return go("/my/profile?google=linked");
            }
            var user=db.google(profile.sub());
            if(user!=null) {
                if(!user.role().equals("MEMBER")||!user.email().equalsIgnoreCase(email)||user.suspended())return go(fail);
                accounts.start(req,user);
                return go("/my");
            }
            if(db.byEmail(email)!=null) return go("/login?google=existing");
            session.setAttribute("googleProof",new Proof(profile.sub(),email,Instant.now().plusSeconds(600)));
            return go("/login?google=join");
        } catch(org.springframework.web.client.RestClientException | org.springframework.dao.DuplicateKeyException e) {
            return go(fail);
        }
    }
    @PostMapping("/join") @Operation(summary="Google 신규 회원 약관 동의 및 가입")
    AccountController.Account join(@Valid @RequestBody Join j,HttpServletRequest req,@AuthenticationPrincipal Member m) {
        var session=req.getSession();
        if(m!=null || !enabled() || !(session.getAttribute("googleProof") instanceof Proof p) || !p.until().isAfter(Instant.now()))
            throw error(403,"Google 인증을 다시 진행해 주세요.");
        accounts.validatePassword(j.password());
        try {
            return tx.execute(t->{
                db.signup(p.email(),encoder.encode(j.password()),j.nickname().strip());
                var user=db.byEmail(p.email());
                if(db.link(user.id(),p.sub())!=1) throw error(409,"연동할 수 없습니다.");
                return accounts.start(req,user);
            });
        } catch(org.springframework.dao.DuplicateKeyException e){throw error(409,"이미 가입된 계정입니다.");}
    }
    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<?> failure(ResponseStatusException e){return ResponseEntity.status(e.getStatusCode()).body(Map.of("message",e.getReason()));}
}
