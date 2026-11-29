import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Item as RadioItem } from '@radix-ui/react-radio-group';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { RadioGroup } from '@/components/ui/radio-group';
import type { CalendarEvent, EventStatus, CreateEventInput, UpdateEventInput } from '@/hooks/useEvents';
import { Calendar, Link, Trash2, MapPin, Clock, Plus, Sun } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { eventFormSchema, getEventFormValues, toEventInput, type EventFormValues } from './event-form';

interface EventDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event?: CalendarEvent | null;
  initialDate?: Date | null;
  onSave: (data: CreateEventInput | UpdateEventInput) => void;
  onDelete?: (id: string) => void;
  isLoading?: boolean;
  readOnly?: boolean;
  lockColor?: string;
}

const colorOptions = [
  { value: '#10b981', label: 'Verde' },
  { value: '#0d9488', label: 'Teal' },
  { value: '#6366f1', label: 'Índigo' },
  { value: '#8b5cf6', label: 'Roxo' },
  { value: '#ec4899', label: 'Rosa' },
  { value: '#f59e0b', label: 'Âmbar' },
  { value: '#ef4444', label: 'Vermelho' },
  { value: '#3b82f6', label: 'Azul' },
  { value: '#f97316', label: 'Laranja' },
  { value: '#6b7280', label: 'Cinza' },
];

const colorToSocietyName: Record<string, string> = {
  '#3b82f6': 'UMP',
  '#ec4899': 'SAF',
  '#10b981': 'UPH',
  '#f97316': 'UPA',
  '#8b5cf6': 'UCP',
  '#6b7280': 'IPNC',
};

const statusLabels: Record<EventStatus, string> = {
  confirmado: 'Confirmado',
  pendente: 'Pendente',
  concluido: 'Concluído',
  nao_realizado: 'Não realizado',
  cancelado: 'Cancelado',
};

const scheduleModes = [
  { value: 'timed', label: 'Com horário', icon: Clock },
  { value: 'all-day', label: 'Dia inteiro', icon: Sun },
];

export function EventDialog({
  open,
  onOpenChange,
  event,
  initialDate,
  onSave,
  onDelete,
  isLoading,
  readOnly = false,
  lockColor,
}: EventDialogProps) {
  const navigate = useNavigate();
  const isEditing = !!event;
  const [showEnd, setShowEnd] = useState(false);

  const form = useForm<EventFormValues>({
    resolver: zodResolver(eventFormSchema),
    defaultValues: getEventFormValues(event, initialDate, lockColor),
  });

  useEffect(() => {
    if (!open) return;
    const values = getEventFormValues(event, initialDate, lockColor);
    form.reset(values);
    setShowEnd(Boolean(values.end_date));
  }, [open, event, initialDate, lockColor, form]);

  const allDay = form.watch('all_day');
  const endDate = form.watch('end_date');
  const dateTimeColumns = 'grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] max-[350px]:grid-cols-1';

  const addEnd = () => {
    form.setValue('end_date', form.getValues('start_date'), { shouldDirty: true });
    setShowEnd(true);
  };
  const removeEnd = () => {
    form.setValue('end_date', '', { shouldDirty: true });
    form.clearErrors(['end_date', 'end_time']);
    setShowEnd(false);
  };

  const goToMeeting = () => {
    if (event?.reuniao_id) {
      navigate(`/reunioes/${event.reuniao_id}`);
      onOpenChange(false);
    }
  };

  // Read-only view
  if (readOnly && event) {
    const startDate = new Date(event.start_date);
    const societyName = colorToSocietyName[event.color || ''] || 'IPNC';

    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="flex items-start gap-2 break-words">
              <Calendar className="h-5 w-5 shrink-0" />
              <span className="min-w-0 flex-1 break-words">{event.title}</span>
            </DialogTitle>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <Badge variant={event.origem === 'reuniao' ? 'secondary' : 'outline'}>
                {event.origem === 'reuniao' ? 'Via Reunião' : 'Manual'}
              </Badge>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ backgroundColor: `${event.color || '#6b7280'}15`, color: event.color || '#6b7280' }}>
                {societyName}
              </span>
              {event.reuniao_id && (
                <Button variant="ghost" size="sm" onClick={goToMeeting} className="min-h-11 px-3">
                  <Link className="h-3 w-3 mr-1" />
                  Ver reunião
                </Button>
              )}
            </div>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="flex items-center gap-2 text-sm">
              <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
              {event.all_day ? (
                <span>Dia inteiro — {format(startDate, "dd 'de' MMMM 'de' yyyy", { locale: ptBR })}</span>
              ) : (
                <span>{format(startDate, "dd 'de' MMMM 'de' yyyy 'às' HH:mm", { locale: ptBR })}</span>
              )}
            </div>
            {event.location && (
              <div className="flex items-center gap-2 text-sm">
                <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 break-words">{event.location}</span>
              </div>
            )}
            {event.description && (
              <div className="break-words whitespace-pre-wrap text-sm text-muted-foreground pt-2 border-t border-border/50">
                {event.description}
              </div>
            )}
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">Status:</span>
              <span>{statusLabels[event.status] || event.status}</span>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!isLoading) onOpenChange(nextOpen); }}>
      <DialogContent size="form" className="!flex flex-col !gap-0 !overflow-hidden !p-0" aria-describedby={undefined}>
        <DialogHeader className="shrink-0 border-b border-border/70 bg-muted/20 px-4 py-4 pr-14 sm:px-6 sm:pr-16">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <Calendar className="size-5" aria-hidden="true" />
            </span>
            <DialogTitle tabIndex={-1} data-dialog-initial-focus className="!pr-0 focus:outline-none">
              {isEditing ? 'Editar evento' : 'Novo evento'}
            </DialogTitle>
            {lockColor && (
              <Badge variant="outline" className="shrink-0 gap-1.5 bg-card font-medium">
                <span className="size-2 rounded-full" style={{ backgroundColor: lockColor }} aria-hidden="true" />
                {colorToSocietyName[lockColor] || 'Sociedade'}
              </Badge>
            )}
          </div>
          {event?.reuniao_id && (
            <Button variant="ghost" size="sm" onClick={goToMeeting} className="self-start" disabled={isLoading}>
              <Link className="mr-1.5 size-4" aria-hidden="true" />
              Ver reunião
            </Button>
          )}
        </DialogHeader>

        <Form {...form}>
          <form
            noValidate
            className="flex min-h-0 flex-col"
            onSubmit={form.handleSubmit(values => {
              if (!isLoading) onSave(toEventInput(values, event));
            })}
          >
            <fieldset disabled={isLoading} className="min-h-0 min-w-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
              <FormField
                control={form.control}
                name="title"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Título</FormLabel>
                    <FormControl>
                      <Input placeholder="Nome do evento" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <fieldset className="min-w-0 space-y-3 rounded-xl border border-border bg-muted/25 p-3.5 sm:p-4">
                <legend className="px-1.5 text-sm font-semibold">Data e horário</legend>
                <FormField
                  control={form.control}
                  name="all_day"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <RadioGroup
                          aria-label="Tipo de horário"
                          name={field.name}
                          value={field.value ? 'all-day' : 'timed'}
                          onValueChange={value => field.onChange(value === 'all-day')}
                          className="grid-cols-2 gap-1 rounded-lg border border-border bg-card p-1"
                        >
                          {scheduleModes.map(({ value, label, icon: Icon }) => (
                            <RadioItem
                              key={value}
                              value={value}
                              className="flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-md px-1.5 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground data-[state=checked]:bg-primary/10 data-[state=checked]:font-semibold data-[state=checked]:text-primary data-[state=checked]:ring-1 data-[state=checked]:ring-inset data-[state=checked]:ring-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Icon className="size-4 shrink-0" aria-hidden="true" />
                              <span>{label}</span>
                            </RadioItem>
                          ))}
                        </RadioGroup>
                      </FormControl>
                    </FormItem>
                  )}
                />

                <div className={cn('grid gap-3', !allDay && dateTimeColumns)}>
                  <FormField
                    control={form.control}
                    name="start_date"
                    render={({ field }) => (
                      <FormItem className="min-w-0">
                        <FormLabel>Data de início</FormLabel>
                        <FormControl>
                          <Input type="date" className="px-2.5" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  {!allDay && (
                    <FormField
                      control={form.control}
                      name="start_time"
                      render={({ field }) => (
                        <FormItem className="min-w-0">
                          <FormLabel>Hora de início</FormLabel>
                          <FormControl>
                            <Input type="time" className="px-2.5" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                </div>

                {showEnd ? (
                  <>
                    <div className={cn('grid gap-3', !allDay && endDate && dateTimeColumns)}>
                      <FormField
                        control={form.control}
                        name="end_date"
                        render={({ field }) => (
                          <FormItem className="min-w-0">
                            <FormLabel>Data de término</FormLabel>
                            <FormControl>
                              <Input type="date" className="px-2.5" {...field} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      {!allDay && endDate && (
                        <FormField
                          control={form.control}
                          name="end_time"
                          render={({ field }) => (
                            <FormItem className="min-w-0">
                              <FormLabel>Hora de término</FormLabel>
                              <FormControl>
                                <Input type="time" className="px-2.5" {...field} />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      )}
                    </div>
                    <Button type="button" variant="ghost" size="sm" className="px-2 text-muted-foreground" onClick={removeEnd}>
                      Remover término
                    </Button>
                  </>
                ) : (
                  <Button type="button" variant="ghost" size="sm" className="px-2 text-primary hover:text-primary" onClick={addEnd}>
                    <Plus className="mr-1.5 size-4" aria-hidden="true" />
                    Adicionar término
                  </Button>
                )}
              </fieldset>

              <FormField
                control={form.control}
                name="location"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Local <span className="font-normal text-muted-foreground">(opcional)</span></FormLabel>
                    <FormControl>
                      <Input placeholder="Local do evento" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Descrição <span className="font-normal text-muted-foreground">(opcional)</span></FormLabel>
                    <FormControl>
                      <Textarea placeholder="Detalhes do evento" rows={2} className="min-h-[4.5rem] resize-y" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className={cn('grid gap-3', !lockColor && 'min-[370px]:grid-cols-2')}>
                <FormField
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Status</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value} disabled={isLoading}>
                        <FormControl>
                          <SelectTrigger ref={field.ref}>
                            <SelectValue placeholder="Selecione o status" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {Object.entries(statusLabels).map(([value, label]) => (
                            <SelectItem key={value} value={value}>{label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {!lockColor && (
                  <FormField
                    control={form.control}
                    name="color"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Cor</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value} disabled={isLoading}>
                          <FormControl>
                            <SelectTrigger ref={field.ref}>
                              <SelectValue placeholder="Selecione a cor" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {colorOptions.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                <span className="inline-flex items-center gap-2">
                                  <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: option.value }} aria-hidden="true" />
                                  {option.label}
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
              </div>
            </fieldset>

            <DialogFooter className="shrink-0 !flex-row flex-wrap justify-end gap-2 border-t border-border/70 bg-card px-4 py-3 sm:px-6">
              {event && onDelete && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onDelete(event.id)}
                  disabled={isLoading}
                  className="mr-auto px-2.5 text-destructive hover:bg-destructive/10 hover:text-destructive sm:px-3"
                >
                  <Trash2 className="mr-1.5 size-4" aria-hidden="true" />
                  Excluir
                </Button>
              )}
              <Button type="button" variant="outline" className="px-2.5 sm:px-4" disabled={isLoading} onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              <Button type="submit" className="px-3.5 sm:px-5" disabled={isLoading}>
                {isLoading ? 'Salvando...' : 'Salvar'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
