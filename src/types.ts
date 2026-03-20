export interface Reminder {
  id: number;
  title: string;
  notes?: string;
  due_date: string;
  repeat_option: 'none' | 'daily' | 'weekly' | 'monthly';
  completed: number;
  last_notified_at?: string;
  created_at: string;
}

export interface AppSettings {
  theme: 'light' | 'dark' | 'orange' | 'system';
  notificationsEnabled: boolean;
  notificationSound: 'default' | 'bell' | 'chime' | 'digital';
}
