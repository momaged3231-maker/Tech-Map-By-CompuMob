/** Injection token for the outbound mail path. */
export const MAIL_PORT = Symbol('MAIL_PORT');

export interface OutboundMail {
  to: string;
  subject: string;
  /** Plain text only. Invitations carry a link and a sentence, nothing that needs markup. */
  text: string;
}

/**
 * The one thing the application needs from email: send a short plain-text message.
 * Everything else (provider, credentials, retries) belongs to the adapter.
 */
export interface MailPort {
  send(mail: OutboundMail): Promise<void>;
  /** Where the mail went, for a log line or a test: "smtp", or "log" when unconfigured. */
  readonly transport: 'smtp' | 'log';
}
