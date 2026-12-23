import { createMailer } from './mail.module';

describe('createMailer', () => {
  it('falls back to the log transport when SMTP is not configured', () => {
    expect(createMailer({}).transport).toBe('log');
    expect(createMailer({ SMTP_URL: 'smtp://user:pass@example.test:587' }).transport).toBe('log');
    expect(createMailer({ MAIL_FROM: 'TechMap <no-reply@example.test>' }).transport).toBe('log');
  });

  it('uses SMTP only when both settings are present', () => {
    const mailer = createMailer({
      SMTP_URL: 'smtp://user:pass@example.test:587',
      MAIL_FROM: 'TechMap <no-reply@example.test>',
    });
    expect(mailer.transport).toBe('smtp');
  });
});
