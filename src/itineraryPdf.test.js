import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildTripItineraryPdfDefinition,
  createTripItineraryPdf,
  getTripItineraryFilename,
} from './itineraryPdf.js'

const longDescription = 'A detailed activity description with practical travel guidance. '.repeat(90)

const trip = {
  itinerary: {
    title: 'A Thoughtful Coorg Escape',
    overview: 'A relaxed multi-day trip with time for travel and rest.',
    estimatedCostGroupINR: 24000,
    estimatedCostPerPersonINR: 12000,
    costEstimateNote: 'Costs are estimates.',
    travelDates: { startDate: '2027-02-10', endDate: '2027-02-12' },
    days: [
      {
        day: 1,
        dayType: 'arrival',
        title: 'Arrival and settling in',
        estimatedCostGroupINR: 8000,
        localFoodSuggestions: ['Breakfast at a local cafe'],
        travelTips: ['Confirm the current road conditions.'],
        schedule: [
          {
            startTime: '08:00',
            endTime: '10:00',
            title: 'Drive to Coorg',
            description: longDescription,
            location: 'En route',
            transportDetails: 'Private vehicle',
            travelTime: '2 hours',
            estimatedCostGroupINR: 4000,
          },
          {
            startTime: '10:00',
            endTime: '11:00',
            title: 'Hotel check-in',
            description: 'Check in and take a short rest.',
            location: 'Coorg',
            accommodation: 'Local stay',
            checkIn: '10:00 AM',
            estimatedCostGroupINR: 4000,
          },
        ],
      },
      {
        day: 2,
        dayType: 'departure',
        title: 'A relaxed final morning',
        estimatedCostGroupINR: 6000,
        schedule: [
          {
            startTime: '09:00',
            endTime: '10:00',
            title: 'Breakfast',
            description: 'Enjoy breakfast before checkout.',
            location: 'Coorg',
            estimatedCostGroupINR: 500,
          },
          {
            startTime: '10:00',
            endTime: '12:00',
            title: 'Return journey',
            description: 'Travel back to Bengaluru.',
            location: 'En route',
            estimatedCostGroupINR: 5500,
          },
        ],
      },
    ],
  },
  departureLocation: 'Bengaluru',
  destination: 'Coorg',
  travellers: 2,
  days: 2,
  budget: 15000,
  budgetType: 'person',
}

test('PDF definition includes trip summary and every day with optional data omitted safely', () => {
  const definition = buildTripItineraryPdfDefinition({
    ...trip,
    itinerary: {
      ...trip.itinerary,
      travelDates: undefined,
      days: trip.itinerary.days.map((day) => ({
        ...day,
        localFoodSuggestions: undefined,
        travelTips: undefined,
      })),
    },
  })
  const content = JSON.stringify(definition.content)

  assert.match(content, /A Thoughtful Coorg Escape/)
  assert.match(content, /Bengaluru/)
  assert.match(content, /2 travellers/)
  assert.match(content, /₹24,000/)
  assert.match(content, /Budget comparison:/)
  assert.doesNotMatch(content, /payment_method|upi|transaction/i)
  assert.match(content, /DAY 1  ·  Arrival and settling in/)
  assert.match(content, /DAY 2  ·  A relaxed final morning/)
  assert.match(content, /START/)
  assert.match(content, /END/)
  assert.match(content, /Breakfast/)
  assert.match(content, /Hotel check-in/)
  assert.match(content, /Transport: Private vehicle/)
  assert.match(content, /Travel time: 2 hours/)
  assert.match(content, /Accommodation: Local stay/)
  assert.match(content, /Check-in: 10:00 AM/)
  assert.doesNotMatch(content, /undefined|null/)

  const datedContent = JSON.stringify(buildTripItineraryPdfDefinition(trip).content)
  assert.match(datedContent, /2027-02-10 – 2027-02-12/)
})

test('schedule activities are ordered chronologically in the PDF', () => {
  const itinerary = {
    ...trip.itinerary,
    days: [{
      ...trip.itinerary.days[0],
      localFoodSuggestions: [],
      travelTips: [],
      schedule: [...trip.itinerary.days[0].schedule].reverse(),
    }],
  }
  const definition = buildTripItineraryPdfDefinition({
    ...trip,
    itinerary,
    days: 1,
  })
  const timelineTable = definition.content
    .find((item) => item.table?.widths?.length === 3 && item.table.widths[0] === 62)
    .table.body
  const titles = timelineTable.map((row) => row[2].table.body[0][0].stack[1].text)

  assert.deepEqual(titles, [
    'Drive to Coorg',
    'Hotel check-in',
  ])
})

test('Midnight Explorer PDF includes clickable Google Maps links, category bars, and vector icons', () => {
  const definition = buildTripItineraryPdfDefinition(trip)
  const serialized = JSON.stringify(definition.content)

  assert.match(serialized, /google\.com\/maps\/dir/)
  assert.match(serialized, /google\.com\/maps\/search/)
  assert.match(serialized, /ESTIMATED CATEGORY BREAKDOWN/)
  assert.match(serialized, /#0B1120/)
  assert.match(serialized, /#FF9F43/)
  assert.match(serialized, /<svg /)
  assert.doesNotMatch(serialized, /[\u{1F300}-\u{1FAFF}]/u)
  assert.equal(definition.footer(1, 3).stack[1].columns[1].text, 'Page 1 of 3')
})

test('PDF handles large budgets, 5-day schedules, and missing destination image gracefully', async () => {
  const fiveDayTrip = {
    ...trip,
    travellers: 12,
    days: 5,
    budget: 250000,
    budgetType: 'total',
    destinationImage: null,
    itinerary: {
      ...trip.itinerary,
      estimatedCostGroupINR: 285000,
      estimatedCostPerPersonINR: 23750,
      days: Array.from({ length: 5 }, (_, i) => ({
        day: i + 1,
        dayType: i === 0 ? 'arrival' : i === 4 ? 'departure' : 'sightseeing',
        title: `Day ${i + 1} Adventure`,
        estimatedCostGroupINR: 57000,
        travelTips: ['Carry light layers and stay hydrated.'],
        localFoodSuggestions: ['Try regional filter coffee and local thali.'],
        schedule: [
          { startTime: '08:00', endTime: '10:00', title: `Travel leg ${i + 1}`, description: 'Scenic mountain drive with photo breaks.', location: `Stop A${i + 1}`, estimatedCostGroupINR: 18000 },
          { startTime: '10:30', endTime: '12:30', title: `Waterfall trek ${i + 1}`, description: 'Guided trail to cascading falls.', location: `Falls ${i + 1}`, estimatedCostGroupINR: 12000 },
          { startTime: '13:00', endTime: '14:00', title: 'Local lunch', description: 'Traditional home-style lunch.', location: 'Town center', estimatedCostGroupINR: 7000 },
          { startTime: '16:00', endTime: '18:00', title: `Viewpoint visit ${i + 1}`, description: 'Golden hour panoramic viewpoint.', location: `Peak ${i + 1}`, estimatedCostGroupINR: 5000 },
          { startTime: '19:30', endTime: '22:00', title: 'Homestay check-in', description: 'Comfortable group stay.', location: 'Hillside', estimatedCostGroupINR: 15000 },
        ],
      })),
    },
  }
  const pdfBuffer = await new Promise((resolve, reject) => {
    try {
      createTripItineraryPdf(fiveDayTrip).getBuffer(resolve)
    } catch (error) {
      reject(error)
    }
  })
  const pdfText = pdfBuffer.toString('latin1')
  assert.equal(pdfText.slice(0, 5), '%PDF-')
  assert.ok(pdfBuffer.length > 15_000)
  const defText = JSON.stringify(buildTripItineraryPdfDefinition(fiveDayTrip).content)
  assert.match(defText, /₹2,85,000/)
  assert.match(defText, /12 travellers/)
  assert.match(defText, /exceeds your target/)
})

test('PDF generation produces a valid multi-page PDF and includes long activity text', async () => {
  const pdfBuffer = await new Promise((resolve, reject) => {
    try {
      createTripItineraryPdf(trip).getBuffer(resolve)
    } catch (error) {
      reject(error)
    }
  })
  const pdfText = pdfBuffer.toString('latin1')
  const pageCount = (pdfText.match(/\/Type\s*\/Page\b/g) ?? []).length

  assert.equal(pdfText.slice(0, 5), '%PDF-')
  assert.ok(pageCount > 1, `Expected multiple PDF pages; found ${pageCount}.`)
  assert.ok(pdfBuffer.length > 10_000)
})

test('PDF filename is meaningful, arrow-free, and safe for common filesystems', () => {
  assert.equal(
    getTripItineraryFilename('Chikmagalur/Coorg?'),
    'TripPartner_ChikmagalurCoorg_Itinerary.pdf',
  )
  assert.equal(
    getTripItineraryFilename('Mysuru → Coorg'),
    'TripPartner_Mysuru_Coorg_Itinerary.pdf',
  )
  assert.equal(
    getTripItineraryFilename('Chikmagalur → Coorg → Mysuru'),
    'TripPartner_Chikmagalur_Coorg_Mysuru_Itinerary.pdf',
  )
  assert.equal(getTripItineraryFilename(''), 'TripPartner_Trip_Itinerary.pdf')
})

test('PDF normalizes city capitalization, classifies Breakfast as Food, Arrival as Transport, and skips generic stay map links', () => {
  const sample = {
    ...trip,
    departureLocation: 'chennai',
    destination: 'mysuru → coorg',
    itinerary: {
      ...trip.itinerary,
      tripMode: 'multi',
      destinations: ['Mysuru', 'Coorg'],
      transfers: [
        { from: 'Chennai', to: 'Mysuru', approxDistanceKm: { min: 450, max: 520 }, estimatedHours: { min: 7.5, max: 10 } },
        { from: 'Mysuru', to: 'Coorg', approxDistanceKm: { min: 130, max: 160 }, estimatedHours: { min: 3.5, max: 5.5 } },
        { from: 'Coorg', to: 'Chennai', approxDistanceKm: { min: 560, max: 660 }, estimatedHours: { min: 10, max: 13.5 } },
      ],
      feasibility: {
        rating: 'travel_intensive',
        label: 'Travel-intensive',
        totalRoundTripKm: { min: 1140, max: 1340 },
        totalRoundTripHours: { min: 21.5, max: 29.5 },
        estimatedTotalTravelHours: 25.5,
      },
      days: [
        {
          day: 1,
          dayType: 'arrival',
          destination: 'Mysuru',
          stayLocation: 'Mysuru',
          title: 'Arrival and Breakfast',
          estimatedCostGroupINR: 5000,
          schedule: [
            { startTime: '06:00', endTime: '07:00', title: 'Arrival in Mysuru', description: 'Morning arrival.', location: 'Mysuru Bus Stand', estimatedCostGroupINR: 0 },
            { startTime: '07:00', endTime: '08:00', title: 'Breakfast in Mysuru', description: 'Local tiffin.', location: 'Local Cafe', estimatedCostGroupINR: 400 },
            { startTime: '10:00', endTime: '12:00', title: 'Hotel check-in', description: 'Settle in.', location: 'Budget Hotel', estimatedCostGroupINR: 4600 },
          ],
        },
      ],
    },
  }
  const serialized = JSON.stringify(buildTripItineraryPdfDefinition(sample).content)
  assert.match(serialized, /"Chennai"/)
  assert.match(serialized, /"text":"FOOD".{0,250}Breakfast in Mysuru/)
  assert.match(serialized, /"text":"TRANSPORT".{0,250}Arrival in Mysuru/)
  assert.match(serialized, /Total est\. round trip: ~1,140–1,340 km/)
  assert.match(serialized, /Return \(Coorg to Chennai\)/)
  assert.doesNotMatch(serialized, /"text":"Budget Hotel".{0,180}"View map"/)
  assert.match(serialized, /"text":"Budget Hotel".{0,180}"text":"—"/)
})

test('multi-destination circuit PDF renders ordered stops, day destinations, stay labels, multi-stop map link, and no tofu arrows', async () => {
  const multiTrip = {
    ...trip,
    departureLocation: 'Chennai',
    destination: 'Chikmagalur → Coorg → Mysuru',
    travellers: 5,
    days: 3,
    budget: 9000,
    budgetType: 'person',
    itinerary: {
      ...trip.itinerary,
      tripMode: 'multi',
      circuitName: 'Hills & Heritage Circuit',
      destinations: ['Chikmagalur', 'Coorg', 'Mysuru'],
      durationBasis: 'total_including_travel',
      title: 'Western Ghats & Heritage Circuit',
      overview: 'A multi-destination circuit connecting coffee hills and royal heritage.',
      estimatedCostGroupINR: 44000,
      estimatedCostPerPersonINR: 8800,
      days: [
        {
          day: 1,
          dayType: 'arrival',
          destination: 'Chikmagalur',
          stayLocation: 'Chikmagalur',
          title: 'Mullayanagiri & Coffee Hills',
          estimatedCostGroupINR: 15000,
          schedule: [
            { startTime: '07:00', endTime: '12:00', title: 'Overnight arrival & transfer', description: 'Arrive in Chikmagalur and freshen up.', location: 'Chikmagalur', estimatedCostGroupINR: 6000 },
            { startTime: '14:00', endTime: '17:30', title: 'Coffee estate visit', description: 'Guided estate walk and viewpoint.', location: 'Mullayanagiri', estimatedCostGroupINR: 9000 },
          ],
        },
        {
          day: 2,
          dayType: 'sightseeing',
          destination: 'Coorg',
          stayLocation: 'Coorg',
          title: 'Scenic Transfer to Coorg',
          estimatedCostGroupINR: 15000,
          schedule: [
            { startTime: '08:00', endTime: '12:30', title: 'Drive to Coorg', description: 'Intercity hill transfer.', location: 'Coorg', travelTime: '4.5 hours', estimatedCostGroupINR: 8000 },
            { startTime: '14:00', endTime: '17:00', title: 'Abbey Falls & Raja Seat', description: 'Evening viewpoints.', location: 'Madikeri', estimatedCostGroupINR: 7000 },
          ],
        },
        {
          day: 3,
          dayType: 'departure',
          destination: 'Mysuru',
          stayLocation: 'Overnight return',
          title: 'Royal Heritage & Return',
          estimatedCostGroupINR: 14000,
          schedule: [
            { startTime: '08:30', endTime: '11:30', title: 'Transfer to Mysuru', description: 'Road transfer from Coorg to Mysuru.', location: 'Mysuru', estimatedCostGroupINR: 7000 },
            { startTime: '13:00', endTime: '16:30', title: 'Mysore Palace visit', description: 'Explore palace and return to Chennai.', location: 'Mysuru', estimatedCostGroupINR: 7000 },
          ],
        },
      ],
    },
  }

  const definition = buildTripItineraryPdfDefinition(multiTrip)
  const serialized = JSON.stringify(definition.content)
  assert.match(serialized, /Chikmagalur to Coorg to Mysuru/)
  assert.match(serialized, /DAY 1  ·  Chikmagalur/)
  assert.match(serialized, /DAY 2  ·  Coorg/)
  assert.match(serialized, /DAY 3  ·  Mysuru/)
  assert.match(serialized, /STAY: CHIKMAGALUR/)
  assert.match(serialized, /google\.com\/maps\/dir\/Chennai\/Chikmagalur\/Coorg\/Mysuru\/Chennai/)
  assert.doesNotMatch(serialized, /[→↗]/)

  const pdfBuffer = await new Promise((resolve, reject) => {
    try {
      createTripItineraryPdf(multiTrip).getBuffer(resolve)
    } catch (error) {
      reject(error)
    }
  })
  assert.equal(pdfBuffer.toString('latin1').slice(0, 5), '%PDF-')
})
