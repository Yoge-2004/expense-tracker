/**
 * @file notificationIncomingListener.test.ts
 * @description Unit tests for `registerIncomingNotificationListenerWithDeps()` covering
 * echo-prevention guards, financial debit/credit routing, timestamp normalization, stale taps, and errors.
 */

import type * as NotificationsType from 'expo-notifications';
import { REMINDER_ID_PREFIX } from '../utils/reminders/reminderPlan';
import { NATURAL_DAILY_PREFIX } from '../utils/reminders/naturalReminders';
import { registerIncomingNotificationListenerWithDeps } from '../services/notifications/debit/notificationIncomingListener';

type NotifHandler = (n: NotificationsType.Notification) => Promise<void> | void;
type RespHandler = (r: NotificationsType.NotificationResponse) => void;

const makeNotif = (over: {
  title?: string;
  body?: string;
  data?: Record<string, unknown>;
  identifier?: string;
  channelId?: string;
  date?: number | null;
}) =>
  ({
    date: over.date === undefined ? Math.floor(Date.now() / 1000) : over.date,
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

  const setup = (isExpoGo = false, customNotifs?: typeof NotificationsType) =>
    registerIncomingNotificationListenerWithDeps(
      {
        isExpoGo,
        Notifications: isExpoGo ? null : (customNotifs ?? makeNotifications()),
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

  it('returns null in Expo Go or when listener registration throws', () => {
    expect(setup(true)).toBeNull();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = {
      addNotificationReceivedListener: () => {
        throw new Error('register fail');
      },
    } as unknown as typeof NotificationsType;
    expect(setup(false, broken)).toBeNull();
    warn.mockRestore();
  });

  it('ignores null notifications, internal echoes, app channels, reminder IDs, and empty/non-financial text', async () => {
    setup(false);
    await receivedHandler?.(null as unknown as NotificationsType.Notification);
    await receivedHandler?.(makeNotif({ data: { appInternal: true } }));
    await receivedHandler?.(makeNotif({ identifier: 'daily_wrapup' }));
    await receivedHandler?.(makeNotif({ identifier: `${REMINDER_ID_PREFIX}morning` }));
    await receivedHandler?.(makeNotif({ identifier: `${NATURAL_DAILY_PREFIX}1` }));
    await receivedHandler?.(makeNotif({ channelId: 'debit-ch' }));
    await receivedHandler?.(makeNotif({ channelId: 'rem-ch' }));
    await receivedHandler?.(makeNotif({ channelId: 'alert-ch' }));
    await receivedHandler?.(makeNotif({ title: 'Budget Warning: Food', body: 'Rs 500 debited' }));
    await receivedHandler?.(makeNotif({ title: '', body: '   ' }));
    await receivedHandler?.(makeNotif({ title: 'Chat', body: 'See you at lunch!' }));
    expect(mockOnDebit).not.toHaveBeenCalled();
    expect(mockOnCredit).not.toHaveBeenCalled();
  });

  it('routes external debit/credit notifications and handles seconds, ms, and missing timestamps', async () => {
    const secTs = Math.floor(Date.now() / 1000);
    setup(false);

    await receivedHandler?.(makeNotif({ title: 'HDFC', body: 'Rs. 450 debited from a/c XX1234 at Swiggy', date: secTs }));
    expect(mockOnDebit).toHaveBeenCalledWith(
      'HDFC Rs. 450 debited from a/c XX1234 at Swiggy',
      'user-7',
      { capturedAt: secTs * 1000 }
    );

    await receivedHandler?.(makeNotif({ title: 'Axis', body: 'Rs. 120 debited from a/c XX1234 at Tea', date: null }));
    expect(mockOnDebit).toHaveBeenLastCalledWith(
      'Axis Rs. 120 debited from a/c XX1234 at Tea',
      'user-7',
      undefined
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

  it('ignores stale taps, handles fresh taps and rejections, and cleans up safely', async () => {
    const staleSec = Math.floor((Date.now() - 20 * 60_000) / 1000);
    mockGetLastResp.mockResolvedValueOnce({ notification: makeNotif({ date: staleSec }) });
    const handle = setup(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(mockOnDebit).not.toHaveBeenCalled();

    const freshMs = Date.now() - 60_000;
    mockGetLastResp.mockResolvedValueOnce({ notification: makeNotif({ title: 'ICICI', body: 'Rs. 300 debited from a/c XX9999 at Uber', date: freshMs }) });
    setup(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(mockOnDebit).toHaveBeenCalledWith('ICICI Rs. 300 debited from a/c XX9999 at Uber', 'user-7', { capturedAt: freshMs });

    mockGetLastResp.mockRejectedValueOnce(new Error('last resp err'));
    setup(false);
    await new Promise((r) => setTimeout(r, 0));

    mockSubReceivedRemove.mockImplementationOnce(() => {
      throw new Error('already removed');
    });
    mockSubResponseRemove.mockImplementationOnce(() => {
      throw new Error('already removed too');
    });
    expect(() => handle?.remove()).not.toThrow();
    expect(mockSubResponseRemove).toHaveBeenCalledTimes(1);
  });
});
