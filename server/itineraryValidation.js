const MAX_VALIDATION_ERRORS = 50

const timeToMinutes = (value) => {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    return Number.NaN
  }

  const [hours, minutes] = value.split(':').map(Number)
  return (hours * 60) + minutes
}

const expectedDayType = (dayNumber, tripDays) => {
  if (tripDays === 1) return 'arrival_and_departure'
  if (dayNumber === 1) return 'arrival'
  if (dayNumber === tripDays) return 'departure'
  return 'sightseeing'
}

export const getItineraryValidationErrors = (itinerary, tripDays) => {
  const errors = []
  let omittedErrors = 0
  const addError = (path, message) => {
    if (errors.length < MAX_VALIDATION_ERRORS) {
      errors.push(`${path} ${message}`)
    } else {
      omittedErrors += 1
    }
  }
  const checkText = (object, key, path) => {
    if (object?.[key] === undefined) {
      addError(path, 'is required.')
    } else if (typeof object[key] !== 'string' || !object[key].trim()) {
      addError(path, 'must be a non-empty string.')
    }
  }
  const checkNonNegativeNumber = (object, key, path) => {
    if (object?.[key] === undefined) {
      addError(path, 'is required.')
    } else if (!Number.isFinite(object[key]) || object[key] < 0) {
      addError(path, 'must be a finite non-negative number.')
    }
  }

  if (!itinerary || typeof itinerary !== 'object' || Array.isArray(itinerary)) {
    return ['itinerary must be an object.']
  }

  checkText(itinerary, 'title', 'title')
  checkText(itinerary, 'overview', 'overview')
  checkNonNegativeNumber(itinerary, 'estimatedCostPerPersonINR', 'estimatedCostPerPersonINR')
  checkNonNegativeNumber(itinerary, 'estimatedCostGroupINR', 'estimatedCostGroupINR')
  checkText(itinerary, 'costEstimateNote', 'costEstimateNote')

  if (!Array.isArray(itinerary.days)) {
    addError('days', itinerary.days === undefined
      ? 'is required and must be an array.'
      : 'must be an array.')
  } else {
    if (itinerary.days.length !== tripDays) {
      addError('days', `must contain exactly ${tripDays} entries; received ${itinerary.days.length}.`)
    }

    for (let dayIndex = 0; dayIndex < Math.min(itinerary.days.length, tripDays); dayIndex += 1) {
      const day = itinerary.days[dayIndex]
      const dayPath = `days[${dayIndex}]`
      if (!day || typeof day !== 'object' || Array.isArray(day)) {
        addError(dayPath, 'must be an object.')
        continue
      }

      const expectedNumber = dayIndex + 1
      if (day.day !== expectedNumber) {
        addError(`${dayPath}.day`, `must equal ${expectedNumber}.`)
      }
      const dayType = expectedDayType(expectedNumber, tripDays)
      if (day.dayType !== dayType) {
        addError(`${dayPath}.dayType`, `must be "${dayType}".`)
      }
      checkText(day, 'title', `${dayPath}.title`)
      checkNonNegativeNumber(day, 'estimatedCostGroupINR', `${dayPath}.estimatedCostGroupINR`)

      for (const field of ['attractions', 'localFoodSuggestions', 'travelTips']) {
        if (!Array.isArray(day[field])) {
          addError(`${dayPath}.${field}`, 'is required and must be an array of non-empty strings.')
        } else {
          day[field].forEach((item, itemIndex) => {
            if (typeof item !== 'string' || !item.trim()) {
              addError(`${dayPath}.${field}[${itemIndex}]`, 'must be a non-empty string.')
            }
          })
        }
      }

      if (!Array.isArray(day.schedule)) {
        addError(`${dayPath}.schedule`, day.schedule === undefined
          ? 'is required and must be an array.'
          : 'must be an array.')
        continue
      }

      if (day.schedule.length < 6 || day.schedule.length > 14) {
        addError(
          `${dayPath}.schedule`,
          `must contain 6 to 14 activities; received ${day.schedule.length}.`,
        )
      }

      let previousEnd = 0
      let overnightCount = 0
      const activitiesToCheck = day.schedule.slice(0, 14)
      for (let activityIndex = 0; activityIndex < activitiesToCheck.length; activityIndex += 1) {
        const activity = activitiesToCheck[activityIndex]
        const activityPath = `${dayPath}.schedule[${activityIndex}]`
        if (!activity || typeof activity !== 'object' || Array.isArray(activity)) {
          addError(activityPath, 'must be an object.')
          continue
        }

        const start = timeToMinutes(activity.startTime)
        const endTime = timeToMinutes(activity.endTime)
        if (!Number.isFinite(start)) {
          addError(`${activityPath}.startTime`, 'must be a valid 24-hour HH:mm time.')
        }
        if (!Number.isFinite(endTime)) {
          addError(`${activityPath}.endTime`, 'must be a valid 24-hour HH:mm time.')
        }
        if (Number.isFinite(start) && start < previousEnd) {
          addError(`${activityPath}.startTime`, 'must not overlap the previous activity.')
        }

        checkText(activity, 'title', `${activityPath}.title`)
        checkText(activity, 'description', `${activityPath}.description`)
        checkText(activity, 'location', `${activityPath}.location`)
        checkNonNegativeNumber(
          activity,
          'estimatedCostGroupINR',
          `${activityPath}.estimatedCostGroupINR`,
        )

        if (![0, 1].includes(activity.endDayOffset)) {
          addError(`${activityPath}.endDayOffset`, 'must be 0 or 1.')
        }

        const end = Number.isFinite(endTime)
          ? endTime + (activity.endDayOffset === 1 ? 24 * 60 : 0)
          : Number.NaN
        if (
          Number.isFinite(start)
          && Number.isFinite(end)
          && end <= start
        ) {
          addError(`${activityPath}.endTime`, 'must be later than startTime.')
        }
        if (Number.isFinite(end)) previousEnd = end

        if (activity.endDayOffset === 1) {
          overnightCount += 1
          if (
            activityIndex !== day.schedule.length - 1
            || dayIndex === tripDays - 1
          ) {
            addError(activityPath, 'overnight activities must be last and cannot occur on departure day.')
          }
          if (
            Number.isFinite(start)
            && Number.isFinite(end)
            && (end - start < 4 * 60 || end - start > 12 * 60)
          ) {
            addError(activityPath, 'overnight duration must be between 4 and 12 hours.')
          }
          if (!/sleep|overnight|night stay/i.test(activity.title ?? '')) {
            addError(`${activityPath}.title`, 'must identify the overnight stay.')
          }
        }
      }

      const needsOvernight = tripDays > 1 && dayType !== 'departure'
      if (needsOvernight && overnightCount !== 1) {
        addError(`${dayPath}.schedule`, 'must contain exactly one final overnight activity.')
      } else if (!needsOvernight && overnightCount !== 0) {
        addError(`${dayPath}.schedule`, 'must not contain an overnight activity.')
      }
    }
  }

  if (omittedErrors > 0) {
    errors.push(`${omittedErrors} additional validation errors omitted.`)
  }
  return errors
}

export const isValidItinerary = (itinerary, tripDays) => (
  getItineraryValidationErrors(itinerary, tripDays).length === 0
)

/**
 * Validates one sequential chunk of days (startDay..endDay inclusive) belonging to
 * a larger trip of totalDays, keeping the exact same schedule and overnight rules
 * as full-trip validation so failures retry only the affected chunk.
 */
export const getItineraryChunkValidationErrors = (
  chunk,
  { startDay, endDay, totalDays },
) => {
  const errors = []
  const expectedCount = endDay - startDay + 1
  if (!chunk || typeof chunk !== 'object' || Array.isArray(chunk)) {
    return ['chunk must be an object.']
  }

  if (startDay === 1) {
    for (const field of ['title', 'overview', 'costEstimateNote']) {
      if (typeof chunk[field] !== 'string' || !chunk[field].trim()) {
        errors.push(`${field} must be a non-empty string.`)
      }
    }
  }

  if (!Array.isArray(chunk.days)) {
    errors.push('days is required and must be an array.')
    return errors
  }

  if (chunk.days.length !== expectedCount) {
    errors.push(`days must contain exactly ${expectedCount} entries (Days ${startDay}–${endDay}); received ${chunk.days.length}.`)
    return errors
  }

  for (let i = 0; i < expectedCount; i += 1) {
    const day = chunk.days[i]
    const expectedNumber = startDay + i
    const dayPath = `days[${i}]`
    if (!day || typeof day !== 'object' || Array.isArray(day)) {
      errors.push(`${dayPath} must be an object.`)
      continue
    }
    if (day.day !== expectedNumber) {
      errors.push(`${dayPath}.day must equal ${expectedNumber}.`)
    }
    const dayType = expectedDayType(expectedNumber, totalDays)
    if (day.dayType !== dayType) {
      errors.push(`${dayPath}.dayType must be "${dayType}".`)
    }
    if (typeof day.title !== 'string' || !day.title.trim()) {
      errors.push(`${dayPath}.title must be a non-empty string.`)
    }
    if (!Number.isFinite(day.estimatedCostGroupINR) || day.estimatedCostGroupINR < 0) {
      errors.push(`${dayPath}.estimatedCostGroupINR must be a finite non-negative number.`)
    }
    for (const field of ['attractions', 'localFoodSuggestions', 'travelTips']) {
      if (!Array.isArray(day[field]) || day[field].some((item) => typeof item !== 'string' || !item.trim())) {
        errors.push(`${dayPath}.${field} must be an array of non-empty strings.`)
      }
    }
    if (!Array.isArray(day.schedule) || day.schedule.length < 6 || day.schedule.length > 14) {
      errors.push(`${dayPath}.schedule must contain 6 to 14 activities.`)
      continue
    }

    let previousEnd = 0
    let overnightCount = 0
    for (let j = 0; j < day.schedule.length; j += 1) {
      const activity = day.schedule[j]
      const activityPath = `${dayPath}.schedule[${j}]`
      if (!activity || typeof activity !== 'object' || Array.isArray(activity)) {
        errors.push(`${activityPath} must be an object.`)
        continue
      }
      const start = timeToMinutes(activity.startTime)
      const endTime = timeToMinutes(activity.endTime)
      if (!Number.isFinite(start)) errors.push(`${activityPath}.startTime must be a valid 24-hour HH:mm time.`)
      if (!Number.isFinite(endTime)) errors.push(`${activityPath}.endTime must be a valid 24-hour HH:mm time.`)
      if (Number.isFinite(start) && start < previousEnd) errors.push(`${activityPath}.startTime must not overlap the previous activity.`)
      for (const field of ['title', 'description', 'location']) {
        if (typeof activity[field] !== 'string' || !activity[field].trim()) {
          errors.push(`${activityPath}.${field} must be a non-empty string.`)
        }
      }
      if (!Number.isFinite(activity.estimatedCostGroupINR) || activity.estimatedCostGroupINR < 0) {
        errors.push(`${activityPath}.estimatedCostGroupINR must be a finite non-negative number.`)
      }
      if (![0, 1].includes(activity.endDayOffset)) {
        errors.push(`${activityPath}.endDayOffset must be 0 or 1.`)
      }
      const end = Number.isFinite(endTime)
        ? endTime + (activity.endDayOffset === 1 ? 24 * 60 : 0)
        : Number.NaN
      if (Number.isFinite(start) && Number.isFinite(end) && end <= start) {
        errors.push(`${activityPath}.endTime must be later than startTime.`)
      }
      if (Number.isFinite(end)) previousEnd = end
      if (activity.endDayOffset === 1) {
        overnightCount += 1
        if (j !== day.schedule.length - 1 || expectedNumber === totalDays) {
          errors.push(`${activityPath} overnight activities must be last and cannot occur on departure day.`)
        }
        if (Number.isFinite(start) && Number.isFinite(end) && (end - start < 4 * 60 || end - start > 12 * 60)) {
          errors.push(`${activityPath} overnight duration must be between 4 and 12 hours.`)
        }
        if (!/sleep|overnight|night stay/i.test(activity.title ?? '')) {
          errors.push(`${activityPath}.title must identify the overnight stay.`)
        }
      }
    }
    const needsOvernight = totalDays > 1 && dayType !== 'departure'
    if (needsOvernight && overnightCount !== 1) {
      errors.push(`${dayPath}.schedule must contain exactly one final overnight activity.`)
    } else if (!needsOvernight && overnightCount !== 0) {
      errors.push(`${dayPath}.schedule must not contain an overnight activity.`)
    }
  }

  return errors.slice(0, MAX_VALIDATION_ERRORS)
}

/**
 * Ensures backend arithmetic consistency without double-counting shared costs
 * or fabricating lower prices. Reconciles root totals from daily estimates when
 * they drift and computes an explicit budgetSummary comparing estimated vs target.
 */
export const reconcileItineraryBudget = (
  itinerary,
  { travellers, budget, budgetType },
) => {
  const safeTravellers = Math.max(1, Number(travellers) || 1)
  const rawBudget = Number(budget) || 0
  const targetGroupINR = Math.round(
    budgetType === 'total' ? rawBudget : rawBudget * safeTravellers,
  )
  const targetPerPersonINR = Math.round(
    budgetType === 'person' ? rawBudget : rawBudget / safeTravellers,
  )

  const days = Array.isArray(itinerary?.days) ? itinerary.days : []
  const dailyTotalSum = days.reduce(
    (sum, day) => sum + (Number.isFinite(Number(day?.estimatedCostGroupINR)) ? Number(day.estimatedCostGroupINR) : 0),
    0,
  )
  const rawGroupCost = Number.isFinite(Number(itinerary?.estimatedCostGroupINR))
    ? Number(itinerary.estimatedCostGroupINR)
    : 0
  const estimatedGroupINR = dailyTotalSum > 0 && Math.abs(rawGroupCost - dailyTotalSum) > 1
    ? Math.round(dailyTotalSum)
    : Math.round(rawGroupCost)
  const estimatedPerPersonINR = Math.round(estimatedGroupINR / safeTravellers)
  const shortfallGroupINR = Math.max(0, estimatedGroupINR - targetGroupINR)
  const shortfallPerPersonINR = Math.max(0, estimatedPerPersonINR - targetPerPersonINR)
  const withinBudget = targetGroupINR > 0 ? estimatedGroupINR <= targetGroupINR : true

  return {
    ...itinerary,
    estimatedCostGroupINR: estimatedGroupINR,
    estimatedCostPerPersonINR: estimatedPerPersonINR,
    budgetSummary: {
      targetGroupINR,
      targetPerPersonINR,
      estimatedGroupINR,
      estimatedPerPersonINR,
      shortfallGroupINR,
      shortfallPerPersonINR,
      withinBudget,
      isEstimate: true,
    },
  }
}
