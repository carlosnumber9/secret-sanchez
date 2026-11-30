import { createTransport } from "nodemailer";
import { getEnv } from "@/lib/env";

export function createGmailTransport(credentials: { user: string; password: string }, pooled = false) {
  return createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: credentials.user, pass: credentials.password },
    tls: { minVersion: "TLSv1.2" },
    connectionTimeout: 5_000,
    greetingTimeout: 5_000,
    socketTimeout: 10_000,
    pool: pooled,
    ...(pooled ? { maxConnections: 1, maxMessages: 4, maxRequeues: 0 } : {}),
    logger: false,
    debug: false,
    disableFileAccess: true,
    disableUrlAccess: true
  });
}

export function getGmailDelivery(pooled = false) {
  const { gmailUser, gmailAppPassword } = getEnv();
  if (!gmailUser || !gmailAppPassword) return null;
  return {
    sender: gmailUser,
    transport: createGmailTransport({ user: gmailUser, password: gmailAppPassword }, pooled)
  };
}
