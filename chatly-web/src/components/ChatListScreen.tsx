import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import type { ChatSummary } from '../types';
import NewChatModal from './NewChatModal';

export default function ChatListScreen({ onOpen }: { onOpen: (chat: ChatSummary) => void }) {
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  async function load() {
    const { data, error } = await supabase.rpc('get_my_chats');
    if (!error && data) setChats(data as ChatSummary[]);
  }

  useEffect(() => {
    load();
    const channel = supabase
      .channel('chat-list-updates')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, load)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_members' }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  function flash(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }

  const icon = (t: string) => (t === 'channel' ? '📣' : t === 'group' ? '👥' : '👤');
  const preview = (c: ChatSummary) =>
    c.last_kind === 'image' ? '📷 Photo' : c.last_kind === 'video' ? '🎬 Video' : c.last_text || '';

  return (
    <div className="view">
      <header className="bar">
        <h2>Chatly</h2>
        <div>
          <button className="icon-btn" onClick={() => setShowNew(true)} title="New">
            ＋
          </button>
          <button className="icon-btn" onClick={() => supabase.auth.signOut()} title="Log out">
            ⎋
          </button>
        </div>
      </header>
      <div className="list">
        {chats.length === 0 && <div className="empty">No chats yet. Tap + to start one.</div>}
        {chats.map(c => (
          <div key={c.id} className="chat-row" onClick={() => onOpen(c)}>
            <div className="avatar">{icon(c.type)}</div>
            <div className="chat-meta">
              <div className="chat-title">{c.title}</div>
              <div className="chat-last">{preview(c)}</div>
            </div>
          </div>
        ))}
      </div>
      {showNew && (
        <NewChatModal
          onClose={() => setShowNew(false)}
          onDone={msg => {
            setShowNew(false);
            load();
            if (msg) flash(msg);
          }}
        />
      )}
      {toast && <div className="toast show">{toast}</div>}
    </div>
  );
}
