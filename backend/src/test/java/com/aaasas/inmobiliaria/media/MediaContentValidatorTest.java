package com.aaasas.inmobiliaria.media;

import com.aaasas.inmobiliaria.media.application.MediaContentValidator;
import com.aaasas.inmobiliaria.shared.exception.BusinessRuleException;
import org.junit.jupiter.api.Test;
import java.nio.charset.StandardCharsets;
import static org.assertj.core.api.Assertions.*;

class MediaContentValidatorTest {
    private byte[] bytes(String value) { return value.getBytes(StandardCharsets.UTF_8); }
    @Test void rejectsForgedImageMime() {
        assertThatThrownBy(() -> MediaContentValidator.validate(bytes("<html><script>alert(1)</script></html>"), "image/png"))
            .isInstanceOf(BusinessRuleException.class);
    }
    @Test void stripsActiveSvgIncludingEncodedLinksAndAnimation() {
        String svg = "<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'><script>alert(1)</script>"
            + "<foreignObject><div>bad</div></foreignObject><use href='jav&#97;script:alert(1)'/>"
            + "<animate attributeName='href' to='javascript:alert(1)'/><path d='M0 0L10 10' style='fill:url(https://evil.test)'/>"
            + "<rect fill='url(https://evil.test)' width='10'/></svg>";
        String clean = new String(MediaContentValidator.validate(bytes(svg), "image/svg+xml"), StandardCharsets.UTF_8);
        assertThat(clean).contains("M0 0L10 10").doesNotContain("script", "foreignObject", "animate", "onload", "evil.test", "style=");
    }
    @Test void rejectsXmlEntities() {
        assertThatThrownBy(() -> MediaContentValidator.validate(bytes("<!DOCTYPE svg [<!ENTITY x SYSTEM 'file:///etc/passwd'>]><svg xmlns='http://www.w3.org/2000/svg'>&x;</svg>"), "image/svg+xml"))
            .isInstanceOf(BusinessRuleException.class);
    }
    @Test void retainsLocalGradientReferences() {
        String svg = "<svg xmlns='http://www.w3.org/2000/svg'><defs><linearGradient id='g'><stop offset='0' stop-color='red'/></linearGradient></defs><path fill='url(#g)' d='M0 0'/></svg>";
        assertThat(new String(MediaContentValidator.validate(bytes(svg), "image/svg+xml"), StandardCharsets.UTF_8)).contains("url(#g)", "linearGradient");
    }
    @Test void normalizesCaseAndCharsetParametersOnMimeType() {
        String svg = "<svg xmlns='http://www.w3.org/2000/svg'><rect width='10' height='10'/></svg>";
        byte[] sanitized = MediaContentValidator.validate(bytes(svg), "IMAGE/SVG+XML; charset=utf-8");
        assertThat(new String(sanitized, StandardCharsets.UTF_8)).contains("<rect");
        byte[] png = new byte[]{(byte) 137, 80, 78, 71, 13, 10, 26, 10, 0};
        assertThat(MediaContentValidator.validate(png, "Image/PNG; charset=binary")).isEqualTo(png);
    }
}
