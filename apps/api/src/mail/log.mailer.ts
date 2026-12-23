import { Logger } from '@nestjs/common';
import type { MailPort, OutboundMail } from './mail.port';

/**
 * Used when no SMTP settings are configured. It sends nothing and writes one line,
 * so a development or a not-yet-configured deployment can still create invitations
 * and see the link it would have mailed. It never logs a body, only the recipient,
 * the subject and the link, because a body is where a secret would end up.
 */
export class LogMailer implements MailPort {
  readonly transport = 'log' as const;
  private readonly logger = new Logger('Mail');

  async send(mail: OutboundMail): Promise<void> {
    const link = /https?:\/\/\S+/.exec(mail.text)?.[0] ?? '(no link)';
    this.logger.log(`would send "${mail.subject}" to ${mail.to}: ${link}`);
  }
}
