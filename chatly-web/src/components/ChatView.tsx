import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { supabase } from '../supabaseClient';
import type { ChatSummary, Message } from '../types';

const EMOJIS = [
  '😀', '😁', '😂', '🤣', '😊', '😍', '😘', '😜', '🤔', '😎',
  '😭', '😡', '🥳', '😴', '😇', '🤯', '🙃', '😅', '🙌', '👍',
  '👎', '👏', '🙏', '👋', '🤝', '❤️', '🔥', '✨', '💯', '🎉',
];

export default function ChatView({
  chat,
  me,
  onBack,
}: {
  chat: ChatSummary;
  me: string;
  onBack: () => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const canPost = chat.type !== 'channel' || chat.role === 'owner' || chat.role === 'admin';

  function flash(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }

  useEffect(() => {
    let active = true;
    supabase
      .from('messages')
      .select('*, profiles(display_name)')
      .eq('chat_id', chat.id)
      .order('created_at', { ascending: true })
      .limit(50)
      .then(({ data, error }) => {
        if (!active || error || !data) return;
        setMessages(
          data.map((m: any) => ({ ...m, sender_name: m.profiles?.display_name })) as Message[]
        );
      });

    const channel = supabase
      .channel(`chat-${chat.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `chat_id=eq.${chat.id}` },
        payload => {
          const m = payload.new as Message;
          setMessages(prev => (prev.some(x => x.id === m.id) ? prev : [...prev, m]));
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [chat.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  async function send() {
    const t = text.trim();
    if (!t) return;
    setText('');
    const { error } = await supabase.from('messages').insert({ chat_id: chat.id, sender: me, text: t, kind: 'text' });
    if (error) flash(error.message);
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const kind = file.type.startsWith('video/') ? 'video' : 'image';
      const path = `${chat.id}/${crypto.randomUUID()}-${file.name}`;
      const { error: upErr } = await supabase.storage.from('media').upload(path, file);
      if (upErr) throw upErr;
      const { data } = supabase.storage.from('media').getPublicUrl(path);
      const { error } = await supabase
        .from('messages')
        .insert({ chat_id: chat.id, sender: me, kind, media_url: data.publicUrl });
      if (error) throw error;
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function addMember() {
    const username = window.prompt('Username to add');
    if (!username) return;
    const { error } = await supabase.rpc('add_chat_member', { p_chat_id: chat.id, p_username: username.trim() });
    flash(error ? error.message : 'Added');
  }

  function showInvite() {
    const bits = [
      chat.invite_code ? `Invite code: ${chat.invite_code}` : null,
      chat.handle ? `Public: @${chat.handle}` : null,
    ].filter(Boolean);
    flash(bits.join(' · ') || 'No invite info');
  }

  return (
    <div className="view">
      <header className="bar">
        <button className="icon-btn" onClick={onBack}>
          ←
        </button>
        <h2>{chat.title}</h2>
        <div>
          {chat.invite_code && (
            <button className="icon-btn" title="Add member" onClick={addMember}>
              ＋👤
            </button>
          )}
          {chat.invite_code && (
            <button className="icon-btn" title="Invite link" onClick={showInvite}>
              🔗
            </button>
          )}
        </div>
      </header>
      <div className="messages">
        {messages.map(m => (
          <div key={m.id} className={`bubble-row ${m.sender === me ? 'mine' : 'theirs'}`}>
            <div className={`bubble ${m.sender === me ? 'mine' : 'theirs'}`}>
              {chat.type !== 'direct' && m.sender !== me && (
                <span className="sender-name">{m.sender_name}</span>
              )}
              {m.kind === 'image' && <img src={m.media_url || ''} loading="lazy" alt="" />}
              {m.kind === 'video' && (
                <a className="video-card" href={m.media_url || ''} target="_blank" rel="noreferrer">
                  ▶
                </a>
              )}
              {m.kind === 'text' && <span>{m.text}</span>}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      {showEmoji && (
        <div className="emoji-panel">
          {EMOJIS.map(e => (
            <span key={e} onClick={() => setText(t => t + e)}>
              {e}
            </span>
          ))}
        </div>
      )}
      {canPost ? (
        <div className="compose">
          <button className="icon-btn" onClick={() => fileInput.current?.click()} disabled={uploading}>
            📎
          </button>
          <button className="icon-btn" onClick={() => setShowEmoji(s => !s)}>
            🙂
          </button>
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && send()}
            placeholder="Message"
          />
          <button className="icon-btn send" onClick={send}>
            ➤
          </button>
          <input ref={fileInput} type="file" accept="image/*,video/*" style={{ display: 'none' }} onChange={onFile} />
        </div>
      ) : (
        <div className="muted" style={{ padding: 14 }}>
          Only admins can post in this channel
        </div>
      )}
      {toast && <div className="toast show">{toast}</div>}
    </div>
  );
}
