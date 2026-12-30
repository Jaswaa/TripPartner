export const OAUTH_ERROR_MESSAGES = Object.freeze({
  google_cancelled: 'Google sign-in was cancelled. You can try again or use your email and password.',
  google_unavailable: 'Google Sign-In is not configured right now. Please sign in with your email and password.',
  google_state_invalid: 'Your Google sign-in session expired or could not be verified. Please try again.',
  google_verification_failed: 'We could not verify your Google account details. Please try again.',
  google_account_exists: 'An account with this email already exists. Sign in with your email and password, then link Google from your Profile page.',
  google_already_in_use: 'This Google account is already linked to a different TripPartner profile.',
  google_link_session_expired: 'Your session expired before linking Google. Please sign in again and retry from Profile.',
  google_failed: 'Google sign-in could not be completed. Please try again.',
})

export const OAUTH_NOTICE_MESSAGES = Object.freeze({
  google_linked: 'Your Google account is now linked. You can use Continue with Google on future visits.',
  google_already_linked: 'Your Google account is already linked to this profile.',
})

export const getOAuthQueryMessage = (search) => {
  const params = new URLSearchParams(search || '')
  const errorKey = params.get('auth_error')
  const noticeKey = params.get('auth_notice')
  if (errorKey && Object.hasOwn(OAUTH_ERROR_MESSAGES, errorKey)) {
    return { tone: 'error', text: OAUTH_ERROR_MESSAGES[errorKey] }
  }
  if (noticeKey && Object.hasOwn(OAUTH_NOTICE_MESSAGES, noticeKey)) {
    return { tone: 'success', text: OAUTH_NOTICE_MESSAGES[noticeKey] }
  }
  return null
}
