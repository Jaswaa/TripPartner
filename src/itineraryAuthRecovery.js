export const requestItineraryWithSessionRecovery = async ({
  request,
  revalidateSession,
  invalidateSession,
}) => {
  try {
    return { status: 'authenticated', data: await request() }
  } catch (error) {
    if (error.status !== 401) throw error
  }

  let session
  try {
    session = await revalidateSession()
  } catch (error) {
    invalidateSession()
    throw error
  }

  if (!session?.user) {
    invalidateSession()
    return { status: 'unauthenticated' }
  }

  try {
    return {
      status: 'authenticated',
      data: await request(session.csrfToken),
    }
  } catch (error) {
    if (error.status !== 401) throw error
    invalidateSession()
    return { status: 'unauthenticated' }
  }
}
