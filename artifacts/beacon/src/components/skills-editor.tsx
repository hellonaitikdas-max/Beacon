import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import {
  useGetMySkills,
  getGetMySkillsQueryKey,
  useUpdateMySkills,
  getListPersonalizedOpportunitiesQueryKey,
} from '@workspace/api-client-react';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { ErrorPanel } from '@/components/brand';
import { useToast } from '@/hooks/use-toast';
import { errMessage } from '@/lib/beacon';

const MAX = 1000;
const schema = z.object({ skills: z.string().max(MAX, `Keep it under ${MAX} characters.`) });
type Values = z.infer<typeof schema>;

export function SkillsEditor() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data, isFetching, isLoading, error, refetch } = useGetMySkills({
    query: { queryKey: getGetMySkillsQueryKey(), refetchOnMount: 'always' },
  });
  const save = useUpdateMySkills();
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { skills: '' } });
  const [ready, setReady] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const saved = useRef('');

  // Initialise only once the entry refetch has settled, so stale cache never freezes the draft.
  useEffect(() => {
    if (!ready && data && !isFetching && !error) {
      saved.current = data.skills;
      form.reset({ skills: data.skills });
      setReady(true);
    }
  }, [ready, data, isFetching, error, form]);

  const draft = form.watch('skills');
  const dirty = draft !== saved.current;
  const saving = save.isPending;

  const onSubmit = (v: Values) => {
    setSaveError(null);
    save.mutate({ data: { skills: v.skills } }, {
      onSuccess: (res) => {
        saved.current = res.skills;
        form.reset({ skills: res.skills });
        qc.setQueryData(getGetMySkillsQueryKey(), res);
        qc.invalidateQueries({ queryKey: getGetMySkillsQueryKey() });
        qc.invalidateQueries({ queryKey: getListPersonalizedOpportunitiesQueryKey() });
        toast({ title: 'Skills saved', description: 'Your opportunities will re-rank on next view.' });
      },
      onError: (e) => setSaveError(errMessage(e, 'Could not save skills.')),
    });
  };

  return (
    <div className="mt-10" data-testid="panel-skills">
      <div className="eyebrow">Skills profile / private</div>
      <p className="text-[14.5px] text-[#3a3a37] mt-3 max-w-[52ch]">
        Only you can see this. Beacon uses local matching on its own server: your skills plus the categories of events you registered for or saved. No data is sent to any AI service.
      </p>
      {error && !ready && <div className="mt-4"><ErrorPanel message={errMessage(error, 'Could not load your skills.')} onRetry={() => refetch()} /></div>}
      {!ready && !error && (isLoading || isFetching) && <div className="mt-4 h-32 skeleton-bar" aria-busy="true" />}
      {ready && (
        <Form {...form}>
          <form className="mt-4" onSubmit={form.handleSubmit(onSubmit)}>
            <FormField control={form.control} name="skills" render={({ field }) => (
              <FormItem>
                <FormLabel className="sr-only">Skills</FormLabel>
                <FormControl>
                  <textarea {...field} rows={5} className="field disabled:opacity-60" disabled={saving}
                    onChange={(e) => { field.onChange(e); setSaveError(null); }}
                    placeholder="react, embedded c, figma, pitch decks, robotics" data-testid="input-skills" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <div className="flex items-center justify-between gap-3 mt-2">
              <span className={`mono text-[11px] ${draft.length > MAX ? 'text-[#d9232e]' : 'text-[#52524e]'}`} data-testid="text-skills-count">
                {draft.length} / {MAX}{saving ? ' / SAVING' : dirty ? ' / UNSAVED' : ''}
              </span>
              <div className="flex gap-2">
                {dirty && <button type="button" className="btn btn-line btn-sm" disabled={saving} onClick={() => { form.reset({ skills: saved.current }); setSaveError(null); }} data-testid="button-skills-reset">Reset</button>}
                <button type="submit" className="btn btn-signal btn-sm" disabled={!dirty || draft.length > MAX || saving} data-testid="button-skills-save">
                  {saving ? 'Saving' : 'Save skills'}
                </button>
              </div>
            </div>
            {saveError && <p role="alert" className="mt-3 border-l-4 border-[#d9232e] bg-[#fbeeee] px-3 py-2 text-[13px] text-[#8e1219]" data-testid="text-skills-error">{saveError} Your draft is kept.</p>}
          </form>
        </Form>
      )}
    </div>
  );
}
