import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';

export type BirthdayNotification = Tables<'notificacoes_aniversarios'>;

export function useBirthdayNotifications() {
  const queryClient = useQueryClient();

  const { data: notifications = [], isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['notificacoes_aniversarios'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('notificacoes_aniversarios')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      return data as BirthdayNotification[];
    },
  });

  const unreadCount = notifications.filter(n => !n.lida).length;

  const markAsRead = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('notificacoes_aniversarios')
        .update({ lida: true })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notificacoes_aniversarios'] }),
  });

  const markAllAsRead = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('notificacoes_aniversarios')
        .update({ lida: true })
        .eq('lida', false);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notificacoes_aniversarios'] }),
  });

  return { notifications, unreadCount, isLoading, isError, isFetching, refetch, markAsRead, markAllAsRead };
}
