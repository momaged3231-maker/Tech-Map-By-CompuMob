import { Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import type { MailPort, OutboundMail } from './mail.port';

export interface SmtpSettings {
  url: string;
  from: string;
}

/**
 * SMTP through nodemailer: the cheapest path that is not a paid dependency. It works
 * with a provider's free tier, with Supabase's own SMTP, or with a mailbox the client
 * already has, and the only thing that changes between them is the URL.
 *
 * A send failure is thrown so the caller can decide; the invitation itself must not
 * depend on it, which is why the service catches this and reports the outcome.
 */
export class SmtpMailer implements MailPort {
  readonly transport = 'smtp' as const;
  private readonly logger = new Logger('Mail');
  private readonly sender: Transporter;

  constructor(private readonly settings: SmtpSettings) {
    this.sender = createTransport(settings.url);
  }

  async send(mail: OutboundMail): Promise<void> {
    await this.sender.sendMail({ from: this.settings.from, to: mail.to, subject: mail.subject, text: mail.text });
    this.logger.log(`sent "${mail.subject}" to ${mail.to}`);
  }
}
