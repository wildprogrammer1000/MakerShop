package com.makerju.makershop;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class GoogleLoginTests {
    private final MemberMapper db=mock(MemberMapper.class);
    private final AccountController accounts=mock(AccountController.class);
    private final RestClient.Builder client=RestClient.builder();
    private final MockRestServiceServer server=MockRestServiceServer.bindTo(client).build();
    private final GoogleLogin login=new GoogleLogin(db,accounts,null,null,"test","test","http://localhost/callback",
        "admin@example.org",client.build());
    private final MockHttpServletRequest req=new MockHttpServletRequest();
    private final MemberMapper.Member user=new MemberMapper.Member(1,"a@example.org","","회원","MEMBER",1,false);

    private String start() {
        login.begin(req.getSession(),null);
        return ((GoogleLogin.State)req.getSession().getAttribute("googleState")).value();
    }
    private String callback(String state) {
        return login.callback(state,"code",req,null).getHeaders().getLocation().toString();
    }
    private void provider(boolean verified) {
        server.expect(requestTo("https://oauth2.googleapis.com/token"))
            .andRespond(withSuccess("{\"access_token\":\"test\"}",MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://openidconnect.googleapis.com/v1/userinfo"))
            .andExpect(header("Authorization","Bearer test"))
            .andRespond(withSuccess("{\"sub\":\"abc\",\"email\":\"a@example.org\",\"email_verified\":"+verified+"}",MediaType.APPLICATION_JSON));
    }
    @Test void onlyOneVerifiedCallbackCanSignIn() {
        provider(true);
        when(db.google("abc")).thenReturn(user);
        String state=start();
        assertEquals("/login?google=failed",callback("wrong"));
        assertEquals("/my",callback(state));
        assertEquals("/login?google=failed",callback(state));
        verify(accounts).start(req,user);
        server.verify();
    }
    @Test void sameEmailDoesNotAutoLink() {
        provider(true);
        when(db.byEmail(user.email())).thenReturn(user);
        assertEquals("/login?google=existing",callback(start()));
        verify(db,never()).link(anyLong(),anyString());
        verifyNoInteractions(accounts);
    }
    @Test void unverifiedEmailCannotRegister() {
        provider(false);
        assertEquals("/login?google=failed",callback(start()));
        assertNull(req.getSession().getAttribute("googleProof"));
        verifyNoInteractions(accounts,db);
    }
}
