package com.example.expensetracker.domain.emailalert.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class BankAlertEmailParserTest {

    private final BankAlertEmailParser parser = new BankAlertEmailParser();
    private final Instant sampleTime = Instant.parse("2026-12-30T03:00:00Z");

    @Test
    void parsesSub500HdfcUpiDebitHtmlEmailWithReferenceId() {
        var result = parser.parse(
            "HDFC Bank Alerts <alerts@hdfcbank.net>",
            "<msg-1@hdfcbank.net>",
            "UPI transaction alert",
            "<p>Rs. 45.00 has been debited from your account to VPA chaiwala@okicici on 30-12-26. UPI Ref No: 436512345678.</p>",
            sampleTime
        );
        assertTrue(result.isPresent());
        var tx = result.get();
        assertEquals("DEBIT", tx.direction());
        assertEquals(new BigDecimal("45.00"), tx.amount());
        assertEquals("INR", tx.currency());
        assertEquals("436512345678", tx.referenceId());
        assertNotNull(tx.messageIdHash());
        assertNotNull(tx.fingerprint());
    }

    @Test
    void parsesCreditAlertFromIcici() {
        var result = parser.parse(
            "ICICI Bank <noreply@icicibank.com>",
            "<msg-2@icicibank.com>",
            "Credit Alert",
            "INR 1,250.50 credited to your account via IMPS Ref 998877665544.",
            sampleTime
        );
        assertTrue(result.isPresent());
        assertEquals("CREDIT", result.get().direction());
        assertEquals(new BigDecimal("1250.50"), result.get().amount());
        assertEquals("998877665544", result.get().referenceId());
    }

    @Test
    void ignoresOtpBillDueAndUnknownSenders() {
        assertFalse(parser.isAllowedSender("newsletter@randomshop.example"));
        assertTrue(parser.parse(
            "HDFC Bank <alerts@hdfcbank.net>",
            "<otp-1@hdfcbank.net>",
            "Your OTP for Rs. 250.00 transaction",
            "Use OTP 123456 to complete your payment.",
            sampleTime
        ).isEmpty());
        assertTrue(parser.parse(
            "ICICI Bank <noreply@icicibank.com>",
            "<due-1@icicibank.com>",
            "Credit card bill due reminder",
            "Minimum due INR 500.00 on 05-01-27.",
            sampleTime
        ).isEmpty());
    }
}
