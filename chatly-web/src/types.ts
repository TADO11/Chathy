export type ChatType = 'direct' | 'group' | 'channel';
export type Role = 'owner' | 'admin' | 'member';
export type MessageKind = 'text' | 'image' | 'video';

export interface Profile {
  id: string;
  username: string;
  display_name: string;
}

export interface ChatSummary {
  id: string;
  type: ChatType;
  title: string;
  handle: string | null;
  invite_code: string | null;
  role: Role;
  last_text: string | null;
  last_kind: MessageKind | null;
  last_at: string | null;
}

export interface Message {
  id: string;
  chat_id: string;
  sender: string;
  sender_name?: string;
  text: string | null;
  kind: MessageKind;
  media_url: string | null;
  created_at: string;
}
