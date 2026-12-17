import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
export const labels = {
  prepare: 'Em preparação',
  live: 'Em andamento',
  review: 'Em revisão',
  done: 'Finalizada',
};
export type Topic = {
  id: string;
  title: string;
  detail: string;
  state: 'open' | 'discussed' | 'later';
};
export type Note = {
  body: string;
  name: string;
  version: number;
  finished: boolean;
};
export type Action = {
  title: string;
  date: string;
  assignee?: string;
  approved: boolean;
};
export type Draft = {
  provider?: 'OpenAI' | 'Gemini';
  fallback?: string;
  messageProvider?: 'OpenAI' | 'Gemini';
  messageFromPreview?: boolean;
  minutes: string;
  message: string;
  tasks: Action[];
  events: Action[];
};
export type Room = {
  phase: keyof typeof labels;
  topics: Topic[];
  attendance?: Record<string, string>;
  readers?: Record<string, string>;
  opening?: Record<string, string>;
  started?: string;
  ended?: string;
  revision: number;
  notes: Record<string, Note>;
  preview?: {
    provider?: 'OpenAI' | 'Gemini';
    fallback?: string;
    format?: number;
    message: string;
    revision: number;
    versions: Record<string, number>;
  };
  draft?: Draft;
  history?: Draft[];
  resumed?: boolean;
};
export type Index = Record<
  string,
  Pick<Room, 'phase' | 'topics'> & { count: number; attendanceCount: number }
>;
export async function command<T = Room>(sid: string, mid: string | null, op: string, payload: object = {}) {
  const { data, error } = await supabase.rpc('meeting_room', {
    mid,
    sid,
    op,
    payload: payload as Json,
  });
  if (error) throw Error(error.message);
  return data as unknown as T;
}
