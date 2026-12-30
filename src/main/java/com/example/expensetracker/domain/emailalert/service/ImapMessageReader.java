package com.example.expensetracker.domain.emailalert.service;

import jakarta.mail.Address;
import jakarta.mail.Message;
import jakarta.mail.Multipart;
import jakarta.mail.Part;
import java.net.InetAddress;

/**
 * Low-level IMAP utility helpers for SSRF-safe host validation and multipart text extraction.
 */
final class ImapMessageReader {

    private ImapMessageReader() {}

    static void validatePublicImapHost(String host) {
        if (host == null || host.isBlank()) {
            throw new IllegalArgumentException("IMAP host is required");
        }
        try {
            InetAddress address = InetAddress.getByName(host.trim());
            if (address.isLoopbackAddress() || address.isSiteLocalAddress()
                    || address.isLinkLocalAddress() || address.isAnyLocalAddress()
                    || address.isMulticastAddress()) {
                throw new IllegalArgumentException("IMAP host must resolve to a public mail server");
            }
        } catch (IllegalArgumentException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalArgumentException("IMAP host could not be resolved", ex);
        }
    }

    static String extractFrom(Message msg) {
        try {
            Address[] from = msg.getFrom();
            return (from != null && from.length > 0) ? from[0].toString() : "";
        } catch (Exception ex) {
            return "";
        }
    }

    static String extractText(Part part) {
        try {
            if (part.isMimeType("text/plain") || part.isMimeType("text/html")) {
                Object content = part.getContent();
                return content == null ? "" : content.toString();
            }
            if (part.isMimeType("multipart/*") && part.getContent() instanceof Multipart mp) {
                StringBuilder sb = new StringBuilder();
                for (int i = 0; i < mp.getCount(); i++) {
                    String piece = extractText(mp.getBodyPart(i));
                    if (!piece.isEmpty()) sb.append(' ').append(piece);
                }
                return sb.toString();
            }
            return "";
        } catch (Exception ex) {
            return "";
        }
    }
}
