import { LoaderCircle, Sparkles } from 'lucide-react';
import { useAction } from '@/app/data';
import { useUser } from '@/app/session';
import { Button } from '@/components/ui';
import type { Draft } from '@butler/domain/schemas';

export function AnalysisStatus({ draft, flush }: { draft: Draft; flush(): Promise<boolean> }) {
  const { api } = useUser();
  const request = useAction(async (services) => {
    if (!(await flush())) throw new Error('Your description didn’t save, so I haven’t sent it. Please try again.');
    await services.drafts.requestAnalysis(draft.id);
  });

  if (!api.tagger.available) {
    return (
      <p className="text-xs leading-relaxed text-muted">
        Color is measured from the photo. AI guesses for the other details aren’t connected yet.
      </p>
    );
  }

  const { status, hint } = draft.analysis;
  const described = draft.fieldSource.description === 'user' ? draft.description.trim() : '';
  const message = {
    pending: 'Analyzing… you can keep typing.',
    failed: 'I couldn’t analyze this one. Tag it yourself, or try again.',
    done: 'Check the guesses. Anything you change stays changed.',
    idle: 'I can guess the details from the photo and your description.',
  }[status];
  const action = {
    pending: null,
    failed: 'Try again',
    done: described !== hint ? 'Update guesses with my description' : null,
    idle: 'Guess the details',
  }[status];

  return (
    <div className="flex min-h-11 flex-wrap items-center gap-2">
      <p role="status" className="flex flex-1 basis-52 items-center gap-2 text-sm">
        {status === 'pending' && <LoaderCircle aria-hidden size={16} className="animate-spin" />}
        {message}
      </p>
      {action && (
        <Button disabled={request.isPending} onClick={() => request.mutate()}>
          <Sparkles size={16} />
          {action}
        </Button>
      )}
    </div>
  );
}
