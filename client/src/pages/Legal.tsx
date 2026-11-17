import { BrandMark } from "@/components/AppShell";
import { LegalLinks } from "@/components/LegalLinks";
import { LEGAL_LAST_UPDATED, SUPPORT_EMAIL } from "@shared/const";
import { Link } from "wouter";

/**
 * Terms, Privacy and Support. The wording is a plain-English DRAFT for a
 * qualified professional to review; text in [square brackets] must be filled
 * in or confirmed before launch. It deliberately makes no compliance claims.
 */

function Page({ title, children, legal = true }: { title: string; children: React.ReactNode; legal?: boolean }) {
  return (
    <div className="mx-auto min-h-dvh w-full max-w-2xl px-5 py-8">
      <Link href="/" className="tap">
        <BrandMark compact />
      </Link>
      <h1 className="mt-6 text-2xl font-semibold">{title}</h1>
      {legal && (
        <>
          <p className="mt-1 text-xs text-soft">Last updated: {LEGAL_LAST_UPDATED}</p>
          <p className="mt-4 rounded-xl border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">
            Draft wording for the private beta. It will be reviewed by a qualified professional; items in [square brackets]
            are still to be confirmed.
          </p>
        </>
      )}
      <div className="mt-6 space-y-6 text-sm leading-relaxed text-soft-light [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-foreground [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1">
        {children}
      </div>
      <LegalLinks className="mt-10 pb-6" />
    </div>
  );
}

const Mail = () => (
  <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-lime">
    {SUPPORT_EMAIL}
  </a>
);

export function PrivacyPage() {
  return (
    <Page title="Privacy">
      <section>
        <h2>Who we are</h2>
        <p>
          CoachOS AI is a beta tool that helps fitness coaches manage programs, check-ins and client progress. It is run by
          [operator name and country]. Questions about privacy: <Mail />.
        </p>
      </section>

      <section>
        <h2>What we store</h2>
        <ul>
          <li>
            <strong>Coach accounts:</strong> name, email address, and a securely scrambled (hashed) password. We never store
            passwords in readable form.
          </li>
          <li>
            <strong>Client details entered by coaches:</strong> first name or initials (we ask coaches not to use full names),
            an optional email and phone number, goal, experience level, sessions per week, equipment, and injury notes. A phone
            number is only used to open WhatsApp on the coach's own device with a reminder ready; CoachOS never sends messages itself.
          </li>
          <li>
            <strong>Check-ins:</strong> the client's answers (energy, sleep, sessions completed, pain or niggles, what they want
            help with) and the AI-written summary.
          </li>
          <li>
            <strong>Health information:</strong> injury notes and pain or niggles from check-ins are information about a
            client's health. We collect only what a coach needs to plan training safely, and ask coaches and clients not to
            enter diagnoses, medication or medical records. [Add the legal basis for processing health information in the
            operator's country, e.g. explicit consent.]
          </li>
          <li>
            <strong>Programs and notes:</strong> training programs and private coach notes.
          </li>
          <li>
            <strong>Training logs:</strong> bodyweight and lift entries a client adds through their private link.
          </li>
          <li>
            <strong>Progress photos</strong> (only if this feature is switched on): front, side and back photos a client uploads
            with their consent and an 18+ confirmation. Hidden information such as GPS location is removed before storage.
            Photos are kept in private storage and only the client's coach can view them, through links that expire after a few
            minutes.
          </li>
          <li>
            <strong>Feedback</strong> coaches send us about the beta.
          </li>
        </ul>
      </section>

      <section>
        <h2>What is sent to Google Gemini (our AI provider)</h2>
        <p>To write program drafts, check-in summaries and suggested messages, we send Google's Gemini service:</p>
        <ul>
          <li>the client's <strong>initials</strong> only (never their name, email or phone number),</li>
          <li>their goal, experience level, sessions per week, equipment and injury notes,</li>
          <li>any extra instructions the coach types for a program, and</li>
          <li>the client's <strong>check-in answers</strong>, and the reasons they appear in "This week".</li>
        </ul>
        <p className="mt-2">
          Notes and answers are sent as written, so anything typed into them (including a name) reaches Google. That's one more
          reason to keep them to training details.
        </p>
        <p className="mt-2">
          Progress photos and training logs are <strong>never</strong> sent to Google or any AI service. Google's handling of
          this data depends on the service tier we use: [state whether the free or paid Gemini tier is used; on the free tier
          Google may use submitted content to improve its products]. AI output is a draft for the coach to review, not medical
          advice.
        </p>
      </section>

      <section>
        <h2>Joining the beta from our website</h2>
        <p>
          If you use "Join the beta", we keep your email address, the first name you give (optional), when you signed up and
          that you agreed to be emailed about the beta. Only the founder sees the list. We use it only to invite you to the beta;
          email us to be removed.
        </p>
      </section>

      <section>
        <h2>Password reset emails</h2>
        <p>
          If you use "Forgot password?", we send your coach account email address and a one-time link to our email provider,
          Resend, so it can deliver the message. The link works once and expires after 30 minutes. No client details are sent.
        </p>
      </section>

      <section>
        <h2>Where data is kept</h2>
        <p>
          Data is stored in a database and private file storage operated for us by [hosting provider(s) and region]. [Describe
          backups: how often, where, and for how long they are kept.]
        </p>
      </section>

      <section>
        <h2>Deleting data</h2>
        <ul>
          <li>A coach can permanently delete a client, which removes their check-ins, programs, notes, training logs and photos.</li>
          <li>A coach can permanently delete their own account and everything in it from Account settings.</li>
          <li>Clients who want their data removed can ask their coach, or contact us at <Mail />.</li>
          <li>Deleted data may remain in backups for up to [number] days before it is overwritten.</li>
        </ul>
      </section>

      <section>
        <h2>Who can see what</h2>
        <p>
          Each coach sees only their own clients. Clients reach their check-in form and training log through a private link that
          shows only their own entries and never their photos; coaches can switch off an old link at any time. We do not sell
          data or use it for advertising.
        </p>
        <ul className="mt-2">
          <li>
            <strong>Program links:</strong> when a coach assigns a program, they can share a read-only link. Anyone who has it
            sees the program, the client's first name and goal, and the coach's name. It never shows the coach's notes, check-ins,
            logs or photos. The coach can turn the link off at any time.
          </li>
          <li>
            <strong>Coach notes</strong> (on a client or a program) are only ever shown to that coach.
          </li>
          <li>
            <strong>Support access:</strong> if a coach is locked out, the operator can set a temporary password for them, which
            gives access to that account. We do this only when the coach asks, record that it happened, and the coach sets a new
            password afterwards.
          </li>
        </ul>
      </section>

      <section>
        <h2>Your rights and contact</h2>
        <p>
          Coaches can download all their data at any time (Account settings → Export all your data). You can ask to see,
          correct or delete your data by emailing <Mail />. [Add the rights, legal basis and authority
          contact that apply where the operator and users are based.]
        </p>
      </section>
    </Page>
  );
}

export function TermsPage() {
  return (
    <Page title="Terms of use">
      <section>
        <h2>The beta</h2>
        <p>
          CoachOS AI is an invite-only private beta run by [operator name]. Features may change, break or be removed, and the
          service may be unavailable at times. Please keep your own copy of anything important.
        </p>
      </section>
      <section>
        <h2>AI drafts are for coach review</h2>
        <p>
          Program drafts and check-in summaries are written by AI and can be wrong. They are drafts for a qualified coach to
          review, edit and decide on. They are not medical advice, and the coach remains responsible for what they send to
          clients.
        </p>
      </section>
      <section>
        <h2>Coaches' responsibilities</h2>
        <ul>
          <li>
            Use first names or initials only for clients during the beta. Keep injury notes to what matters for training, and
            don't enter diagnoses, medication or ID details.
          </li>
          <li>Have your clients' permission to record their information and share their private links with them.</li>
          <li>Keep your password private and use "Log out of all devices" if you think someone else has access.</li>
          <li>Don't misuse the service, try to access other coaches' data, or upload unlawful content.</li>
        </ul>
      </section>
      <section>
        <h2>Accounts</h2>
        <p>
          You can delete your account at any time from Account settings. We may suspend access during the beta, for example to
          protect other users. [Add notice and data-return terms.]
        </p>
      </section>
      <section>
        <h2>Liability</h2>
        <p>[To be written by a qualified professional for the operator's country.]</p>
      </section>
      <section>
        <h2>Contact</h2>
        <p>
          Questions about these terms: <Mail />.
        </p>
      </section>
    </Page>
  );
}

export function SupportPage() {
  return (
    <Page title="Support" legal={false}>
      <section>
        <h2>Get help</h2>
        <p>
          Email <Mail /> and include your coach account email and what you were trying to do. Please don't send client
          details, passwords or photos. We aim to reply within [response time] during the beta.
        </p>
      </section>
      <section>
        <h2>Common questions</h2>
        <ul>
          <li>
            <strong>Forgot your password?</strong> Email us from your account address and we'll set a temporary password you
            can change under Account settings.
          </li>
          <li>
            <strong>A client's link isn't working?</strong> Open the client and use "Revoke old link" to make a new one, then
            send them the new link.
          </li>
          <li>
            <strong>Delete a client or your account?</strong> Use "Delete client" on the client's page, or Account settings to
            delete your account.
          </li>
          <li>
            <strong>Found a security problem?</strong> Please email us straight away and don't share details publicly.
          </li>
        </ul>
      </section>
      <section>
        <h2>Already logged in?</h2>
        <p>
          You can also use <strong>Send feedback</strong> in the app's sidebar to report a problem from the page you're on.
        </p>
      </section>
    </Page>
  );
}
