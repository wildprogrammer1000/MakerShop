package com.makerju.makershop;

import java.io.IOException;
import java.util.List;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.*;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.AnonymousAuthenticationFilter;
import org.springframework.web.filter.OncePerRequestFilter;

@Configuration
class SecurityConfig {
    record Identity(long id, long version) {}
    static final String KEY = "identity";

    @Bean
    BCryptPasswordEncoder encoder() { return new BCryptPasswordEncoder(11); }

    @Bean
    ApplicationRunner bootstrap(MemberMapper db, BCryptPasswordEncoder encoder,
            @Value("${makershop.admin-email}") String email,
            @Value("${ADMIN_BOOTSTRAP_PASSWORD:}") String password) {
        return args -> {
            if (!password.isBlank() && db.byEmail(email) == null) {
                if (password.length() < 20) throw new IllegalStateException("Weak bootstrap password");
                db.bootstrap(email, encoder.encode(password));
                db.audit(db.byEmail(email).id(), "ADMIN_CREATED");
            }
        };
    }

    @Bean
    SecurityFilterChain security(HttpSecurity http, MemberMapper db) throws Exception {
        // Only the id and credential version live in the session. Re-check role on each request.
        var sessionFilter = new OncePerRequestFilter() {
            @Override protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res,
                    FilterChain chain) throws IOException, ServletException {
                var session = req.getSession(false);
                if (session != null && session.getAttribute(KEY) instanceof Identity identity) {
                    var member = db.byId(identity.id());
                    if (member != null && !member.suspended() && member.version() == identity.version()) {
                        var auth = UsernamePasswordAuthenticationToken.authenticated(member, null,
                            List.of(new SimpleGrantedAuthority("ROLE_" + member.role())));
                        SecurityContextHolder.getContext().setAuthentication(auth);
                    } else session.removeAttribute(KEY);
                }
                chain.doFilter(req, res);
            }
        };
        return http.logout(l -> l.disable())
            .csrf(csrf -> csrf.ignoringRequestMatchers("/api/shop/payments/webhook"))
            .requestCache(c -> c.disable())
            .addFilterBefore(sessionFilter, AnonymousAuthenticationFilter.class)
            .authorizeHttpRequests(a -> a
                .requestMatchers("/api/store", "/api/shop/**", "/api/cart", "/api/cart/**", "/api/auth/**", "/v3/api-docs", "/error").permitAll()
                .requestMatchers("/api/admin/**").hasRole("ADMIN")
                .requestMatchers("/api/me", "/api/me/**").authenticated()
                .anyRequest().denyAll())
            .exceptionHandling(e -> e.authenticationEntryPoint((req,res,ex) -> res.setStatus(401))
                .accessDeniedHandler((req,res,ex) -> res.setStatus(403)))
            .build();
    }
}
