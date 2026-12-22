import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { Card } from '@/components/ui';
import { PageMotion } from '@/components/motion/PageMotion';
import { APP_DISCLAIMER, APP_NAME, ROUTES } from '@/lib/constants';

export function PrivacyPage() {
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
        <div className="inline-flex items-center gap-2 text-sage">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          <span className="text-sm font-medium">Privacy Policy</span>
        </div>
        <h1 className="font-serif text-3xl font-semibold tracking-[-0.02em] text-charcoal sm:text-4xl">
          How {APP_NAME} protects your data
        </h1>
        <p className="text-sm text-charcoal-muted">{APP_DISCLAIMER}</p>
      </header>

      <Card className="space-y-5 text-sm leading-relaxed text-charcoal-muted">
        <section className="space-y-1.5">
          <h2 className="font-serif text-lg font-semibold text-charcoal">
            1. What we collect &amp; who can see it
          </h2>
          <p>
            To keep feedback campus-verified, we store your full name, Parul University or Google
            email address, optional first-year enrollment number, selected hostel, public nickname,
            and meal activity (photos, votes, comments, reports). Your email, full name, and
            enrollment number are <strong className="text-charcoal">never</strong> shown publicly or
            readable by other students. Administrators can see account details and activity to keep
            the community safe.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-serif text-lg font-semibold text-charcoal">
            2. Third-party processors
          </h2>
          <p>
            We rely on trusted infrastructure providers solely to operate this app:{' '}
            <strong className="text-charcoal">Google / Firebase</strong> (authentication and
            database), <strong className="text-charcoal">Cloudinary</strong> (food photo storage and
            automatic deletion), and <strong className="text-charcoal">Vercel</strong> (web hosting
            and server APIs).
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-serif text-lg font-semibold text-charcoal">
            3. Food photos &amp; 72-hour automatic deletion
          </h2>
          <p>
            Before a photo leaves your phone, we resize it and strip all EXIF/GPS location metadata.
            Every uploaded food photo is permanently deleted from Cloudinary and our database{' '}
            <strong className="text-charcoal">72 hours</strong> after upload. Text comments and
            aggregate vote counts remain so meal trends stay useful.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-serif text-lg font-semibold text-charcoal">
            4. Rate limiting, security &amp; age note
          </h2>
          <p>
            IP addresses used for sign-up and upload rate limiting are stored solely as short-lived
            salted SHA-256 hashes. No personal data is sent to analytics or advertising trackers.
            This app is intended for university hostel residents. Under India’s DPDP Act, users
            under 18 require verifiable parental consent as rules phase in — please contact us if
            you have any concern regarding a minor’s account.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-serif text-lg font-semibold text-charcoal">
            5. Account deletion &amp; contact
          </h2>
          <p>
            You can permanently delete your account anytime from{' '}
            <Link to={ROUTES.settings} className="font-medium text-burgundy underline">
              Settings
            </Link>
            . Deleting removes your login, private email/enrollment, nickname reservation, votes,
            and uploaded photos from Cloudinary. Past public comments are anonymized to “Former
            student”. Questions or takedown requests:{' '}
            <a
              href="mailto:pumesstoday@gmail.com"
              className="font-medium text-burgundy underline"
            >
              pumesstoday@gmail.com
            </a>
            .
          </p>
        </section>
      </Card>
    </PageMotion>
  );
}
