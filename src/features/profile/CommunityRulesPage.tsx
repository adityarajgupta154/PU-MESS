import { Link } from 'react-router-dom';
import { ArrowLeft, Camera, MessageSquareText, ShieldAlert } from 'lucide-react';
import { Card } from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { APP_NAME, ROUTES } from '@/lib/constants';

export function CommunityRulesPage() {
  return (
    <PageMotion className="mx-auto max-w-3xl space-y-6">
      <Link
        to={ROUTES.welcome}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-charcoal-muted hover:text-burgundy"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back
      </Link>

      <header className="space-y-2">
        <h1 className="font-serif text-3xl font-semibold tracking-[-0.02em] text-charcoal sm:text-4xl">
          Community Rules
        </h1>
        <p className="max-w-[60ch] text-sm text-charcoal-muted">
          Help fellow hostelers trust what they see on {APP_NAME} every single day.
        </p>
      </header>

      <div className="grid gap-4">
        <Card className="space-y-2">
          <div className="flex items-center gap-2 text-burgundy">
            <Camera className="h-5 w-5" aria-hidden="true" />
            <h2 className="font-serif text-lg font-semibold text-charcoal">
              Real food photos only
            </h2>
          </div>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-charcoal-muted">
            <li>Upload only real photos of today’s food served in your own hostel mess.</li>
            <li>Do not upload internet, stock, edited, or old photos.</li>
            <li>Do not capture people, faces, or identifiable staff in uploaded photos.</li>
            <li>All photos are removed automatically 72 hours after upload.</li>
          </ul>
        </Card>

        <Card className="space-y-2">
          <div className="flex items-center gap-2 text-sage">
            <MessageSquareText className="h-5 w-5" aria-hidden="true" />
            <h2 className="font-serif text-lg font-semibold text-charcoal">
              Honest, respectful reviews
            </h2>
          </div>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-charcoal-muted">
            <li>One primary review per student per meal each day (editable for 30 minutes).</li>
            <li>Focus on taste, freshness, appearance, temperature, and portion size.</li>
            <li>
              Abusive language (English, Hindi, or Hinglish), harassment, and spam are automatically
              filtered or hidden by moderators.
            </li>
            <li>Never post personal phone numbers, emails, or room numbers in comments.</li>
          </ul>
        </Card>

        <Card className="space-y-2">
          <div className="flex items-center gap-2 text-warning">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            <h2 className="font-serif text-lg font-semibold text-charcoal">Moderation</h2>
          </div>
          <p className="text-sm leading-relaxed text-charcoal-muted">
            Use the Report button on any misleading photo or abusive review. Repeat offenders may be
            suspended from posting and uploading by campus moderators.
          </p>
        </Card>
      </div>
    </PageMotion>
  );
}
