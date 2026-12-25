import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getItineraryValidationErrors,
  isValidItinerary,
  reconcileItineraryBudget,
} from './itineraryValidation.js'

const createItinerary = () => ({
  title: 'A practical destination trip',
  overview: 'A balanced arrival and departure itinerary.',
  estimatedCostPerPersonINR: 12_000,
  estimatedCostGroupINR: 24_000,
  costEstimateNote: 'Approximate group estimate.',
  days: [
    {
      day: 1,
      dayType: 'arrival',
      title: 'Arrive and settle in',
      estimatedCostGroupINR: 10_000,
      attractions: ['Local market'],
      localFoodSuggestions: ['Regional lunch'],
      travelTips: ['Confirm current opening hours.'],
      schedule: [
        { startTime: '07:00', endTime: '08:00', endDayOffset: 0, title: 'Breakfast', description: 'Eat before the journey.', location: 'Departure city', estimatedCostGroupINR: 500 },
        { startTime: '08:00', endTime: '11:00', endDayOffset: 0, title: 'Travel to destination', description: 'Allow time for the intercity journey.', location: 'En route', estimatedCostGroupINR: 4_000 },
        { startTime: '11:00', endTime: '12:00', endDayOffset: 0, title: 'Hotel check-in', description: 'Check in and leave bags.', location: 'Hotel', estimatedCostGroupINR: 0 },
        { startTime: '12:00', endTime: '13:00', endDayOffset: 0, title: 'Lunch', description: 'Have a local meal.', location: 'Town centre', estimatedCostGroupINR: 1_000 },
        { startTime: '13:00', endTime: '16:00', endDayOffset: 0, title: 'Rest', description: 'Take a break after travel.', location: 'Hotel', estimatedCostGroupINR: 0 },
        { startTime: '16:00', endTime: '18:00', endDayOffset: 0, title: 'Local walk', description: 'Explore a nearby attraction.', location: 'Old town', estimatedCostGroupINR: 500 },
        { startTime: '18:00', endTime: '19:00', endDayOffset: 0, title: 'Dinner', description: 'Enjoy a regional dinner.', location: 'Old town', estimatedCostGroupINR: 1_000 },
        { startTime: '22:00', endTime: '07:00', endDayOffset: 1, title: 'Sleep / overnight stay', description: 'Rest at the accommodation.', location: 'Hotel', estimatedCostGroupINR: 3_000 },
      ],
    },
    {
      day: 2,
      dayType: 'departure',
      title: 'A relaxed departure',
      estimatedCostGroupINR: 8_000,
      attractions: ['Nearby viewpoint'],
      localFoodSuggestions: ['Breakfast special'],
      travelTips: ['Leave time for the return transfer.'],
      schedule: [
        { startTime: '07:00', endTime: '08:00', endDayOffset: 0, title: 'Wake up and breakfast', description: 'Get ready and have breakfast.', location: 'Hotel', estimatedCostGroupINR: 500 },
        { startTime: '08:00', endTime: '09:00', endDayOffset: 0, title: 'Check out', description: 'Settle the bill and check out.', location: 'Hotel', estimatedCostGroupINR: 0 },
        { startTime: '09:00', endTime: '10:00', endDayOffset: 0, title: 'Travel to viewpoint', description: 'Take a short transfer.', location: 'Nearby viewpoint', estimatedCostGroupINR: 500 },
        { startTime: '10:00', endTime: '11:00', endDayOffset: 0, title: 'Sightseeing', description: 'Enjoy a nearby attraction.', location: 'Viewpoint', estimatedCostGroupINR: 500 },
        { startTime: '11:00', endTime: '12:00', endDayOffset: 0, title: 'Return transfer', description: 'Travel back to collect luggage.', location: 'Town centre', estimatedCostGroupINR: 500 },
        { startTime: '12:00', endTime: '13:00', endDayOffset: 0, title: 'Lunch', description: 'Have lunch before departure.', location: 'Town centre', estimatedCostGroupINR: 1_000 },
      ],
    },
  ],
})

test('accepts a complete chronological schedule with arrival and departure days', () => {
  assert.equal(isValidItinerary(createItinerary(), 2), true)
})

test('rejects schedules that do not match the requested duration', () => {
  assert.equal(isValidItinerary(createItinerary(), 3), false)
})

test('rejects overlapping or out-of-order activities', () => {
  const itinerary = createItinerary()
  itinerary.days[0].schedule[1].startTime = '07:30'
  assert.equal(isValidItinerary(itinerary, 2), false)
})

test('rejects missing activity details and overnight stays on departure day', () => {
  const itinerary = createItinerary()
  itinerary.days[0].schedule[1].location = ''
  assert.equal(isValidItinerary(itinerary, 2), false)

  const departureItinerary = createItinerary()
  departureItinerary.days[1].schedule.push({
    startTime: '22:00',
    endTime: '07:00',
    endDayOffset: 1,
    title: 'Sleep / overnight stay',
    description: 'Stay another night.',
    location: 'Hotel',
    estimatedCostGroupINR: 3_000,
  })
  assert.equal(isValidItinerary(departureItinerary, 2), false)
})

test('reports exact missing and invalid itinerary schema paths', () => {
  const itinerary = createItinerary()
  delete itinerary.title
  delete itinerary.days[0].schedule[0].description
  itinerary.days[0].schedule[1].startTime = '25:00'
  itinerary.days[0].schedule[2].estimatedCostGroupINR = -1

  const errors = getItineraryValidationErrors(itinerary, 2)

  assert.ok(errors.includes('title is required.'))
  assert.ok(errors.includes('days[0].schedule[0].description is required.'))
  assert.ok(errors.includes(
    'days[0].schedule[1].startTime must be a valid 24-hour HH:mm time.',
  ))
  assert.ok(errors.includes(
    'days[0].schedule[2].estimatedCostGroupINR must be a finite non-negative number.',
  ))
  assert.equal(isValidItinerary(itinerary, 2), false)
})

test('schedule item limits match the structured-output itinerary contract', () => {
  const itinerary = createItinerary()
  const extraActivity = {
    startTime: '23:00',
    endTime: '23:30',
    endDayOffset: 0,
    title: 'Additional activity',
    description: 'A late activity.',
    location: 'Town centre',
    estimatedCostGroupINR: 0,
  }
  itinerary.days[0].schedule.push(
    ...Array.from({ length: 7 }, () => extraActivity),
  )

  assert.ok(
    getItineraryValidationErrors(itinerary, 2)
      .includes('days[0].schedule must contain 6 to 14 activities; received 15.'),
  )
})

test('reconcileItineraryBudget aligns totals to daily sums and computes shortfall without fabricating prices', () => {
  const itinerary = createItinerary()
  // Daily estimates sum to 18,000 while root had 24,000.
  const reconciled = reconcileItineraryBudget(itinerary, {
    travellers: 3,
    budget: 5_000,
    budgetType: 'person',
  })

  assert.equal(reconciled.estimatedCostGroupINR, 18_000)
  assert.equal(reconciled.estimatedCostPerPersonINR, 6_000)
  assert.deepEqual(reconciled.budgetSummary, {
    targetGroupINR: 15_000,
    targetPerPersonINR: 5_000,
    estimatedGroupINR: 18_000,
    estimatedPerPersonINR: 6_000,
    shortfallGroupINR: 3_000,
    shortfallPerPersonINR: 1_000,
    withinBudget: false,
    isEstimate: true,
  })
})
