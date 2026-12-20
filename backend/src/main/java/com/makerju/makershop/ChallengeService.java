package com.makerju.makershop;

import java.security.SecureRandom;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import jakarta.servlet.http.HttpSession;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;

import static com.makerju.makershop.AccountController.*;

@Service
class ChallengeService {
    enum Purpose { SIGNUP, RESET, ADMIN, GUEST_ORDER }
    private record Challenge(String email, Purpose purpose, String hash, long expires,
                             long id, long version, AtomicInteger attempts) {}
    private final SecureRandom random = new SecureRandom();
    private final Map<String, Window> limits = new HashMap<>();
    private record Window(long end, int count) {}
    private final BCryptPasswordEncoder encoder;
    private final MailSender mail;
    private final String from;

    ChallengeService(BCryptPasswordEncoder encoder, MailSender mail,
                     @Value("${MAIL_FROM:no-reply@makershop.seungjuh.com}") String from) {
        this.encoder = encoder;
        this.mail = mail;
        this.from = from;
    }

    static class Limited extends RuntimeException {
        final long seconds;
        Limited(String message, long millis) {
            super(message);
            seconds = Math.max(1, (millis + 999) / 1000);
        }
    }

    synchronized void limit(String key, int max, int seconds) {
        long now = System.currentTimeMillis();
        if (limits.size() > 2000) limits.values().removeIf(w -> w.end <= now);
        var w = limits.get(key);
        if (w == null || w.end <= now) w = new Window(now + seconds * 1000L, 0);
        if (limits.size() > 4000)
            throw new Limited("인증 요청이 몰리고 있어요.", limits.values().stream().mapToLong(Window::end).min().orElseThrow()-now);
        if (w.count >= max) {
            String message = switch (key.split(":",2)[0]) {
                case "mail" -> "인증번호는 60초마다 요청할 수 있어요.";
                case "hour" -> "이메일당 인증번호 요청은 1시간에 6회까지 가능해요.";
                case "login" -> "로그인 요청은 5분에 10회까지 가능해요.";
                case "confirm" -> "비밀번호 확인은 5분에 8회까지 가능해요.";
                default -> "인증번호 발송 요청이 몰리고 있어요.";
            };
            throw new Limited(message,w.end-now);
        }
        limits.put(key, new Window(w.end, w.count + 1));
    }

    void issue(HttpSession session, String email, Purpose purpose, MemberMapper.Member member, boolean send) {
        limit("mail:" + purpose + ":" + email, 1, 60);
        limit("hour:" + email, 6, 3600);
        limit("outgoing", 60, 600);
        String code = Integer.toString(10000000 + random.nextInt(90000000));
        var challenge = new Challenge(email, purpose, encoder.encode(code), System.currentTimeMillis()+600000,
            member == null ? 0 : member.id(), member == null ? 0 : member.version(), new AtomicInteger());
        session.removeAttribute(purpose.name());
        if (!send) return;
        var message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(email);
        String label = switch (purpose) {
            case SIGNUP -> "회원가입";
            case RESET -> "비밀번호 재설정";
            case GUEST_ORDER -> "비회원 주문 조회";
            case ADMIN -> "관리자 로그인";
        };
        message.setSubject("[MakerShop] " + label + " 인증번호");
        message.setText(label + " 인증번호: " + code + "\n10분 안에 요청한 브라우저에서 입력해 주세요.\n"
            + "본인이 요청하지 않았다면 무시해 주세요. 누구에게도 번호를 알려주지 마세요.\nhttps://makershop.seungjuh.com");
        try { mail.send(message); }
        catch (MailException e) { throw error(503, "메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요."); }
        session.setAttribute(purpose.name(), challenge);
    }

    void consume(HttpSession session, String email, Purpose purpose, String code, MemberMapper.Member member) {
        var c = (Challenge) session.getAttribute(purpose.name());
        if (c != null) synchronized (c) {
            if (session.getAttribute(purpose.name()) == c && c.expires > System.currentTimeMillis()
                    && c.attempts.incrementAndGet() <= 5 && c.email.equals(email)
                    && c.id == (member == null ? 0 : member.id())
                    && c.version == (member == null ? 0 : member.version())
                    && encoder.matches(code, c.hash)) {
                session.removeAttribute(purpose.name());
                return;
            }
        }
        throw error(400, "인증번호가 잘못되었거나 만료됐어요. 5회 실패 시 새 번호를 받아 주세요.");
    }
}
