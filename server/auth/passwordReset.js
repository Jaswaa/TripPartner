import { createHash, randomBytes } from 'node:crypto'

export const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000
const BREVO_SEND_URL = 'https://api.brevo.com/v3/smtp/email'
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const RESET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

export const createPasswordResetToken = () => randomBytes(32).toString('base64url')

export const hashPasswordResetToken = (token) => createHash('sha256')
  .update(token)
  .digest('hex')

export const hashClientIp = (ip) => createHash('sha256')
  .update(String(ip || 'unknown'))
  .digest('hex')

export const isValidResetTokenFormat = (token) => (
  typeof token === 'string' && RESET_TOKEN_PATTERN.test(token)
)

export const isPasswordBasedUser = (user) => (
  typeof user?.passwordHash === 'string' && user.passwordHash.startsWith('scrypt$')
)

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

const sanitizeRecipientName = (name) => {
  const cleaned = String(name || 'Traveller')
    .replace(/[\r\n]+/g, ' ')
    .trim()
  return Array.from(cleaned).slice(0, 80).join('') || 'Traveller'
}

export const getPasswordResetEmailConfig = (overrides = {}) => {
  const apiKey = (overrides.apiKey ?? process.env.BREVO_API_KEY ?? '').trim()
  const fromEmail = (overrides.fromEmail ?? process.env.EMAIL_FROM ?? '').trim().toLocaleLowerCase('en-US')
  const fromName = (overrides.fromName ?? process.env.EMAIL_FROM_NAME ?? 'TripPartner').trim() || 'TripPartner'
  const validFrom = Boolean(fromEmail && fromEmail.length <= 254 && EMAIL_PATTERN.test(fromEmail))
  return {
    apiKey,
    fromEmail,
    fromName,
    enabled: Boolean(apiKey && validFrom),
    fetchImpl: overrides.fetchImpl ?? fetch,
    sendMail: typeof overrides.sendMail === 'function' ? overrides.sendMail : null,
  }
}

export const buildPasswordResetEmail = ({ name, resetUrl }) => {
  const safeName = sanitizeRecipientName(name)
  const escapedName = escapeHtml(safeName)
  const escapedUrl = escapeHtml(resetUrl)

  const subject = 'Reset your TripPartner password'
  const textContent = [
    `Hi ${safeName},`,
    '',
    'We received a request to reset your TripPartner password.',
    'Use the link below to choose a new password (expires in 15 minutes and can only be used once):',
    '',
    resetUrl,
    '',
    'If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.',
    '',
    '— TripPartner',
  ].join('\n')

  const htmlContent = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:0;background-color:#0B1120;color:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0B1120;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#172337;border:1px solid #334155;border-radius:20px;padding:32px;">
          <tr>
            <td>
              <p style="margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;color:#FF9F43;">TripPartner Security</p>
              <h1 style="margin:0 0 12px;font-size:24px;line-height:1.3;color:#F1F5F9;">Reset your password</h1>
              <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#CBD5E1;">Hi ${escapedName}, we received a request to reset the password for your TripPartner account. Click the button below to set a new password.</p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0;">
                <tr>
                  <td style="border-radius:12px;background-color:#FF9F43;">
                    <a href="${escapedUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 24px;font-size:14px;font-weight:700;color:#0B1120;text-decoration:none;">Reset Password</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#94A3B8;">This link expires in <strong style="color:#F1F5F9;">15 minutes</strong> and can only be used once. After resetting your password, all existing sessions will be signed out.</p>
              <p style="margin:0 0 16px;font-size:12px;line-height:1.5;color:#64748B;word-break:break-all;">Or copy this link into your browser:<br /><a href="${escapedUrl}" style="color:#38BDF8;text-decoration:underline;">${escapedUrl}</a></p>
              <hr style="border:none;border-top:1px solid #334155;margin:20px 0;" />
              <p style="margin:0;font-size:12px;line-height:1.5;color:#64748B;">If you didn't request this, you can safely ignore this email. Your account remains secure.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`

  return { subject, textContent, htmlContent }
}

export const buildGoogleOnlyNoticeEmail = ({ name, loginUrl }) => {
  const safeName = sanitizeRecipientName(name)
  const escapedName = escapeHtml(safeName)
  const escapedUrl = escapeHtml(loginUrl)

  const subject = 'Sign in to TripPartner with Google'
  const textContent = [
    `Hi ${safeName},`,
    '',
    'We received a password reset request for your TripPartner account.',
    'This account uses Google Sign-In and does not have a TripPartner password set, so no password reset link was created.',
    '',
    'Use "Continue with Google" on the login page to access your account:',
    loginUrl,
    '',
    'If you did not request this, you can safely ignore this email.',
    '',
    '— TripPartner',
  ].join('\n')

  const htmlContent = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:0;background-color:#0B1120;color:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0B1120;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#172337;border:1px solid #334155;border-radius:20px;padding:32px;">
          <tr>
            <td>
              <p style="margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;color:#FF9F43;">TripPartner Security</p>
              <h1 style="margin:0 0 12px;font-size:24px;line-height:1.3;color:#F1F5F9;">Use Google to sign in</h1>
              <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#CBD5E1;">Hi ${escapedName}, we received a password reset request for your TripPartner account. Your account is linked to <strong style="color:#F1F5F9;">Google Sign-In</strong> and does not have a separate password, so no reset link was created.</p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0;">
                <tr>
                  <td style="border-radius:12px;background-color:#FF9F43;">
                    <a href="${escapedUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 24px;font-size:14px;font-weight:700;color:#0B1120;text-decoration:none;">Go to TripPartner Login</a>
                  </td>
                </tr>
              </table>
              <hr style="border:none;border-top:1px solid #334155;margin:20px 0;" />
              <p style="margin:0;font-size:12px;line-height:1.5;color:#64748B;">If you didn't request this, you can safely ignore this email. Your account remains secure.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`

  return { subject, textContent, htmlContent }
}

export const sendBrevoEmail = async ({
  config,
  toEmail,
  toName,
  subject,
  htmlContent,
  textContent,
}) => {
  if (config.sendMail) {
    await config.sendMail({ toEmail, toName, subject, htmlContent, textContent })
    return
  }

  if (!config.enabled) {
    throw new Error('Password reset email provider is not configured.')
  }

  const controller = new AbortController()
  const timer = globalThis.setTimeout(() => controller.abort(), 10_000)
  let response
  try {
    response = await config.fetchImpl(BREVO_SEND_URL, {
      method: 'POST',
      headers: {
        'api-key': config.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: config.fromName,
          email: config.fromEmail,
        },
        to: [
          {
            email: toEmail,
            name: sanitizeRecipientName(toName),
          },
        ],
        subject,
        htmlContent,
        textContent,
      }),
      signal: controller.signal,
    })
  } catch {
    throw new Error('Could not reach Brevo email service.')
  } finally {
    globalThis.clearTimeout(timer)
  }

  if (!response.ok) {
    let errorCode = ''
    try {
      const errBody = await response.json()
      if (typeof errBody?.code === 'string' && /^[a-z0-9_.-]{1,64}$/i.test(errBody.code)) {
        errorCode = ` (${errBody.code})`
      }
    } catch {
      errorCode = ''
    }
    throw new Error(`Brevo email request failed with status ${response.status}${errorCode}.`)
  }
}
