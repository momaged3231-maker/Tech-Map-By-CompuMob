import { Module } from '@nestjs/common';
import { LogMailer } from './log.mailer';
import { MAIL_PORT } from './mail.port';
import { SmtpMailer } from './smtp.mailer';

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
      useFactory: () => {
        const url = process.env.SMTP_URL?.trim();
        const from = process.env.MAIL_FROM?.trim();
        if (!url || !from) return new LogMailer();
        return new SmtpMailer({ url, from });
      },
    },
  ],
  exports: [MAIL_PORT],
})
export class MailModule {}
