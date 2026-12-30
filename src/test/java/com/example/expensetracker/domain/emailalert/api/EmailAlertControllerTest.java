package com.example.expensetracker.domain.emailalert.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.ConnectImapRequest;
import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.EmailAlertStatusResponse;
import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.EmailSyncResultResponse;
import com.example.expensetracker.domain.emailalert.service.EmailAlertService;
import com.example.expensetracker.domain.user.security.UserSecurity;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;

class EmailAlertControllerTest {

    private final EmailAlertService service = mock(EmailAlertService.class);
    private final UserSecurity userSecurity = mock(UserSecurity.class);
    private final EmailAlertController controller = new EmailAlertController(service, userSecurity);

    @Test
    void getStatusValidatesAccessAndReturnsNoStoreHeader() {
        var status = new EmailAlertStatusResponse(true, true, "me@gmail.com", "imap.gmail.com", 993, null, null, 4L);
        when(service.getStatus(7L)).thenReturn(status);

        var resp = controller.getStatus(7L);

        verify(userSecurity).validateUserAccess(7L);
        assertEquals(HttpStatus.OK, resp.getStatusCode());
        assertEquals("no-store", resp.getHeaders().getFirst(HttpHeaders.CACHE_CONTROL));
        assertEquals(4L, resp.getBody().alertsCapturedTotal());
    }

    @Test
    void connectSyncAndDisconnectDelegateWithAccessCheck() {
        var req = new ConnectImapRequest("me@gmail.com", "imap.gmail.com", 993, "abcd efgh ijkl mnop", true);
        var status = new EmailAlertStatusResponse(true, true, "me@gmail.com", "imap.gmail.com", 993, null, null, 0L);
        var sync = new EmailSyncResultResponse(12, 2, 1, Instant.now(), null);
        when(service.connect(7L, req)).thenReturn(status);
        when(service.syncForUser(7L)).thenReturn(sync);

        assertEquals(HttpStatus.OK, controller.connect(7L, req).getStatusCode());
        assertEquals(2, controller.syncNow(7L).getBody().transactionsRecorded());
        assertEquals(HttpStatus.NO_CONTENT, controller.disconnect(7L).getStatusCode());

        verify(userSecurity, times(3)).validateUserAccess(7L);
        verify(service).disconnect(7L);
    }
}
