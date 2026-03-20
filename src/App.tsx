/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { 
  Plus, 
  Bell, 
  CheckCircle2, 
  Circle, 
  Trash2, 
  Settings as SettingsIcon, 
  Calendar, 
  Clock,
  Repeat,
  ChevronRight,
  X,
  Moon,
  Sun,
  Sparkles,
  BarChart3,
  Send
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Reminder, AppSettings } from './types';
import { parseReminder, getMindfulInsights } from './services/geminiService';

export default function App() {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showInsights, setShowInsights] = useState(false);
  
  // Magic Input state
  const [magicInput, setMagicInput] = useState('');
  const [isParsing, setIsParsing] = useState(false);

  // Analytics state
  const [analytics, setAnalytics] = useState({ total: 0, completed: 0, rate: 0 });
  const [insight, setInsight] = useState('');
  const [loadingInsight, setLoadingInsight] = useState(false);
  const [showConfetti, setShowConfetti] = useState<number | null>(null);
  
  // Form state
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [repeat, setRepeat] = useState<Reminder['repeat_option']>('none');

  // Settings state
  const [settings, setSettings] = useState<AppSettings>({
    theme: 'light',
    notificationsEnabled: true,
    notificationSound: 'default'
  });

  const soundUrls = {
    default: 'https://cdn.freesound.org/previews/219/219244_4082826-lq.mp3',
    bell: 'https://cdn.freesound.org/previews/339/339810_5121236-lq.mp3',
    chime: 'https://cdn.freesound.org/previews/263/263125_4486188-lq.mp3',
    digital: 'https://cdn.freesound.org/previews/352/352651_6454438-lq.mp3'
  };

  const playSound = (soundKey: keyof typeof soundUrls) => {
    try {
      const audio = new Audio(soundUrls[soundKey]);
      audio.volume = 0.5;
      const playPromise = audio.play();
      
      if (playPromise !== undefined) {
        playPromise.catch(e => {
          console.warn('Playback prevented or source failed:', e);
        });
      }
    } catch (err) {
      console.error('Audio initialization failed:', err);
    }
  };

  const fetchReminders = useCallback(async () => {
    try {
      const res = await fetch('/api/reminders');
      const data = await res.json();
      setReminders(data);
      
      // Fetch analytics too
      const anaRes = await fetch('/api/analytics');
      const anaData = await anaRes.json();
      setAnalytics(anaData);
    } catch (err) {
      console.error('Failed to fetch reminders:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/settings');
      const data = await res.json();
      if (data.theme) {
        setSettings({
          theme: data.theme as any,
          notificationsEnabled: data.notificationsEnabled === 'true',
          notificationSound: (data.notificationSound as any) || 'default'
        });
      }
    } catch (err) {
      console.error('Failed to fetch settings:', err);
    }
  }, []);

  useEffect(() => {
    fetchReminders();
    fetchSettings();
  }, [fetchReminders, fetchSettings]);

  // Check for due reminders
  useEffect(() => {
    const checkReminders = async () => {
      const now = new Date();
      
      for (const reminder of reminders) {
        if (reminder.completed) continue;

        const due = new Date(reminder.due_date);
        const lastNotified = reminder.last_notified_at ? new Date(reminder.last_notified_at) : null;

        // If due now or in the past, and not notified recently (within the last hour for the same reminder)
        // This handles both "just became due" and "missed while app was closed"
        if (due <= now) {
          const isRecentlyNotified = lastNotified && (now.getTime() - lastNotified.getTime() < 3600000);
          
          if (!isRecentlyNotified) {
            // Trigger notification
            if (settings.notificationsEnabled) {
              playSound(settings.notificationSound);
              if ("Notification" in window && Notification.permission === "granted") {
                new Notification("Reminder", { 
                  body: reminder.title,
                  icon: '/favicon.ico', // Optional: add an icon if available
                  tag: `reminder-${reminder.id}` // Prevent duplicate notifications for same reminder
                });
              } else {
                // Fallback for no permission or mobile
                console.log(`REMINDER: ${reminder.title}`);
              }
            }

            // Mark as notified in DB
            try {
              await fetch(`/api/reminders/${reminder.id}/notified`, { method: 'PATCH' });
              // Update local state to prevent immediate re-trigger
              setReminders(prev => prev.map(r => 
                r.id === reminder.id ? { ...r, last_notified_at: now.toISOString() } : r
              ));
            } catch (err) {
              console.error('Failed to update notified status:', err);
            }
          }
        }
      }
    };

    // Check every 10 seconds for better accuracy
    const interval = setInterval(checkReminders, 10000);
    // Also check immediately on mount/reminders update
    checkReminders();

    return () => clearInterval(interval);
  }, [reminders, settings.notificationsEnabled, settings.notificationSound]);

  const handleMagicCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!magicInput.trim()) return;

    setIsParsing(true);
    const parsed = await parseReminder(magicInput);
    setIsParsing(false);

    if (parsed) {
      setTitle(parsed.title);
      setNotes(parsed.notes || '');
      setDueDate(parsed.dueDate.split('T')[0]);
      setDueTime(parsed.dueTime);
      setRepeat(parsed.repeat);
      setMagicInput('');
    }
  };

  const fetchInsights = async () => {
    setLoadingInsight(true);
    const text = await getMindfulInsights(reminders, analytics.rate);
    setInsight(text || '');
    setLoadingInsight(false);
  };

  useEffect(() => {
    if (showInsights && !insight) {
      fetchInsights();
    }
  }, [showInsights]);

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !dueDate || !dueTime) return;

    const fullDueDate = new Date(`${dueDate}T${dueTime}`).toISOString();

    try {
      const res = await fetch('/api/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, notes, due_date: fullDueDate, repeat_option: repeat }),
      });
      if (res.ok) {
        setTitle('');
        setNotes('');
        setDueDate('');
        setDueTime('');
        setRepeat('none');
        setIsAdding(false);
        fetchReminders();
      }
    } catch (err) {
      console.error('Failed to add reminder:', err);
    }
  };

  const toggleComplete = async (id: number, currentStatus: number) => {
    try {
      const newStatus = !currentStatus;
      if (newStatus) {
        setShowConfetti(id);
        setTimeout(() => setShowConfetti(null), 2000);
      }
      await fetch(`/api/reminders/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ completed: newStatus }),
      });
      fetchReminders();
    } catch (err) {
      console.error('Failed to toggle completion:', err);
    }
  };

  const deleteReminder = async (id: number) => {
    try {
      await fetch(`/api/reminders/${id}`, { method: 'DELETE' });
      fetchReminders();
    } catch (err) {
      console.error('Failed to delete reminder:', err);
    }
  };

  const updateSetting = async (key: string, value: string) => {
    try {
      await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, value }),
      });
      fetchSettings();
    } catch (err) {
      console.error('Failed to update setting:', err);
    }
  };

  const requestNotificationPermission = () => {
    if ("Notification" in window) {
      Notification.requestPermission();
    }
  };

  const getThemeClasses = () => {
    switch (settings.theme) {
      case 'dark':
        return {
          bg: 'bg-zinc-950 text-zinc-100',
          card: 'bg-zinc-900 border-zinc-800 hover:border-indigo-500/30',
          header: 'from-indigo-400 to-violet-400',
          accent: 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-500/30',
          input: 'bg-zinc-900 border-zinc-800 text-zinc-100 focus:border-indigo-500/50',
          secondaryBtn: 'bg-zinc-900 hover:bg-zinc-800 text-zinc-400',
          badge: 'bg-zinc-800 text-zinc-400'
        };
      case 'orange':
        return {
          bg: 'bg-[#FFFBF7] text-[#333333]',
          card: 'bg-white border-orange-100 hover:border-orange-300 shadow-md shadow-orange-100/50',
          header: 'from-[#FF6B00] to-[#FF4500]',
          accent: 'bg-[#FF6B00] hover:bg-[#E65F00] shadow-orange-500/30',
          input: 'bg-white border-orange-100 text-[#333333] shadow-lg shadow-orange-100/50 focus:border-orange-500/50',
          secondaryBtn: 'bg-white hover:bg-orange-50 text-orange-600 shadow-sm border border-orange-50',
          badge: 'bg-orange-50 text-orange-700'
        };
      default:
        return {
          bg: 'bg-zinc-50 text-zinc-900',
          card: 'bg-white border-zinc-100 hover:border-indigo-500/20 shadow-md shadow-zinc-200/30',
          header: 'from-indigo-600 to-violet-600',
          accent: 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-500/30',
          input: 'bg-white border-zinc-100 text-zinc-900 shadow-lg shadow-zinc-200/50 focus:border-indigo-500/50',
          secondaryBtn: 'bg-white hover:bg-zinc-100 text-zinc-500 shadow-sm',
          badge: 'bg-zinc-100 text-zinc-500'
        };
    }
  };

  const theme = getThemeClasses();

  return (
    <div className={`min-h-screen transition-colors duration-500 ${theme.bg}`}>
      <div className="max-w-2xl mx-auto px-6 py-16">
        {/* Header */}
        <header className="flex items-center justify-between mb-10 px-2">
          <motion.div 
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          >
            <h1 className={`text-5xl font-bold tracking-tight bg-gradient-to-r ${theme.header} bg-clip-text text-transparent`}>Mindful</h1>
            <p className="text-zinc-500 mt-2 text-lg font-medium">Stay on top of your day.</p>
          </motion.div>
          <div className="flex gap-3">
            <motion.button 
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.9 }}
              onClick={() => setShowInsights(true)}
              className={`p-3 rounded-2xl transition-all ${theme.secondaryBtn}`}
              title="Insights"
            >
              <BarChart3 size={22} />
            </motion.button>
            <motion.button 
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.9 }}
              onClick={() => setShowSettings(true)}
              className={`p-3 rounded-2xl transition-all ${theme.secondaryBtn}`}
              title="Settings"
            >
              <SettingsIcon size={22} />
            </motion.button>
          </div>
        </header>

        {/* Main Card Container */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className={`rounded-[3rem] p-8 sm:p-10 shadow-2xl transition-all duration-500 ${
            settings.theme === 'dark' ? 'bg-zinc-900/50 border border-zinc-800' : 'bg-white shadow-zinc-200/60'
          }`}
        >
          {/* Progress Bar */}
          <div className="mb-10">
            <div className="flex justify-between items-end mb-3 px-1">
              <span className="text-xs font-bold text-zinc-400 uppercase tracking-widest">Daily Progress</span>
              <span className={`text-sm font-bold ${settings.theme === 'orange' ? 'text-orange-600' : 'text-indigo-600'}`}>{analytics.rate}%</span>
            </div>
            <div className={`h-2.5 w-full rounded-full overflow-hidden ${settings.theme === 'dark' ? 'bg-zinc-800' : 'bg-zinc-100'}`}>
              <motion.div 
                initial={{ width: 0 }}
                animate={{ width: `${analytics.rate}%` }}
                transition={{ duration: 1, ease: "circOut" }}
                className={`h-full bg-gradient-to-r ${theme.header}`}
              />
            </div>
          </div>

          {/* Magic Input Section */}
          <div className="mb-12">
            <form onSubmit={handleMagicCreate} className="relative group">
              <div className={`absolute left-5 top-1/2 -translate-y-1/2 transition-transform group-focus-within:scale-110 ${settings.theme === 'orange' ? 'text-orange-500' : 'text-indigo-500'}`}>
                <Sparkles size={22} className={isParsing ? 'animate-pulse' : ''} />
              </div>
              <input 
                type="text"
                value={magicInput}
                onChange={(e) => setMagicInput(e.target.value)}
                placeholder="Magic create: 'Call Mom tomorrow at 10am'"
                className={`w-full pl-14 pr-14 py-5 rounded-[2rem] border-2 outline-none transition-all text-lg ${
                  settings.theme === 'dark' 
                    ? 'bg-zinc-950 border-zinc-800 text-zinc-100 focus:border-indigo-500/50' 
                    : 'bg-zinc-50 border-zinc-100 text-zinc-900 focus:border-indigo-500/30'
                }`}
              />
              <button 
                type="submit"
                disabled={isParsing || !magicInput.trim()}
                className={`absolute right-4 top-1/2 -translate-y-1/2 p-2.5 text-white rounded-2xl disabled:opacity-50 transition-all shadow-lg ${theme.accent}`}
              >
                {isParsing ? <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Send size={20} />}
              </button>
            </form>
            <div className="flex items-center gap-2 mt-3 px-6">
              <div className={`w-1.5 h-1.5 rounded-full animate-pulse ${settings.theme === 'orange' ? 'bg-orange-500' : 'bg-indigo-500'}`} />
              <p className="text-[10px] text-zinc-400 uppercase tracking-widest font-bold">Gemini Intelligence Active</p>
            </div>
          </div>

          {/* Reminder List */}
          <main className="relative">
            <div className="flex items-center justify-between mb-6 px-2">
              <h2 className="text-xl font-bold">Upcoming</h2>
              <motion.button 
                whileHover={{ scale: 1.05, y: -2 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setIsAdding(true)}
                className={`${theme.accent} text-white px-5 py-2.5 rounded-2xl shadow-lg transition-all text-sm font-bold flex items-center gap-2`}
              >
                <Plus size={18} />
                New Task
              </motion.button>
            </div>

            {loading ? (
              <div className="flex flex-col items-center justify-center py-20 gap-4">
                <div className={`w-10 h-10 rounded-full border-4 border-t-transparent animate-spin ${settings.theme === 'orange' ? 'border-orange-600' : 'border-indigo-600'}`} />
                <p className="text-zinc-500 text-sm font-medium animate-pulse">Syncing...</p>
              </div>
            ) : reminders.length === 0 ? (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className={`text-center py-20 border-2 border-dashed rounded-[2.5rem] ${settings.theme === 'dark' ? 'border-zinc-800 bg-zinc-950/30' : 'border-zinc-100 bg-zinc-50/30'}`}
              >
                <Bell className={`mx-auto mb-4 ${settings.theme === 'orange' ? 'text-orange-300' : 'text-zinc-300'}`} size={32} />
                <h3 className="text-lg font-bold mb-1">All Clear</h3>
                <p className="text-zinc-400 text-sm">Your schedule is peacefully quiet.</p>
              </motion.div>
            ) : (
              <div className="grid gap-4">
                <AnimatePresence mode="popLayout">
                  {reminders.map((reminder, index) => (
                    <motion.div
                      key={reminder.id}
                      layout
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className={`group flex items-center gap-5 p-5 rounded-[2rem] border-2 transition-all relative overflow-hidden ${
                        settings.theme === 'dark' 
                          ? 'bg-zinc-950 border-zinc-800 hover:border-indigo-500/20' 
                          : 'bg-white border-zinc-50 hover:border-indigo-500/10 shadow-sm'
                      }`}
                    >
                      {/* ... rest of reminder card content ... */}
                      {showConfetti === reminder.id && (
                        <motion.div 
                          initial={{ opacity: 0 }}
                          animate={{ opacity: [0, 1, 0] }}
                          className="absolute inset-0 pointer-events-none flex items-center justify-center"
                        >
                          {[...Array(12)].map((_, i) => (
                            <motion.div
                              key={i}
                              initial={{ scale: 0, x: 0, y: 0 }}
                              animate={{ 
                                scale: [0, 1, 0],
                                x: (Math.random() - 0.5) * 200,
                                y: (Math.random() - 0.5) * 200,
                                rotate: Math.random() * 360
                              }}
                              transition={{ duration: 0.8, ease: "easeOut" }}
                              className={`w-2 h-2 rounded-full ${settings.theme === 'orange' ? 'bg-orange-500' : 'bg-indigo-500'}`}
                            />
                          ))}
                        </motion.div>
                    )}

                    <motion.button 
                      whileHover={{ scale: 1.2 }}
                      whileTap={{ scale: 0.8 }}
                      onClick={() => toggleComplete(reminder.id, reminder.completed)}
                      className="relative flex items-center justify-center z-10"
                    >
                      <AnimatePresence mode="wait">
                        {reminder.completed ? (
                          <motion.div
                            key="completed"
                            initial={{ scale: 0, rotate: -90 }}
                            animate={{ scale: 1, rotate: 0 }}
                            exit={{ scale: 0, rotate: 90 }}
                          >
                            <CheckCircle2 className={settings.theme === 'orange' ? 'text-orange-600' : 'text-indigo-600'} size={28} />
                          </motion.div>
                        ) : (
                          <motion.div
                            key="pending"
                            initial={{ scale: 0 }}
                            animate={{ scale: 1 }}
                            exit={{ scale: 0 }}
                          >
                            <Circle className="text-zinc-200 group-hover:text-indigo-400 transition-colors" size={28} />
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.button>
                    
                    <div className="flex-1 min-w-0 z-10">
                      <h4 className="text-lg font-bold truncate relative inline-block">
                        <span className={`transition-all duration-500 ${reminder.completed ? 'text-zinc-400' : ''}`}>
                          {reminder.title}
                        </span>
                        {reminder.completed === 1 && (
                          <motion.div 
                            initial={{ width: 0 }}
                            animate={{ width: '100%' }}
                            transition={{ duration: 0.4, ease: "easeInOut" }}
                            className={`absolute left-0 top-1/2 h-0.5 -translate-y-1/2 ${settings.theme === 'orange' ? 'bg-orange-500' : 'bg-indigo-500'}`}
                          />
                        )}
                      </h4>
                      {reminder.notes && (
                        <p className={`text-xs mt-1 truncate font-medium ${
                          reminder.completed ? 'text-zinc-600' : 'text-zinc-500'
                        }`}>
                          {reminder.notes}
                        </p>
                      )}
                      <div className="flex items-center gap-3 mt-3">
                        <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${theme.badge}`}>
                          <Clock size={10} />
                          {new Date(reminder.due_date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                        <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${theme.badge}`}>
                          <Calendar size={10} />
                          {new Date(reminder.due_date).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                        </div>
                        {reminder.repeat_option !== 'none' && (
                          <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${settings.theme === 'orange' ? 'bg-orange-50 text-orange-600' : 'bg-indigo-50 text-indigo-600'}`}>
                            <Repeat size={10} />
                            {reminder.repeat_option}
                          </div>
                        )}
                      </div>
                    </div>

                    <motion.button 
                      whileHover={{ scale: 1.1, color: '#ef4444' }}
                      whileTap={{ scale: 0.9 }}
                      onClick={() => deleteReminder(reminder.id)}
                      className="opacity-0 group-hover:opacity-100 p-2 text-zinc-300 transition-all z-10"
                    >
                      <Trash2 size={20} />
                    </motion.button>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            )}
          </main>
        </motion.div>

        {/* Add Modal */}
        <AnimatePresence>
          {isAdding && (
            <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
              <motion.div 
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                className={`w-full max-w-md rounded-t-3xl sm:rounded-3xl p-8 shadow-2xl ${
                  settings.theme === 'dark' ? 'bg-zinc-900' : 'bg-white'
                }`}
              >
                <div className="flex justify-between items-center mb-6">
                  <h2 className="text-2xl font-bold">New Reminder</h2>
                  <button onClick={() => setIsAdding(false)} className="p-2 hover:bg-zinc-100 rounded-full transition-colors">
                    <X size={20} />
                  </button>
                </div>

                <form onSubmit={handleAddReminder} className="space-y-6">
                  <div>
                    <label className="block text-sm font-medium text-zinc-500 mb-2 uppercase tracking-wider">What's the task?</label>
                    <input 
                      autoFocus
                      type="text" 
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Drink water, Call Mom"
                      className={`w-full px-4 py-3 rounded-2xl border focus:ring-2 focus:ring-indigo-500 outline-none transition-all ${
                        settings.theme === 'dark' ? 'bg-zinc-800 border-zinc-700' : 'bg-zinc-50 border-zinc-200'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-zinc-500 mb-2 uppercase tracking-wider">Notes (Optional)</label>
                    <textarea 
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Add more details..."
                      rows={2}
                      className={`w-full px-4 py-3 rounded-2xl border focus:ring-2 focus:ring-indigo-500 outline-none transition-all resize-none ${
                        settings.theme === 'dark' ? 'bg-zinc-800 border-zinc-700' : 'bg-zinc-50 border-zinc-200'
                      }`}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-zinc-500 mb-2 uppercase tracking-wider">Date</label>
                      <input 
                        type="date" 
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className={`w-full px-4 py-3 rounded-2xl border focus:ring-2 focus:ring-indigo-500 outline-none transition-all ${
                          settings.theme === 'dark' ? 'bg-zinc-800 border-zinc-700' : 'bg-zinc-50 border-zinc-200'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-zinc-500 mb-2 uppercase tracking-wider">Time</label>
                      <input 
                        type="time" 
                        value={dueTime}
                        onChange={(e) => setDueTime(e.target.value)}
                        className={`w-full px-4 py-3 rounded-2xl border focus:ring-2 focus:ring-indigo-500 outline-none transition-all ${
                          settings.theme === 'dark' ? 'bg-zinc-800 border-zinc-700' : 'bg-zinc-50 border-zinc-200'
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-zinc-500 mb-2 uppercase tracking-wider">Repeat</label>
                    <div className="flex flex-wrap gap-2">
                      {['none', 'daily', 'weekly', 'monthly'].map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setRepeat(opt as any)}
                          className={`px-4 py-2 rounded-xl text-sm font-medium capitalize transition-all ${
                            repeat === opt 
                              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20' 
                              : (settings.theme === 'dark' ? 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200')
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button 
                    type="submit"
                    className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-4 rounded-2xl shadow-xl shadow-indigo-500/20 transition-all active:scale-95 mt-4"
                  >
                    Create Reminder
                  </button>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Insights Modal */}
        <AnimatePresence>
          {showInsights && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
              <motion.div 
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className={`w-full max-w-md rounded-3xl p-8 shadow-2xl ${
                  settings.theme === 'dark' ? 'bg-zinc-900' : 'bg-white'
                }`}
              >
                <div className="flex justify-between items-center mb-8">
                  <h2 className="text-2xl font-bold">Mindful Insights</h2>
                  <button onClick={() => setShowInsights(false)} className="p-2 hover:bg-zinc-100 rounded-full transition-colors">
                    <X size={20} />
                  </button>
                </div>

                <div className="space-y-8">
                  <div className="grid grid-cols-2 gap-4">
                    <div className={`p-6 rounded-3xl border ${settings.theme === 'dark' ? 'bg-zinc-800 border-zinc-700' : 'bg-zinc-50 border-zinc-100'}`}>
                      <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-1">Completion</p>
                      <p className="text-3xl font-bold text-indigo-600">{analytics.rate}%</p>
                    </div>
                    <div className={`p-6 rounded-3xl border ${settings.theme === 'dark' ? 'bg-zinc-800 border-zinc-700' : 'bg-zinc-50 border-zinc-100'}`}>
                      <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-1">Total Tasks</p>
                      <p className="text-3xl font-bold">{analytics.total}</p>
                    </div>
                  </div>

                  <section>
                    <h3 className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-4 flex items-center gap-2">
                      <Sparkles size={14} className="text-indigo-500" />
                      AI Suggestion
                    </h3>
                    <div className={`p-6 rounded-3xl border italic ${
                      settings.theme === 'dark' ? 'bg-indigo-900/10 border-indigo-900/30 text-indigo-200' : 'bg-indigo-50 border-indigo-100 text-indigo-900'
                    }`}>
                      {loadingInsight ? (
                        <div className="flex items-center gap-3">
                          <div className="w-4 h-4 border-2 border-indigo-600/30 border-t-indigo-600 rounded-full animate-spin" />
                          <span className="text-sm not-italic">Analyzing patterns...</span>
                        </div>
                      ) : (
                        <p className="text-sm leading-relaxed">"{insight}"</p>
                      )}
                    </div>
                  </section>

                  <button 
                    onClick={fetchInsights}
                    className="w-full py-3 rounded-2xl text-sm font-medium border border-zinc-200 hover:bg-zinc-50 transition-all"
                  >
                    Refresh Insights
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Settings Modal */}
        <AnimatePresence>
          {showSettings && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
              <motion.div 
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className={`w-full max-w-md rounded-3xl p-8 shadow-2xl ${
                  settings.theme === 'dark' ? 'bg-zinc-900' : 'bg-white'
                }`}
              >
                <div className="flex justify-between items-center mb-8">
                  <h2 className="text-2xl font-bold">Settings</h2>
                  <button onClick={() => setShowSettings(false)} className="p-2 hover:bg-zinc-100 rounded-full transition-colors">
                    <X size={20} />
                  </button>
                </div>

                <div className="space-y-8">
                  <section>
                    <h3 className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-4">Appearance</h3>
                    <div className="grid grid-cols-3 gap-3">
                      <button 
                        onClick={() => updateSetting('theme', 'light')}
                        className={`flex flex-col items-center justify-center gap-2 p-4 rounded-2xl border transition-all ${
                          settings.theme === 'light' 
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-600' 
                            : 'border-zinc-200 hover:border-zinc-300'
                        }`}
                      >
                        <Sun size={18} />
                        <span className="text-xs font-medium">Light</span>
                      </button>
                      <button 
                        onClick={() => updateSetting('theme', 'orange')}
                        className={`flex flex-col items-center justify-center gap-2 p-4 rounded-2xl border transition-all ${
                          settings.theme === 'orange' 
                            ? 'border-orange-600 bg-orange-50 text-orange-600' 
                            : 'border-zinc-200 hover:border-zinc-300'
                        }`}
                      >
                        <Sparkles size={18} />
                        <span className="text-xs font-medium">Orange</span>
                      </button>
                      <button 
                        onClick={() => updateSetting('theme', 'dark')}
                        className={`flex flex-col items-center justify-center gap-2 p-4 rounded-2xl border transition-all ${
                          settings.theme === 'dark' 
                            ? 'border-indigo-600 bg-indigo-900/20 text-indigo-400' 
                            : 'border-zinc-200 hover:border-zinc-300'
                        }`}
                      >
                        <Moon size={18} />
                        <span className="text-xs font-medium">Dark</span>
                      </button>
                    </div>
                  </section>

                  <section>
                    <h3 className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-4">Notifications</h3>
                    <div className={`flex items-center justify-between p-4 rounded-2xl border ${settings.theme === 'dark' ? 'border-zinc-800' : 'border-zinc-100'}`}>
                      <div className="flex items-center gap-3">
                        <Bell size={18} className="text-zinc-400" />
                        <span className="font-medium">Push Notifications</span>
                      </div>
                      <button 
                        onClick={() => {
                          const newVal = !settings.notificationsEnabled;
                          updateSetting('notificationsEnabled', newVal.toString());
                          if (newVal) requestNotificationPermission();
                        }}
                        className={`w-12 h-6 rounded-full transition-colors relative ${
                          settings.notificationsEnabled ? (settings.theme === 'orange' ? 'bg-orange-600' : 'bg-indigo-600') : 'bg-zinc-300'
                        }`}
                      >
                        <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${
                          settings.notificationsEnabled ? 'left-7' : 'left-1'
                        }`} />
                      </button>
                    </div>
                  </section>

                  <section>
                    <h3 className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-4">Notification Sound</h3>
                    <div className="grid grid-cols-2 gap-3">
                      {(['default', 'bell', 'chime', 'digital'] as const).map((sound) => (
                        <button
                          key={sound}
                          onClick={() => {
                            updateSetting('notificationSound', sound);
                            playSound(sound);
                          }}
                          className={`flex items-center justify-center gap-2 p-3 rounded-2xl border transition-all capitalize text-sm font-medium ${
                            settings.notificationSound === sound
                              ? (settings.theme === 'orange' ? 'border-orange-600 bg-orange-50 text-orange-600' : 'border-indigo-600 bg-indigo-50 text-indigo-600')
                              : 'border-zinc-200 hover:border-zinc-300'
                          }`}
                        >
                          <Clock size={16} />
                          {sound}
                        </button>
                      ))}
                    </div>
                  </section>

                  <section>
                    <h3 className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-4">About</h3>
                    <div className="text-sm text-zinc-500 space-y-2">
                      <p>Mindful Reminders v1.0.0</p>
                      <p>Crafted for focus and productivity.</p>
                    </div>
                  </section>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
