import { getAdminAuth } from './_lib/firebaseAdmin.js';
import {
  assertRateLimit,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/auth.js';

/**
 * Branded HTML verification email endpoint (feature-flagged behind EMAIL_PROVIDER=custom).
 * Uses Firebase Admin `generateEmailVerificationLink` + Resend REST API (free tier: 3,000/mo).
 *
 * Required server env vars when EMAIL_PROVIDER=custom:
 *   EMAIL_PROVIDER=custom
 *   RESEND_API_KEY=<secret from resend.com>
 *   EMAIL_FROM="PU Mess Today <verify@yourdomain.com>"
 *   APP_ORIGIN=https://pu-mess-today.vercel.app
 */
export function buildVerificationEmailHtml(actionLink: string): string {
  const safeHref = actionLink.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 16px;background:#F8F6F0;font-family:Inter,system-ui,-apple-system,sans-serif;color:#292724;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background:#FFFFFF;border-radius:16px;border:1px solid #E9E2D6;overflow:hidden;">
    <tr>
      <td style="padding:28px 28px 12px 28px;text-align:center;">
        <div style="font-family:Georgia,serif;font-size:22px;font-weight:700;color:#812F35;">PU Mess Today</div>
      </td>
    </tr>
    <tr>
      <td style="padding:8px 28px 28px 28px;text-align:center;">
        <h1 style="margin:0 0 12px 0;font-family:Georgia,serif;font-size:24px;color:#292724;">Verify your email</h1>
        <p style="margin:0 0 24px 0;font-size:15px;line-height:1.55;color:#5B554C;">
          Confirm your Parul University email address to view today’s hostel food photos, vote, and comment.
        </p>
        <a href="${safeHref}" style="display:inline-block;padding:13px 28px;background:#812F35;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;border-radius:12px;">
          Verify my email
        </a>
        <p style="margin:24px 0 0 0;font-size:12px;line-height:1.5;color:#787066;">
          Ignore this email if you did not sign up for PU Mess Today.
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding:14px 28px;background:#F8F6F0;border-top:1px solid #E9E2D6;text-align:center;font-size:11px;color:#787066;">
        Independent student project, not affiliated with Parul University.
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildVerificationEmailText(actionLink: string): string {
  return [
    'PU Mess Today — Verify your email',
    '',
    'Confirm your Parul University email address by opening this link:',
    actionLink,
    '',
    'Ignore this if you did not sign up.',
    '',
    'Independent student project, not affiliated with Parul University.',
  ].join('\n');
}

function getClientIp(req: ApiRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  return 'unknown';
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  if (process.env.EMAIL_PROVIDER !== 'custom') {
    return sendJson(res, 501, {
      error: 'Custom email provider is disabled. Using Firebase built-in verification email.',
    });
  }

  try {
    const authHeader = req.headers.authorization;
    const rawToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    if (!rawToken) {
      return sendJson(res, 401, { error: 'Missing Authorization token.' });
    }

    let decoded;
    try {
      decoded = await getAdminAuth().verifyIdToken(rawToken);
    } catch {
      return sendJson(res, 401, { error: 'Invalid or expired session.' });
    }

    const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
    if (!email.endsWith('@paruluniversity.ac.in')) {
      return sendJson(res, 403, { error: 'Only @paruluniversity.ac.in addresses are allowed.' });
    }
    if (decoded.email_verified === true) {
      return sendJson(res, 200, { alreadyVerified: true });
    }

    // Rate limit per user AND per IP
    const ip = getClientIp(req);
    const [userOk, ipOk] = await Promise.all([
      assertRateLimit('verify_email_uid', decoded.uid, 3, 3600),
      assertRateLimit('verify_email_ip', ip, 10, 3600),
    ]);
    if (!userOk || !ipOk) {
      return sendJson(res, 429, { error: 'Too many verification emails sent. Wait a bit.' });
    }

    const resendKey = process.env.RESEND_API_KEY?.trim();
    const fromAddr = process.env.EMAIL_FROM?.trim();
    const appOrigin = (process.env.APP_ORIGIN?.trim() || 'https://pu-mess-today.vercel.app').replace(
      /\/+$/,
      '',
    );
    if (!resendKey || !fromAddr) {
      return sendJson(res, 503, { error: 'Custom email provider secrets are not configured.' });
    }

    const actionLink = await getAdminAuth().generateEmailVerificationLink(email, {
      url: `${appOrigin}/auth/action`,
    });

    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddr,
        to: [email],
        subject: 'Verify your email for PU Mess Today',
        html: buildVerificationEmailHtml(actionLink),
        text: buildVerificationEmailText(actionLink),
      }),
    });

    if (!emailRes.ok) {
      const errText = await emailRes.text().catch(() => '');
      console.error('[api/send-verification-email] Resend failed:', emailRes.status, errText);
      return sendJson(res, 502, { error: 'Email provider rejected the request.' });
    }

    return sendJson(res, 200, { sent: true });
  } catch (err) {
    console.error('[api/send-verification-email]', err);
    return sendJson(res, 500, { error: 'Could not send verification email.' });
  }
}
