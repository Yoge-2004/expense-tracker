package com.example.expensetracker.domain.emailalert.service;

import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.ParsedEmailTransaction;
import jakarta.mail.Folder;
import jakarta.mail.Message;
import jakarta.mail.MessagingException;
import jakarta.mail.Session;
import jakarta.mail.Store;
import jakarta.mail.UIDFolder;
import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import java.util.Properties;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Pure network-I/O IMAP fetcher that connects strictly in {@link Folder#READ_ONLY} mode
 * outside any database transaction so slow mail servers never hold HikariCP connections.
 */
@Component
@RequiredArgsConstructor
public class ImapMailboxFetcher {

    static final int MAX_MESSAGES_PER_SYNC = 100;
    private static final int TIMEOUT_MS = 15000;

    private final BankAlertEmailParser parser;

    public record FetchedEmailAlert(ParsedEmailTransaction tx, Instant receivedAt) {}

    public record ImapFetchResult(int scanned, long maxUid, List<FetchedEmailAlert> alerts) {}

    /** Connects over IMAPS TLS, scans up to 100 new messages after {@code lastUid}, and parses bank alerts. */
    public ImapFetchResult fetchNewAlerts(
            String imapHost,
            int imapPort,
            String emailAddress,
            String password,
            long lastUid,
            Instant fallbackTimestamp) throws MessagingException, IOException {
        ImapMessageReader.validatePublicImapHost(imapHost);

        Properties props = new Properties();
        props.put("mail.store.protocol", "imaps");
        props.put("mail.imaps.ssl.enable", "true");
        props.put("mail.imaps.connectiontimeout", String.valueOf(TIMEOUT_MS));
        props.put("mail.imaps.timeout", String.valueOf(TIMEOUT_MS));
        props.put("mail.imaps.writetimeout", String.valueOf(TIMEOUT_MS));

        int scanned = 0;
        long maxUid = lastUid;
        List<FetchedEmailAlert> parsedAlerts = new ArrayList<>();

        try (Store store = Session.getInstance(props).getStore("imaps")) {
            store.connect(imapHost, imapPort, emailAddress, password);
            try (Folder inbox = store.getFolder("INBOX")) {
                inbox.open(Folder.READ_ONLY);
                UIDFolder uidFolder = inbox instanceof UIDFolder u ? u : null;
                int total = inbox.getMessageCount();
                Message[] messages = uidFolder != null && maxUid > 0
                        ? uidFolder.getMessagesByUID(maxUid + 1, UIDFolder.LASTUID)
                        : total == 0
                            ? new Message[0]
                            : inbox.getMessages(Math.max(1, total - MAX_MESSAGES_PER_SYNC + 1), total);

                int start = Math.max(0, messages.length - MAX_MESSAGES_PER_SYNC);
                for (int i = start; i < messages.length; i++) {
                    Message msg = messages[i];
                    scanned++;
                    if (uidFolder != null) {
                        maxUid = Math.max(maxUid, uidFolder.getUID(msg));
                    }
                    Date received = msg.getReceivedDate() != null ? msg.getReceivedDate() : msg.getSentDate();
                    Instant receivedAt = received != null ? received.toInstant() : fallbackTimestamp;
                    String[] messageIds = msg.getHeader("Message-ID");
                    String messageId = (messageIds != null && messageIds.length > 0) ? messageIds[0] : "uid-" + maxUid;
                    Optional<ParsedEmailTransaction> parsed = parser.parse(
                            messageId,
                            ImapMessageReader.extractFrom(msg),
                            msg.getSubject(),
                            ImapMessageReader.extractText(msg),
                            receivedAt);
                    parsed.ifPresent(tx -> parsedAlerts.add(new FetchedEmailAlert(tx, receivedAt)));
                }
            }
        }
        return new ImapFetchResult(scanned, maxUid, parsedAlerts);
    }
}
