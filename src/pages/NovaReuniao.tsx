import { command } from '@/components/reunioes/room';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { ArrowLeft, Loader2 } from 'lucide-react';

export default function NovaReuniao() {
  const { user, effectiveSocietyId } = useAuth();
  return <CreateMeeting key={[user?.id, effectiveSocietyId].join(':')} />;
}
function CreateMeeting() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, effectiveSocietyId: societyId, isManagement } = useAuth();

  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    title: '',
    date: '',
    time: '19:00',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    if (!user) {
      toast({
        title: 'Erro',
        description: 'Você precisa estar logado para criar uma reunião.',
        variant: 'destructive',
      });
      return;
    }

    if (!formData.title.trim() || !formData.date) {
      toast({
        title: 'Erro',
        description: 'Preencha todos os campos obrigatórios.',
        variant: 'destructive',
      });
      return;
    }

    setLoading(true);

    try {
      if (!societyId || !isManagement) throw Error();
      const meeting = await command<{ id: string }>(societyId, null, 'create', {
        title: formData.title,
        date: new Date(formData.date + 'T' + formData.time + ':00').toISOString(),
      });

      toast({
        title: 'Sucesso',
        description: 'Reunião criada com sucesso!',
      });

      navigate(`/reunioes/${meeting.id}`);
    } catch (err) {
      console.error('Error creating meeting:', err);
      toast({
        title: 'Erro',
        description: 'Erro ao criar reunião. Tente novamente.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppLayout>
      <PageHeader
        title="Nova Reunião"
        description="Depois de criar, todos da diretoria poderão acrescentar assuntos."
        action={
          <Button variant="outline" onClick={() => navigate('/reunioes')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Voltar
          </Button>
        }
      />

      <form onSubmit={handleSubmit} className="mx-auto w-full max-w-[720px]">
        <div className="space-y-3">
          <Card>
            <CardHeader>
              <CardTitle>Sobre a reunião</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="title">Título *</Label>
                <Input
                  id="title"
                  placeholder="Ex: Reunião Ordinária - Janeiro"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  required
                />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Data e horário</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="date">Data *</Label>
                  <Input
                    id="date"
                    type="date"
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="time">Horário *</Label>
                  <Input
                    id="time"
                    type="time"
                    value={formData.time}
                    onChange={(e) => setFormData({ ...formData, time: e.target.value })}
                    required
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <p className="mt-3 text-sm text-muted-foreground">
          {societyId && isManagement
            ? 'A presença será registrada quando cada integrante abrir a reunião com sua conta da diretoria.'
            : 'Selecione uma diretoria para criar a reunião.'}
        </p>
        <div className="mt-3 flex justify-end py-2 [&_button]:w-full sm:[&_button]:w-auto">
          <Button type="submit" disabled={!isManagement || !societyId || loading}>
            {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Criar Reunião
          </Button>
        </div>
      </form>
    </AppLayout>
  );
}
