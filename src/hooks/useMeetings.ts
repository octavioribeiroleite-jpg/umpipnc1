import { command, type Index } from '@/components/reunioes/room';
import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

interface Meeting {
  id: string;
  title: string;
  date: string;
  status: 'aberta' | 'fechada';
  moderator_id: string;
  contributions_revealed: boolean;
  ai_organized: boolean;
  final_minutes: string | null;
}

interface MeetingWithDetails extends Meeting {
  moderatorName: string;
  participantsCount: number;
  agendaItemsCount: number;
  totalContributions: number;
  finalizedContributions: number;
  aiSuggestionsCount: number;
  aiValidatedCount: number;
}

export function useMeetings() {
  const { user, effectiveSocietyId: societyId, isManagement } = useAuth();
  const [rooms,setRooms]=useState<Index>({});
  const [meetings, setMeetings] = useState<MeetingWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);


  const fetchMeetings = async () => {
    if (!user) return;
    
    setLoading(true);
    try {
      const index = societyId && isManagement ? await command<Index>(societyId,null,'list') : {};
      // Fetch meetings
      let meetingsQuery = supabase
        .from('meetings')
        .select('*')
        .order('date', { ascending: false });

      if (societyId) {
        meetingsQuery = meetingsQuery.eq('society_id', societyId);
      }

      const { data: meetingsData, error: meetingsError } = await meetingsQuery;

      if (meetingsError) throw meetingsError;

      // Fetch profiles for moderator names
      const { data: profiles, error: profilesError } = await supabase
        .from('profiles')
        .select('user_id, full_name');

      // Fetch participants count for each meeting
      const { data: participants, error: participantsError } = await supabase
        .from('meeting_participants')
        .select('meeting_id');

      // Fetch agenda items count
      const { data: agendaItems, error: agendaError } = await supabase
        .from('agenda_items')
        .select('meeting_id');

      // Fetch contributions
      const { data: contributions, error: contributionsError } = await supabase
        .from('contributions')
        .select('meeting_id, status');

      // Fetch AI suggestions
      const { data: aiSuggestions, error: suggestionsError } = await supabase
        .from('ai_suggestions')
        .select('meeting_id, status');

      const detailsError = [profilesError, participantsError, agendaError, contributionsError, suggestionsError].find(Boolean);
      if (detailsError) throw detailsError;

      const profileMap = new Map(profiles?.map(p => [p.user_id, p.full_name]) || []);

      const meetingsWithDetails: MeetingWithDetails[] = (meetingsData || []).map(meeting => {
        const meetingParticipants = participants?.filter(p => p.meeting_id === meeting.id) || [];
        const meetingAgenda = agendaItems?.filter(a => a.meeting_id === meeting.id) || [];
        const meetingContributions = contributions?.filter(c => c.meeting_id === meeting.id) || [];
        const meetingAiSuggestions = aiSuggestions?.filter(s => s.meeting_id === meeting.id) || [];
        
        const finalizedContributions = meetingContributions.filter(c => c.status === 'final' || c.status === 'revealed').length;
        const validatedAiSuggestions = meetingAiSuggestions.filter(s => s.status === 'accepted').length;

        return {
          ...meeting,
          status: meeting.status as 'aberta' | 'fechada',
          moderatorName: profileMap.get(meeting.moderator_id) || 'Desconhecido',
          participantsCount: meetingParticipants.length,
          agendaItemsCount: meetingAgenda.length,
          totalContributions: meetingContributions.length,
          finalizedContributions,
          aiSuggestionsCount: meetingAiSuggestions.length,
          aiValidatedCount: validatedAiSuggestions,
        };
      });

      setRooms(index);
      setMeetings(meetingsWithDetails);
      setError(null);
    } catch (err) {
      console.error('Error fetching meetings:', err);
      setError('Erro ao carregar reuniões');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMeetings();
  }, [user, societyId, isManagement]);

  const deleteMeeting = async (meetingId: string) => {
    try {
      // Delete related data first
      await supabase.from('ai_suggestions').delete().eq('meeting_id', meetingId);
      await supabase.from('contributions').delete().eq('meeting_id', meetingId);
      await supabase.from('agenda_items').delete().eq('meeting_id', meetingId);
      await supabase.from('meeting_participants').delete().eq('meeting_id', meetingId);
      await supabase.from('tasks').delete().eq('meeting_id', meetingId);
      await supabase.from('files').delete().eq('meeting_id', meetingId);
      
      // Delete the meeting
      const { error } = await supabase.from('meetings').delete().eq('id', meetingId);
      
      if (error) throw error;
      
      // Refresh the list
      await fetchMeetings();
      return { success: true };
    } catch (err) {
      console.error('Error deleting meeting:', err);
      return { success: false, error: 'Erro ao excluir reunião' };
    }
  };

  return { rooms, meetings, loading, error, refetch: fetchMeetings, deleteMeeting };
}
