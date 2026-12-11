import { Link } from 'react-router-dom';

/**
 * What the app actually does with a person's data, read off the code rather
 * than boilerplate: the Prisma models in prisma/schema.prisma, the auth routes
 * and the outbound calls in server.js, and the two things the browser keeps.
 */
const collected = [
  {
    title: 'Your account',
    body: 'Your email address and a password stored as a bcrypt hash, never in plain text. We also keep the role label on the account and the date it was created. If you sign in with Google, Google confirms who you are and we store the email address it returns, plus a random password hash so the account exists like any other.',
  },
  {
    title: 'The research you run',
    body: 'Every question you submit, the agents it used, what each agent returned, and the written report that was produced are stored against your workspace so you can reopen or export them later.',
  },
  {
    title: 'Documents you upload',
    body: 'The file name, size, type and storage path, the text extracted from it, and the chunks of that text with their embeddings, which is what lets the search find the right passage. Do not upload anything you are not allowed to store.',
  },
  {
    title: 'What you save and share',
    body: 'Bookmarks, results you share with teammates (including the email addresses you share with and the permission you gave), comments, team chat messages, and the email address you enter if you join the paid-plan waitlist.',
  },
  {
    title: 'What stays in your browser',
    body: 'A sign-in token, your email and your light or dark theme choice, all in local storage. There is no third-party analytics or advertising script on the site.',
  },
];

const leaving = [
  ['ClinicalTrials.gov', 'Your search terms, so it can return matching trials.'],
  ['Google Gemini', 'Your question, the document chunks being searched, and the text it is asked to write.'],
  ['Tavily and Google Patents', 'Your search terms, when those keys are configured on the deployment.'],
  ['Sarvam', 'The audio you record, when voice is enabled and its key is configured.'],
  ['Google', 'Only when you choose to sign in with Google.'],
  ['Vercel and the database host', 'Hosting, request logs and the Postgres database where the rows above live.'],
];

export default function Privacy() {
  return (
    <section className="mx-auto max-w-3xl px-6 py-16 sm:py-20">
      <p className="mb-3 font-mono text-sm font-semibold tracking-widest text-primary dark:text-primary-light">PRIVACY</p>
      <h1 className="mb-4 font-display text-3xl font-semibold text-slate-900 dark:text-white sm:text-4xl">
        What CureCoders does with your data
      </h1>
      <p className="mb-10 text-base leading-relaxed text-slate-600 dark:text-slate-300">
        This page describes the app as it is built today. It is short on purpose: it lists what is
        stored, where it goes, and how to get rid of it. Last updated 11 December 2026.
      </p>

      <h2 className="mb-4 font-display text-xl font-semibold text-slate-900 dark:text-white">What is stored</h2>
      <div className="mb-10 space-y-5">
        {collected.map((item) => (
          <div key={item.title}>
            <h3 className="mb-1 text-sm font-semibold text-slate-900 dark:text-white">{item.title}</h3>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{item.body}</p>
          </div>
        ))}
      </div>

      <h2 className="mb-4 font-display text-xl font-semibold text-slate-900 dark:text-white">Where it is kept</h2>
      <p className="mb-10 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        In a hosted Postgres database, reached through Prisma. Sign-in uses the app&apos;s own JSON Web
        Tokens, not a third-party identity service, unless you choose Google sign-in. Your IP address
        is used in memory to rate-limit requests and is not written to the database. No payment
        details are collected, because nothing on this site takes payment.
      </p>

      <h2 className="mb-4 font-display text-xl font-semibold text-slate-900 dark:text-white">What leaves the site</h2>
      <p className="mb-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        Running a question means calling outside services. These are the only ones the app contacts:
      </p>
      <ul className="mb-10 space-y-2">
        {leaving.map(([name, what]) => (
          <li key={name} className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-white">{name}</span>: {what}
          </li>
        ))}
      </ul>

      <h2 className="mb-4 font-display text-xl font-semibold text-slate-900 dark:text-white">Deleting it</h2>
      <p className="mb-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        History has a Clear All button that removes every saved run on your account, and each
        bookmark, comment and uploaded document can be deleted on its own. That covers everything
        the app writes for you, except the account row itself.
      </p>
      <p className="mb-10 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        There is no self-serve delete-account button yet. To have the account and every row tied to
        it removed, open an issue at{' '}
        <a
          href="https://github.com/Samrudh2006/orchids-curecoders/issues"
          className="font-medium text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary dark:text-primary-light"
          target="_blank"
          rel="noreferrer"
        >
          github.com/Samrudh2006/orchids-curecoders/issues
        </a>{' '}
        and it will be deleted. Data is kept until you delete it; nothing expires on its own.
      </p>

      <div className="flex flex-wrap gap-3 border-t border-slate-200 pt-8 dark:border-slate-800">
        <Link to="/terms" className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:border-primary hover:text-primary dark:border-slate-700 dark:text-slate-200">
          Terms of use
        </Link>
        <Link to="/" className="rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-dark">
          Back to the workspace
        </Link>
      </div>
    </section>
  );
}
