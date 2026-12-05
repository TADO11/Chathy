import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabaseClient';
import AuthScreen from './components/AuthScreen';
import ChatListScreen from './components/ChatListScreen';
import ChatView from './components/ChatView';
import type { ChatSummary } from './types';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [openChat, setOpenChat] = useState<ChatSummary | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      if (!s) setOpenChat(null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  if (loading) return <div className="center-screen muted">Loading…</div>;
  if (!session) return <AuthScreen />;
  if (openChat) {
    return <ChatView chat={openChat} me={session.user.id} onBack={() => setOpenChat(null)} />;
  }
  return <ChatListScreen onOpen={setOpenChat} />;
}
