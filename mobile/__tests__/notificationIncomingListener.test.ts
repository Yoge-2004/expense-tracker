/**
 * @file notificationIncomingListener.test.ts
 * @description Unit tests for `registerIncomingNotificationListenerWithDeps()` covering
 * echo-prevention guards, financial debit/credit routing, stale tap filtering, and teardown.
 */

import type * as NotificationsType from 'expo-notifications';
import { registerIncomingNotificationListenerWithDeps } from '../services/notifications/debit/notificationIncomingListener';

type NotifHandler = (n: NotificationsType.Notification) => Promise<void> | void;
type RespHandler = (r: NotificationsType.NotificationResponse) => void;

const makeNotif = (over: {
  title?: string;
  body?: string;
  data?: Record<string, unknown>;
  identifier?: string;
  channelId?: string;
  date?: number;
}) =>
  ({
    date: over.date ?? Math.floor(Date.now() / 1000),
    request: {
      identifier: over.identifier ?? 'ext-1',
      content: {
        title: over.title ?? 'Bank Alert',
        body: over.body ?? 'Rs 450 debited from a/c XX1234 at Swiggy',
        data: over.data ?? {},
        channelId: over.channelId ?? 'sms-channel',
      },
    },
  }) as unknown as NotificationsType.Notification;

describe('registerIncomingNotificationListenerWithDeps', () => {
  let receivedHandler: NotifHandler | null = null;
  let responseHandler: RespHandler | null = null;
  const mockSubReceivedRemove = jest.fn();
  const mockSubResponseRemove = jest.fn();
  const mockOnDebit = jest.fn();
  const mockOnCredit = jest.fn();
  const mockGetLastResp = jest.fn();

  const makeNotifications = () =>
    ({
      addNotificationReceivedListener: (fn: NotifHandler) => {
        receivedHandler = fn;
        return { remove: mockSubReceivedRemove };
      },
      addNotificationResponseReceivedListener: (fn: RespHandler) => {
        responseHandler = fn;
        return { remove: mockSubResponseRemove };
      },
      getLastNotificationResponseAsync: () => mockGetLastResp(),
    }) as unknown as typeof NotificationsType;

  const setup = (isExpoGo = false) =>
    registerIncomingNotificationListenerWithDeps(
      {
        isExpoGo,
        Notifications: isExpoGo ? null : makeNotifications(),
        debitChannelId: 'debit-ch',
        remindersChannelId: 'rem-ch',
        alertsChannelId: 'alert-ch',
        onDebitMessage: mockOnDebit,
        onCreditMessage: mockOnCredit,
      },
      'user-7'
    );

  beforeEach(() => {
    jest.clearAllMocks();
    receivedHandler = null;
    responseHandler = null;
    mockOnDebit.mockResolvedValue(undefined);
    mockOnCredit.mockResolvedValue(undefined);
    mockGetLastResp.mockResolvedValue(null);
  });

  it('returns null in Expo Go without registering listeners', () => {
    expect(setup(true)).toBeNull();
  });

  it('ignores internal echoes, app channels, reminder identifiers, and non-financial text', async () => {
    setup(false);
    await receivedHandler?.(makeNotif({ data: { appInternal: true } }));
    await receivedHandler?.(makeNotif({ identifier: 'daily_wrapup' }));
    await receivedHandler?.(makeNotif({ channelId: 'debit-ch' }));
    await receivedHandler?.(makeNotif({ title: 'Budget Warning: Food', body: 'Rs 500 debited' }));
    await receivedHandler?.(makeNotif({ title: 'Chat', body: 'See you at lunch!' }));
    expect(mockOnDebit).not.toHaveBeenCalled();
    expect(mockOnCredit).not.toHaveBeenCalled();
  });

  it('routes external debit and credit notifications and normalizes seconds timestamps', async () => {
    const secTs = Math.floor(Date.now() / 1000);
    setup(false);

    await receivedHandler?.(makeNotif({ title: 'HDFC', body: 'Rs. 450 debited from a/c XX1234 at Swiggy', date: secTs }));
    expect(mockOnDebit).toHaveBeenCalledWith(
      'HDFC Rs. 450 debited from a/c XX1234 at Swiggy',
      'user-7',
      { capturedAt: secTs * 1000 }
    );

    responseHandler?.({
      notification: makeNotif({ title: 'SBI', body: 'Rs. 25000 credited to a/c XX1234 Salary', date: secTs * 1000 }),
    } as unknown as NotificationsType.NotificationResponse);
    await new Promise((r) => setTimeout(r, 0));
    expect(mockOnCredit).toHaveBeenCalledWith(
      'SBI Rs. 25000 credited to a/c XX1234 Salary',
      'user-7',
      { capturedAt: secTs * 1000 }
    );
  });

  it('ignores stale last notification responses and cleans up subscriptions safely', async () => {
    const staleSec = Math.floor((Date.now() - 20 * 60_000) / 1000);
    mockGetLastResp.mockResolvedValueOnce({ notification: makeNotif({ date: staleSec }) });

    const handle = setup(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(mockOnDebit).not.toHaveBeenCalled();

    mockSubReceivedRemove.mockImplementationOnce(() => {
      throw new Error('already removed');
    });
    handle?.remove();
    expect(mockSubResponseRemove).toHaveBeenCalledTimes(1);
  });
});
