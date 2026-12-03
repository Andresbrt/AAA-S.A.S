package com.aaasas.inmobiliaria.security.filter;

import com.aaasas.inmobiliaria.security.CustomUserDetails;
import com.aaasas.inmobiliaria.security.CustomUserDetailsService;
import com.aaasas.inmobiliaria.security.jwt.JwtProperties;
import com.aaasas.inmobiliaria.security.jwt.JwtProvider;
import com.aaasas.inmobiliaria.user.domain.Role;
import com.aaasas.inmobiliaria.user.domain.User;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UsernameNotFoundException;

import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class JwtAuthenticationFilterTest {

    private static final String SECRET = "test-secret-key-for-unit-tests-must-be-at-least-256-bits-long-for-hmac-sha";

    @Mock
    private CustomUserDetailsService userDetailsService;

    @Mock
    private FilterChain filterChain;

    private JwtProvider jwtProvider;
    private JwtAuthenticationFilter filter;
    private User user;

    @BeforeEach
    void setUp() {
        SecurityContextHolder.clearContext();
        jwtProvider = new JwtProvider(new JwtProperties(SECRET, 60_000L, 604_800_000L));
        filter = new JwtAuthenticationFilter(jwtProvider, userDetailsService);
        user = User.builder()
            .id(UUID.randomUUID())
            .email("admin@test.com")
            .password("encoded")
            .name("Admin")
            .role(Role.ADMIN)
            .active(true)
            .tokenVersion(2L)
            .build();
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("Authenticates request when JWT token_version matches CustomUserDetails")
    void doFilter_matchingTokenVersion_authenticates() throws Exception {
        String jwt = jwtProvider.generateAccessToken(user.getId(), user.getEmail(), "ADMIN", 2L);
        when(userDetailsService.loadUserByUsername("admin@test.com")).thenReturn(new CustomUserDetails(user));

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + jwt);
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilterInternal(request, response, filterChain);

        assertNotNull(SecurityContextHolder.getContext().getAuthentication());
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("Rejects stale JWT when token_version does not match current user tokenVersion")
    void doFilter_staleTokenVersion_doesNotAuthenticate() throws Exception {
        String staleJwt = jwtProvider.generateAccessToken(user.getId(), user.getEmail(), "ADMIN", 1L);
        when(userDetailsService.loadUserByUsername("admin@test.com")).thenReturn(new CustomUserDetails(user));

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + staleJwt);
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilterInternal(request, response, filterChain);

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("Rejects JWT missing token_version claim")
    void doFilter_missingTokenVersionClaim_doesNotAuthenticate() throws Exception {
        String legacyJwt = Jwts.builder()
            .subject(user.getId().toString())
            .claim("email", user.getEmail())
            .claim("role", "ADMIN")
            .claim(JwtProvider.CLAIM_TOKEN_TYPE, JwtProvider.TYPE_ACCESS)
            .issuedAt(new Date())
            .expiration(new Date(System.currentTimeMillis() + 60_000L))
            .signWith(Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8)))
            .compact();

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + legacyJwt);
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilterInternal(request, response, filterChain);

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verifyNoInteractions(userDetailsService);
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("Catches UsernameNotFoundException cleanly without throwing 500")
    void doFilter_deletedUser_clearsContextAndContinues() throws Exception {
        String jwt = jwtProvider.generateAccessToken(user.getId(), user.getEmail(), "ADMIN", 2L);
        when(userDetailsService.loadUserByUsername("admin@test.com"))
            .thenThrow(new UsernameNotFoundException("Usuario no encontrado"));

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + jwt);
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilterInternal(request, response, filterChain);

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("Parses and verifies JWT claims in a single pass")
    void doFilter_singlePassClaimParsing() throws Exception {
        JwtProvider spyProvider = spy(jwtProvider);
        JwtAuthenticationFilter spyFilter = new JwtAuthenticationFilter(spyProvider, userDetailsService);
        String jwt = spyProvider.generateAccessToken(user.getId(), user.getEmail(), "ADMIN", 2L);
        clearInvocations(spyProvider);
        when(userDetailsService.loadUserByUsername("admin@test.com")).thenReturn(new CustomUserDetails(user));

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + jwt);
        MockHttpServletResponse response = new MockHttpServletResponse();

        spyFilter.doFilterInternal(request, response, filterChain);

        assertNotNull(SecurityContextHolder.getContext().getAuthentication());
        verify(spyProvider, times(1)).parseClaimsSafely(jwt);
        verifyNoMoreInteractions(spyProvider);
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("Expired or MFA tokens do not authenticate and do not throw")
    void doFilter_expiredAndMfaTokens_doNotAuthenticate() throws Exception {
        JwtProvider expiredProvider = new JwtProvider(new JwtProperties(SECRET, -5_000L, 604_800_000L));
        String expiredJwt = expiredProvider.generateAccessToken(user.getId(), user.getEmail(), "ADMIN", 2L);
        String mfaJwt = jwtProvider.generateMfaToken(user.getId());

        MockHttpServletRequest expiredReq = new MockHttpServletRequest();
        expiredReq.addHeader("Authorization", "Bearer " + expiredJwt);
        MockHttpServletResponse expiredRes = new MockHttpServletResponse();
        filter.doFilterInternal(expiredReq, expiredRes, filterChain);
        assertNull(SecurityContextHolder.getContext().getAuthentication());

        MockHttpServletRequest mfaReq = new MockHttpServletRequest();
        mfaReq.addHeader("Authorization", "Bearer " + mfaJwt);
        MockHttpServletResponse mfaRes = new MockHttpServletResponse();
        filter.doFilterInternal(mfaReq, mfaRes, filterChain);
        assertNull(SecurityContextHolder.getContext().getAuthentication());

        verifyNoInteractions(userDetailsService);
        verify(filterChain).doFilter(expiredReq, expiredRes);
        verify(filterChain).doFilter(mfaReq, mfaRes);
    }
}
