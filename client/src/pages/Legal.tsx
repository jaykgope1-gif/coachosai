import { BrandMark } from "@/components/Brand";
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
      <Link href="/login">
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
          Boipelo Kgope in South Africa, who is responsible for the data described here. Questions about privacy: <Mail />.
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
            an optional email, an optional WhatsApp number (only so the coach can open a WhatsApp chat with the client from
            CoachOS; it is never sent to the AI and never shown on the client's pages), goal, experience level, sessions per
            week, equipment, and injury notes.
          </li>
          <li>
            <strong>Check-ins:</strong> the client's answers (energy, sleep, sessions completed, pain or niggles, what they want
            help with) and the AI-written summary. Before each check-in is sent, the client ticks a box agreeing that their coach
            will see it, that it may include health information, and that an AI (Google Gemini) summarises it for the coach.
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
          <li>
            <strong>Security log:</strong> when a coach logs in (or a wrong password is tried), signs up, changes their
            password or deletes something important, we record the time, the internet address and the type of device (for
            example "Chrome on Android"). Only the operator can see it; it is used to spot and stop attacks on accounts and
            is deleted after 90 days. It never holds passwords or client details.
          </li>
          <li>
            <strong>Beta access requests:</strong> if you ask for access on our home page, we keep your name, email, optional
            WhatsApp number, the kind of coaching you do and roughly how many clients you have, only to decide on and send your
            invite. It is never sent to the AI. Ask us at any time and we delete it; it is also deleted with your account.
          </li>
        </ul>
      </section>

      <section>
        <h2>What is sent to Google Gemini (our AI provider)</h2>
        <p>To write program drafts and check-in summaries, we send Google's Gemini service:</p>
        <ul>
          <li>the client's <strong>initials</strong> only (never their name or email),</li>
          <li>their goal, experience level, sessions per week, equipment and injury notes,</li>
          <li>any extra instructions the coach types for a program, and</li>
          <li>the client's <strong>check-in answers</strong>.</li>
        </ul>
        <p className="mt-2">
          Notes and answers are sent as written, so anything typed into them (including a name) reaches Google. That's one more
          reason to keep them to training details.
        </p>
        <p className="mt-2">
          Progress photos and training logs are <strong>never</strong> sent to Google or any AI service. During the beta we use
          Google's <strong>free</strong> Gemini tier. On the free tier Google may use the content we send (the items listed
          above) to provide, improve and develop its products, and people at Google may read it for that purpose. Please keep
          notes and check-in answers to training details and don't include anything you wouldn't want Google to see. AI output
          is a draft for the coach to review, not medical advice.
        </p>
      </section>

      <section>
        <h2>Where data is kept</h2>
        <p>
          Data is stored in a managed MySQL database operated for us by DigitalOcean in London, United Kingdom. Encrypted
          connections are used between the app and the database, and only the app is allowed to connect to it. DigitalOcean
          takes an automatic backup every day, stored with the database in the same region and kept for 7 days. Progress photos are switched off during the beta, so no photo storage is used.
        </p>
      </section>

      <section>
        <h2>Deleting data</h2>
        <ul>
          <li>A coach can permanently delete a client, which removes their check-ins, programs, notes, training logs and photos.</li>
          <li>A coach can permanently delete their own account and everything in it from Account settings.</li>
          <li>Clients who want their data removed can ask their coach, or contact us at <Mail />.</li>
          <li>Deleted data may remain in backups for up to 7 days before it is removed.</li>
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
          You can ask to see, correct or delete your data by emailing <Mail />. [Add the rights, legal basis and authority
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
          CoachOS AI is an invite-only private beta run by Boipelo Kgope (South Africa). Features may change, break or be removed, and the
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
          details, passwords or photos. We aim to reply within 2 working days during the beta.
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
