/**
 * @file useNotificationsController.ts
 * @description State, API synchronization, filtering, grouping, and preference actions for the Notifications hub.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '../context/auth/AuthContext';
import { useAlert } from '../context/alert/AlertContext';
import { useUpdate } from '../context/update/UpdateContext';
import { apiRequest, ApiError } from '../services/api';
import { APP_UPDATE_ROUTE } from '../services/appUpdate';
import { getNotificationSoundEnabled, setNotificationSoundEnabled } from '../services/notifications/alerts/notifications';
import {
  getBucketLabel,
  MONEY_TYPES,
  NOTIFICATION_ROUTES,
  type InboxFilter,
  type InboxTab,
  type NotificationItem,
  type NotificationPreference,
} from '../components/notifications/notificationMeta';

/** Controller hook managing notification inbox data, chronological sections, and preference mutations. */
export function useNotificationsController() {
  const { userId } = useAuth();
  const { showAlert } = useAlert();
  const router = useRouter();
  const { openPrompt } = useUpdate();

  const [tab, setTab] = useState<InboxTab>('inbox');
  const [filter, setFilter] = useState<InboxFilter>('ALL');
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [prefs, setPrefs] = useState<NotificationPreference[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const base = `/notifications/user/${userId}`;

  useEffect(() => {
    void getNotificationSoundEnabled().then(setSoundEnabled).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const [inbox, preferences] = await Promise.all([
        apiRequest<{ items?: NotificationItem[]; unreadCount?: number }>(`${base}?limit=50`),
        apiRequest<NotificationPreference[]>(`${base}/preferences`),
      ]);
      setItems(inbox?.items ?? []);
      setUnread(inbox?.unreadCount ?? 0);
      setPrefs(Array.isArray(preferences) ? preferences : []);
    } catch {
      // Keep current view; pull to refresh tries again.
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId, base]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const refresh = useCallback(() => {
    setRefreshing(true);
    void load();
  }, [load]);

  const handleToggleSound = useCallback(async (val: boolean) => {
    Haptics.selectionAsync().catch(() => {});
    setSoundEnabled(val);
    await setNotificationSoundEnabled(val);
  }, []);

  const markRead = useCallback(async (ids: number[]) => {
    try {
      await apiRequest(`${base}/read`, { method: 'POST', body: JSON.stringify({ ids }) });
    } catch {
      // Next refresh reconciles state.
    }
    void load();
  }, [base, load]);

  const clearNotification = useCallback(async (id: number) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target && !target.read) setUnread((u) => Math.max(0, u - 1));
      return prev.filter((i) => i.id !== id);
    });
    try {
      await apiRequest(`${base}/${id}`, { method: 'DELETE' });
    } catch {
      // Offline fallback; next refresh reconciles.
    }
  }, [base]);

  const clearAllNotifications = useCallback(() => {
    showAlert(
      'Clear inbox?',
      'All saved notifications will be removed from your inbox.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear all',
          style: 'destructive',
          onPress: async () => {
            setItems([]);
            setUnread(0);
            try {
              await apiRequest(base, { method: 'DELETE' });
            } catch {
              // Offline fallback
            }
            void load();
          },
        },
      ],
      'destructive'
    );
  }, [base, load, showAlert]);

  const openNotification = useCallback(async (item: NotificationItem) => {
    if (!item.read) await markRead([item.id]);
    if (item.route === APP_UPDATE_ROUTE) {
      openPrompt();
      return;
    }
    const target = item.route ? NOTIFICATION_ROUTES[item.route] : undefined;
    if (target) router.replace(target);
  }, [openPrompt, router, markRead]);

  const togglePreference = useCallback(async (type: string, enabled: boolean) => {
    const next = prefs.map((p) => (p.type === type ? { ...p, enabled } : p));
    setPrefs(next);
    try {
      await apiRequest(`${base}/preferences`, {
        method: 'PUT',
        body: JSON.stringify({ disabledTypes: next.filter((p) => !p.enabled).map((p) => p.type) }),
      });
    } catch (e) {
      showAlert('Could not save', e instanceof ApiError ? e.message : 'Check your connection and try again.', undefined, 'error');
      void load();
    }
  }, [base, load, prefs, showAlert]);

  const sendTest = useCallback(async () => {
    try {
      await apiRequest(`${base}/test`, { method: 'POST' });
      showAlert('Test alert sent', 'It should appear here and in your notification tray shortly.', undefined, 'success');
      void load();
    } catch (e) {
      showAlert('Could not send', e instanceof ApiError ? e.message : 'Check your connection and try again.', undefined, 'error');
    }
  }, [base, load, showAlert]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (filter === 'UNREAD') return !item.read;
      if (filter === 'MONEY') return MONEY_TYPES.has((item.type || '').toUpperCase());
      if (filter === 'UPDATES') return !MONEY_TYPES.has((item.type || '').toUpperCase());
      return true;
    });
  }, [items, filter]);

  const sections = useMemo(() => {
    const order = ['Today', 'Yesterday', 'This week', 'Earlier'];
    const map = new Map<string, NotificationItem[]>();
    for (const item of filteredItems) {
      const bucket = getBucketLabel(item.createdAt);
      const list = map.get(bucket) || [];
      list.push(item);
      map.set(bucket, list);
    }
    return order
      .filter((key) => map.has(key))
      .map((title) => ({ title, data: map.get(title)! }));
  }, [filteredItems]);

  const tabs = useMemo(
    () => [
      { key: 'inbox' as const, label: 'Inbox', count: unread > 0 ? unread : undefined },
      { key: 'preferences' as const, label: 'Preferences' },
    ],
    [unread]
  );

  return {
    tab,
    setTab,
    filter,
    setFilter,
    items,
    unread,
    prefs,
    soundEnabled,
    loading,
    refreshing,
    filteredItems,
    sections,
    tabs,
    refresh,
    handleToggleSound,
    markRead,
    clearNotification,
    clearAllNotifications,
    openNotification,
    togglePreference,
    sendTest,
  };
}
