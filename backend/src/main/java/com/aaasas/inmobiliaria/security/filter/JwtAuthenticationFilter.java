package com.aaasas.inmobiliaria.security.filter;

import com.aaasas.inmobiliaria.security.CustomUserDetails;
import com.aaasas.inmobiliaria.security.CustomUserDetailsService;
import com.aaasas.inmobiliaria.security.jwt.JwtProvider;
import io.jsonwebtoken.Claims;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Optional;

@Component
@RequiredArgsConstructor
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(JwtAuthenticationFilter.class);

    private final JwtProvider jwtProvider;
    private final CustomUserDetailsService userDetailsService;

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String jwt = extractToken(request);

        if (jwt != null) {
            Optional<Claims> claimsOpt = jwtProvider.parseClaimsSafely(jwt);
            if (claimsOpt.isPresent() && JwtProvider.isAccessClaims(claimsOpt.get())) {
                Claims claims = claimsOpt.get();
                String email = claims.get("email", String.class);
                Optional<Long> tokenVersionOpt = JwtProvider.extractTokenVersion(claims);

                if (email != null && tokenVersionOpt.isPresent()) {
                    try {
                        UserDetails userDetails = userDetailsService.loadUserByUsername(email);
                        if (userDetails instanceof CustomUserDetails customUserDetails
                            && customUserDetails.isEnabled()
                            && customUserDetails.isAccountNonLocked()
                            && tokenVersionOpt.get().longValue() == customUserDetails.getTokenVersion()) {

                            UsernamePasswordAuthenticationToken authentication =
                                new UsernamePasswordAuthenticationToken(
                                    customUserDetails, null, customUserDetails.getAuthorities()
                                );
                            authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                            SecurityContextHolder.getContext().setAuthentication(authentication);
                        } else {
                            SecurityContextHolder.clearContext();
                        }
                    } catch (UsernameNotFoundException ex) {
                        log.debug("Authenticated principal no longer exists or was deleted: {}", email);
                        SecurityContextHolder.clearContext();
                    }
                } else {
                    SecurityContextHolder.clearContext();
                }
            } else {
                SecurityContextHolder.clearContext();
            }
        }

        filterChain.doFilter(request, response);
    }

    private String extractToken(HttpServletRequest request) {
        String header = request.getHeader("Authorization");
        if (StringUtils.hasText(header) && header.startsWith("Bearer ")) {
            return header.substring(7);
        }
        return null;
    }
}
