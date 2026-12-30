package com.example.expensetracker.domain.emailalert.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.EmailSyncResultResponse;
import com.example.expensetracker.domain.emailalert.repository.EmailAlertConnectionRepository;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.task.TaskExecutor;

@ExtendWith(MockitoExtension.class)
class EmailAlertSchedulerTest {

    @Mock
    private EmailAlertConnectionRepository connectionRepository;

    @Mock
    private EmailAlertService emailAlertService;

    @Test
    void fansOutEnabledMailboxesConcurrentlyAndIsolatesPerUserErrors() {
        ExecutorService pool = Executors.newFixedThreadPool(3);
        try {
            TaskExecutor executor = pool::execute;
            EmailAlertScheduler scheduler = new EmailAlertScheduler(connectionRepository, emailAlertService, executor);

            when(connectionRepository.findEnabledUserIds()).thenReturn(List.of(1L, 2L, 3L));
            AtomicInteger succeeded = new AtomicInteger();

            when(emailAlertService.syncForUser(1L)).thenAnswer(inv -> {
                succeeded.incrementAndGet();
                return new EmailSyncResultResponse(2, 1, 1, Instant.now(), null);
            });
            when(emailAlertService.syncForUser(2L)).thenThrow(new IllegalStateException("timeout"));
            when(emailAlertService.syncForUser(3L)).thenAnswer(inv -> {
                succeeded.incrementAndGet();
                return new EmailSyncResultResponse(1, 1, 0, Instant.now(), null);
            });

            scheduler.pollEnabledMailboxes();

            assertThat(succeeded.get()).isEqualTo(2);
            verify(emailAlertService, times(1)).syncForUser(1L);
            verify(emailAlertService, times(1)).syncForUser(2L);
            verify(emailAlertService, times(1)).syncForUser(3L);
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void skipsOverlappingSyncForSameUserWhileInFlight() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            TaskExecutor executor = pool::execute;
            EmailAlertScheduler scheduler = new EmailAlertScheduler(connectionRepository, emailAlertService, executor);

            when(connectionRepository.findEnabledUserIds()).thenReturn(List.of(10L));
            CountDownLatch entered = new CountDownLatch(1);
            CountDownLatch release = new CountDownLatch(1);

            doAnswer(inv -> {
                entered.countDown();
                release.await(5, TimeUnit.SECONDS);
                return new EmailSyncResultResponse(0, 0, 0, Instant.now(), null);
            }).when(emailAlertService).syncForUser(10L);

            Thread firstTick = new Thread(scheduler::pollEnabledMailboxes);
            firstTick.start();
            assertThat(entered.await(5, TimeUnit.SECONDS)).isTrue();

            // Second tick while user 10 is still in flight should skip cleanly without blocking
            scheduler.pollEnabledMailboxes();

            release.countDown();
            firstTick.join(5000);

            verify(emailAlertService, times(1)).syncForUser(10L);
        } finally {
            pool.shutdownNow();
        }
    }
}
