import { useState } from 'react';
import { supabase } from '../supabaseClient';

type Kind = 'direct' | 'group' | 'channel' | 'join' | null;

export default function NewChatModal({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (msg?: string) => void;
}) {
  const [kind, setKind] = useState<Kind>(null);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (kind === 'direct') {
        const { error: e } = await supabase.rpc('create_direct_chat', { p_peer_username: a.trim() });
        if (e) throw e;
      } else if (kind === 'group') {
        const { error: e } = await supabase.rpc('create_group_chat', {
          p_title: a.trim(),
          p_type: 'group',
          p_handle: null,
        });
        if (e) throw e;
      } else if (kind === 'channel') {
        const { error: e } = await supabase.rpc('create_group_chat', {
          p_title: a.trim(),
          p_type: 'channel',
          p_handle: b.trim(),
        });
        if (e) throw e;
      } else if (kind === 'join') {
        const { error: e } = await supabase.rpc('join_chat', { p_code: a.trim() });
        if (e) throw e;
      }
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  if (!kind) {
    return (
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal" onClick={e => e.stopPropagation()}>
          <h3>New…</h3>
          <div className="modal-choices">
            <button onClick={() => setKind('direct')}>New chat</button>
            <button onClick={() => setKind('group')}>New group</button>
            <button onClick={() => setKind('channel')}>New channel</button>
            <button onClick={() => setKind('join')}>Join by @handle / invite</button>
          </div>
          <div className="modal-actions">
            <button onClick={onClose}>Cancel</button>
          </div>
        </div>
      </div>
    );
  }

  const label = {
    direct: 'Username',
    group: 'Group name',
    channel: 'Channel name',
    join: '@handle or invite code',
  }[kind];
  const title = { direct: 'New chat', group: 'New group', channel: 'New channel', join: 'Join' }[kind];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h3>{title}</h3>
        <input value={a} onChange={e => setA(e.target.value)} placeholder={label} autoFocus />
        {kind === 'channel' && (
          <input value={b} onChange={e => setB(e.target.value)} placeholder="Public @handle" />
        )}
        {error && <div className="error-text">{error}</div>}
        <div className="modal-actions">
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy || !a.trim()} onClick={submit}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
