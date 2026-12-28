import nodemailer from "nodemailer";
import { env } from "../../config/env.js";
export interface Mailer {
  sendVerification(to: string, link: string): Promise<void>;
  sendPasswordReset(to: string, link: string): Promise<void>;
  sendAlreadyRegistered(to: string): Promise<void>;
}
export class ConsoleMailer implements Mailer {
  private log(message: string) {
    if (env.NODE_ENV === "production") {
      throw new Error("ConsoleMailer must not be used in production.");
    }
    console.log(message);
  }
  async sendVerification(to: string, link: string) {
    this.log(`[mail] verify ${to}: ${link}`);
  }
  async sendPasswordReset(to: string, link: string) {
    this.log(`[mail] reset ${to}: ${link}`);
  }
  async sendAlreadyRegistered(to: string) {
    this.log(`[mail] ${to} tried to register but already has an account`);
  }
}
export class SmtpMailer implements Mailer {
  private transport = nodemailer.createTransport(env.SMTP_URL!);
  private send(to: string, subject: string, text: string) {
    return this.transport.sendMail({ from: env.MAIL_FROM, to, subject, text });
  }
  sendVerification(to: string, link: string) {
    return this.send(
      to,
      "Confirm your email address",
      `Confirm your email address:\n\n${link}\n\nIf you did not create an account, ignore this message.`,
    ).then(() => undefined);
  }
  sendPasswordReset(to: string, link: string) {
    return this.send(
      to,
      "Reset your password",
      `Reset your password (valid for 30 minutes):\n\n${link}\n\nIf you did not ask for this, ignore this message.`,
    ).then(() => undefined);
  }
  sendAlreadyRegistered(to: string) {
    return this.send(
      to,
      "You already have an account",
      "Someone tried to register with this address, but an account already exists. Use the password reset page if you forgot your password.",
    ).then(() => undefined);
  }
}
let current: Mailer | undefined;
export function getMailer(): Mailer {
  if (!current && env.SMTP_URL) {
    current = new SmtpMailer();
  }
  if (!current) {
    if (env.NODE_ENV === "production") {
      throw new Error(
        "No mailer configured. Call setMailer() with a real provider before production.",
      );
    }
    current = new ConsoleMailer();
  }
  return current;
}
export function setMailer(mailer: Mailer): void {
  current = mailer;
}
