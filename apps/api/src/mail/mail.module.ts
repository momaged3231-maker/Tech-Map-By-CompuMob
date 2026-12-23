import { Module } from '@nestjs/common';
import { LogMailer } from './log.mailer';
import { MAIL_PORT, type MailPort } from './mail.port';
import { SmtpMailer } from './smtp.mailer';

/**
 * Picks the transport from the environment. Exported so the choice is testable: a
 * deployment with no mail settings must fall back to the log transport rather than
 * throwing at startup, and one with settings must use them.
 */
export function createMailer(env: NodeJS.ProcessEnv = process.env): MailPort {
  const url = env.SMTP_URL?.trim();
  const from = env.MAIL_FROM?.trim();
  if (!url || !from) return new LogMailer();
  return new SmtpMailer({ url, from });
}

/**
 * Chooses the mail transport once, at startup, from the environment:
 * SMTP_URL and MAIL_FROM present means real mail; absent means the log transport,
 * which keeps invitations working (the link is shown in the members screen) without
 * pretending a message went out.
 */
@Module({
  providers: [
    {
      provide: MAIL_PORT,
      useFactory: () => createMailer(),
    },
  ],
  exports: [MAIL_PORT],
})
export class MailModule {}
