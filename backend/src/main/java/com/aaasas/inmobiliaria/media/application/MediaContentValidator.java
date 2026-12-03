package com.aaasas.inmobiliaria.media.application;

import com.aaasas.inmobiliaria.shared.exception.BusinessRuleException;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.*;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import org.w3c.dom.*;

/** Content checks independent of the browser-supplied filename and MIME header. */
public final class MediaContentValidator {
    private MediaContentValidator() {}
    private static final Set<String> ELEMENTS = Set.of("svg", "g", "defs", "path", "rect", "circle", "ellipse",
        "line", "polyline", "polygon", "text", "tspan", "title", "desc", "linearGradient", "radialGradient",
        "stop", "clipPath", "mask", "pattern", "use", "symbol");
    private static final Set<String> ATTRIBUTES = Set.of("id", "viewBox", "width", "height", "x", "y", "x1", "x2",
        "y1", "y2", "cx", "cy", "r", "rx", "ry", "d", "points", "transform", "fill", "fill-rule", "fill-opacity",
        "stroke", "stroke-width", "stroke-opacity", "stroke-linecap", "stroke-linejoin", "stroke-dasharray",
        "stroke-dashoffset", "opacity", "clip-path", "clip-rule", "mask", "offset", "stop-color", "stop-opacity",
        "gradientUnits", "gradientTransform", "spreadMethod", "fx", "fy", "patternUnits", "patternTransform",
        "preserveAspectRatio", "font-family", "font-size", "font-weight", "text-anchor", "dominant-baseline",
        "dx", "dy", "href");

    public static byte[] validate(byte[] bytes, String type) {
        if (bytes == null || bytes.length == 0 || type == null) throw invalid();
        String normalizedType = normalizeMimeType(type);
        if ("image/svg+xml".equals(normalizedType)) return sanitizeSvg(bytes);
        boolean valid = switch (normalizedType) {
            case "image/png" -> starts(bytes, new byte[]{(byte)137,80,78,71,13,10,26,10});
            case "image/jpeg" -> starts(bytes, new byte[]{(byte)255,(byte)216,(byte)255});
            case "image/gif" -> ascii(bytes, 0, "GIF87a") || ascii(bytes, 0, "GIF89a");
            case "image/webp" -> ascii(bytes, 0, "RIFF") && ascii(bytes, 8, "WEBP");
            case "application/pdf" -> ascii(bytes, 0, "%PDF-");
            case "video/mp4", "video/quicktime" -> ascii(bytes, 4, "ftyp");
            case "video/webm" -> starts(bytes, new byte[]{0x1a,0x45,(byte)0xdf,(byte)0xa3});
            default -> false;
        };
        if (!valid) throw invalid();
        return bytes;
    }

    private static String normalizeMimeType(String type) {
        int semicolon = type.indexOf(';');
        String base = semicolon >= 0 ? type.substring(0, semicolon) : type;
        return base.trim().toLowerCase(java.util.Locale.ROOT);
    }
    private static boolean starts(byte[] bytes, byte[] prefix) {
        if (bytes.length < prefix.length) return false;
        for (int i = 0; i < prefix.length; i++) if (bytes[i] != prefix[i]) return false;
        return true;
    }
    private static boolean ascii(byte[] bytes, int offset, String value) {
        return bytes.length >= offset + value.length()
            && new String(bytes, offset, value.length(), StandardCharsets.US_ASCII).equals(value);
    }
    private static BusinessRuleException invalid() {
        return new BusinessRuleException("El contenido del archivo no corresponde a un formato permitido.");
    }
    private static byte[] sanitizeSvg(byte[] bytes) {
        try {
            var factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(true);
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
            factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
            factory.setXIncludeAware(false);
            factory.setExpandEntityReferences(false);
            var document = factory.newDocumentBuilder().parse(new ByteArrayInputStream(bytes));
            var root = document.getDocumentElement();
            if (!"svg".equals(root.getLocalName()) || !"http://www.w3.org/2000/svg".equals(root.getNamespaceURI())) throw invalid();
            clean(root, 0);
            var transformers = TransformerFactory.newInstance();
            transformers.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            transformers.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
            transformers.setAttribute(XMLConstants.ACCESS_EXTERNAL_STYLESHEET, "");
            var output = new ByteArrayOutputStream();
            // Serialize only the root: discard XML processing instructions outside it.
            transformers.newTransformer().transform(new DOMSource(root), new StreamResult(output));
            return output.toByteArray();
        } catch (Exception e) {
            throw invalid();
        }
    }
    private static void clean(Element element, int depth) {
        if (depth > 100) throw invalid();
        var attributes = element.getAttributes();
        for (int i = attributes.getLength() - 1; i >= 0; i--) {
            var attr = attributes.item(i);
            String name = attr.getLocalName();
            String value = attr.getNodeValue().trim();
            boolean namespace = XMLConstants.XMLNS_ATTRIBUTE_NS_URI.equals(attr.getNamespaceURI());
            boolean safeNamespace = attr.getNamespaceURI() == null || "http://www.w3.org/1999/xlink".equals(attr.getNamespaceURI());
            boolean safeValue = !value.contains("\\") && !value.contains("<")
                && (!value.toLowerCase(java.util.Locale.ROOT).contains("url") || value.matches("url\\(#[a-zA-Z0-9_-]+\\)"));
            if (!namespace && (!safeNamespace || !ATTRIBUTES.contains(name) || !safeValue
                || ("href".equals(name) && !value.matches("#[a-zA-Z0-9_-]+")))) {
                element.removeAttributeNode((Attr) attr);
            }
        }
        for (Node child = element.getFirstChild(); child != null;) {
            Node next = child.getNextSibling();
            if (child instanceof Element e) {
                if (!"http://www.w3.org/2000/svg".equals(e.getNamespaceURI()) || !ELEMENTS.contains(e.getLocalName())) element.removeChild(e);
                else clean(e, depth + 1);
            } else if (child.getNodeType() != Node.TEXT_NODE) element.removeChild(child);
            child = next;
        }
    }
}
