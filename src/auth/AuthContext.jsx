import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { authRequest, restoreAuthSession } from './authApi.js'
import { AuthContext } from './authContext.js'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState('loading')
  const [csrfToken, setCsrfToken] = useState('')
  const csrfTokenRef = useRef('')

  const storeCsrfToken = useCallback((token) => {
    csrfTokenRef.current = token
    setCsrfToken(token)
  }, [])

  useEffect(() => {
    let active = true

    restoreAuthSession()
      .then((session) => {
        if (!active) return
        setUser(session.user)
        storeCsrfToken(session.csrfToken)
        setStatus(session.user ? 'authenticated' : 'unauthenticated')
      })
      .catch(() => {
        if (!active) return
        setUser(null)
        setStatus('unauthenticated')
      })

    return () => {
      active = false
    }
  }, [storeCsrfToken])

  const ensureCsrfToken = useCallback(async () => {
    if (csrfTokenRef.current) return csrfTokenRef.current
    const data = await authRequest('/csrf')
    storeCsrfToken(data.csrfToken)
    return data.csrfToken
  }, [storeCsrfToken])

  const signIn = useCallback(async (credentials) => {
    const token = await ensureCsrfToken()
    const data = await authRequest('/login', {
      method: 'POST',
      body: credentials,
      csrfToken: token,
    })
    setUser(data.user)
    setStatus('authenticated')
    storeCsrfToken(data.csrfToken)
    return data.user
  }, [ensureCsrfToken, storeCsrfToken])

  const signUp = useCallback(async (account) => {
    const token = await ensureCsrfToken()
    const data = await authRequest('/register', {
      method: 'POST',
      body: account,
      csrfToken: token,
    })
    setUser(data.user)
    setStatus('authenticated')
    storeCsrfToken(data.csrfToken)
    return data.user
  }, [ensureCsrfToken, storeCsrfToken])

  const signOut = useCallback(async () => {
    const token = await ensureCsrfToken()
    const data = await authRequest('/logout', {
      method: 'POST',
      csrfToken: token,
    })
    setUser(null)
    setStatus('unauthenticated')
    storeCsrfToken(data.csrfToken)
  }, [ensureCsrfToken, storeCsrfToken])

  const revalidateSession = useCallback(async () => {
    setStatus('loading')
    try {
      const session = await restoreAuthSession()
      setUser(session.user)
      storeCsrfToken(session.csrfToken)
      setStatus(session.user ? 'authenticated' : 'unauthenticated')
      return session
    } catch (error) {
      setUser(null)
      storeCsrfToken('')
      setStatus('unauthenticated')
      throw error
    }
  }, [storeCsrfToken])

  const invalidateSession = useCallback(() => {
    setUser(null)
    storeCsrfToken('')
    setStatus('unauthenticated')
  }, [storeCsrfToken])

  const updateProfile = useCallback(async (profile) => {
    const token = await ensureCsrfToken()
    const data = await authRequest('/me', {
      method: 'PATCH',
      body: profile,
      csrfToken: token,
    })
    setUser(data.user)
    return data.user
  }, [ensureCsrfToken])

  const prepareGoogleLink = useCallback(async (currentPassword) => {
    const token = await ensureCsrfToken()
    return authRequest('/google/link/prepare', {
      method: 'POST',
      body: { currentPassword },
      csrfToken: token,
    })
  }, [ensureCsrfToken])

  const unlinkGoogle = useCallback(async () => {
    const token = await ensureCsrfToken()
    const data = await authRequest('/google/link', {
      method: 'DELETE',
      csrfToken: token,
    })
    setUser(data.user)
    return data
  }, [ensureCsrfToken])

  const requestPasswordReset = useCallback(async (email) => {
    const token = await ensureCsrfToken()
    return authRequest('/forgot-password', {
      method: 'POST',
      body: { email },
      csrfToken: token,
    })
  }, [ensureCsrfToken])

  const resetPassword = useCallback(async ({ token: resetToken, password }) => {
    const csrf = await ensureCsrfToken()
    const data = await authRequest('/reset-password', {
      method: 'POST',
      body: { token: resetToken, password },
      csrfToken: csrf,
    })
    setUser(null)
    setStatus('unauthenticated')
    if (data.csrfToken) storeCsrfToken(data.csrfToken)
    return data
  }, [ensureCsrfToken, storeCsrfToken])

  const value = useMemo(() => ({
    user,
    status,
    csrfToken,
    signIn,
    signUp,
    signOut,
    revalidateSession,
    invalidateSession,
    updateProfile,
    prepareGoogleLink,
    unlinkGoogle,
    requestPasswordReset,
    resetPassword,
    ensureCsrfToken,
  }), [
    user,
    status,
    csrfToken,
    signIn,
    signUp,
    signOut,
    revalidateSession,
    invalidateSession,
    updateProfile,
    prepareGoogleLink,
    unlinkGoogle,
    requestPasswordReset,
    resetPassword,
    ensureCsrfToken,
  ])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
