import pdfMake from 'pdfmake/build/pdfmake.js'
import pdfFonts from 'pdfmake/build/vfs_fonts.js'
import { categorizeItineraryActivity } from '../shared/groupFinance.js'
import {
  isGenericAccommodationLocation,
  normalizeCityDisplayName,
  parseCircuitDestinations,
} from '../shared/circuitPlanner.js'
import {
  formatAttributionText,
  loadDestinationImageDetails,
} from './destinationImages.js'

pdfMake.addVirtualFileSystem(pdfFonts)
pdfMake.addFonts({
  Roboto: {
    normal: 'Roboto-Regular.ttf',
    bold: 'Roboto-Medium.ttf',
    italics: 'Roboto-Italic.ttf',
    bolditalics: 'Roboto-MediumItalic.ttf',
  },
})

const COLORS = {
  midnight: '#0B1120',
  surface: '#172337',
  accent: '#FF9F43',
  accentSoft: '#FFF7ED',
  accentBorder: '#FED7AA',
  sky: '#38BDF8',
  skyDark: '#0284C7',
  skySoft: '#F0F9FF',
  skyBorder: '#BAE6FD',
  success: '#15803D',
  successBright: '#4ADE80',
  successSoft: '#F0FDF4',
  successBorder: '#BBF7D0',
  warning: '#B45309',
  warningBright: '#FBBF24',
  warningSoft: '#FFFBEB',
  warningBorder: '#FDE68A',
  danger: '#BE123C',
  dangerBright: '#FB7185',
  dangerSoft: '#FFF1F2',
  dangerBorder: '#FECDD3',
  purple: '#6D28D9',
  purpleBright: '#A78BFA',
  purpleSoft: '#F5F3FF',
  cyan: '#0E7490',
  cyanBright: '#22D3EE',
  cyanSoft: '#ECFEFF',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  cardLight: '#F8FAFC',
  white: '#FFFFFF',
}

const CATEGORY_BAR_COLORS = {
  Transportation: '#38BDF8',
  Accommodation: '#4ADE80',
  Food: '#FB7185',
  'Sightseeing and entry tickets': '#A78BFA',
  Activities: '#22D3EE',
  Miscellaneous: '#FBBF24',
}

const displayValue = (value) => {
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

const formatINR = (value) => (
  value !== null
  && value !== undefined
  && value !== ''
  && Number.isFinite(Number(value))
    ? `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
    : 'Not provided'
)

const formatTime = (value) => {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    return displayValue(value) || 'Not specified'
  }

  const [hours, minutes] = value.split(':').map(Number)
  const displayHour = hours % 12 || 12
  return `${displayHour}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`
}

const getDurationLabel = (startTime, endTime, endDayOffset = 0) => {
  if (
    typeof startTime !== 'string'
    || typeof endTime !== 'string'
    || !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)
    || !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)
  ) {
    return ''
  }
  const [sh, sm] = startTime.split(':').map(Number)
  const [eh, em] = endTime.split(':').map(Number)
  const minutesTotal = (eh * 60 + em) + (endDayOffset === 1 ? 1440 : 0) - (sh * 60 + sm)
  if (minutesTotal <= 0) return ''
  const hrs = Math.floor(minutesTotal / 60)
  const mins = minutesTotal % 60
  if (hrs === 0) return `${mins}m`
  if (mins === 0) return `${hrs}h`
  return `${hrs}h ${mins}m`
}

const readTravelDates = (itinerary, travelDates) => {
  const dates = travelDates ?? itinerary.travelDates ?? itinerary.dateRange
  if (typeof dates === 'string' && dates.trim()) return dates.trim()
  if (dates && typeof dates === 'object') {
    const start = displayValue(dates.startDate ?? dates.start)
    const end = displayValue(dates.endDate ?? dates.end)
    if (start && end) return `${start} – ${end}`
    return start || end
  }

  const start = displayValue(itinerary.startDate)
  const end = displayValue(itinerary.endDate ?? itinerary.returnDate)
  return start && end ? `${start} – ${end}` : start || end
}

const getActivityDetails = (activity) => {
  const details = [
    ['Location', displayValue(activity.location)],
    ['Meal', displayValue(activity.mealType ?? activity.meal)],
    ['Transport', displayValue(activity.transportDetails ?? activity.transport)],
    ['Travel time', displayValue(activity.travelTime)],
    ['Accommodation', displayValue(activity.accommodation)],
    ['Check-in', displayValue(activity.checkIn ?? activity.checkInTime)],
    ['Check-out', displayValue(activity.checkOut ?? activity.checkOutTime)],
  ].filter(([, value]) => value)

  return details.map(([label, value]) => `${label}: ${value}`).join('  •  ')
}

// Clean, print-sharp vector SVG icons (zero unsupported emojis)
const makeBadgeSvg = (bgHex, ringHex, innerPath) => (
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="20" height="20">`
  + `<circle cx="12" cy="12" r="10.5" fill="${bgHex}" stroke="${ringHex}" stroke-width="1.5"/>`
  + `${innerPath}</svg>`
)

const ACTIVITY_STYLES = {
  transport: {
    label: 'TRANSPORT',
    text: COLORS.skyDark,
    bg: COLORS.skySoft,
    accent: COLORS.sky,
    svg: makeBadgeSvg(
      '#E0F2FE',
      '#38BDF8',
      '<rect x="7" y="6.5" width="10" height="9" rx="1.8" fill="none" stroke="#0284C7" stroke-width="1.4"/>'
      + '<line x1="7" y1="12" x2="17" y2="12" stroke="#0284C7" stroke-width="1.2"/>'
      + '<circle cx="9.5" cy="17.2" r="1" fill="#0284C7"/>'
      + '<circle cx="14.5" cy="17.2" r="1" fill="#0284C7"/>',
    ),
  },
  stay: {
    label: 'STAY',
    text: COLORS.success,
    bg: COLORS.successSoft,
    accent: COLORS.successBright,
    svg: makeBadgeSvg(
      '#DCFCE7',
      '#4ADE80',
      '<path d="M6.5 16.5V9.5M6.5 13.5H17.5V16.5M17.5 13.5C17.5 12 16.3 11 14.8 11H11V13.5" fill="none" stroke="#15803D" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<circle cx="9" cy="11.2" r="1.3" fill="#15803D"/>',
    ),
  },
  food: {
    label: 'FOOD',
    text: COLORS.danger,
    bg: COLORS.dangerSoft,
    accent: COLORS.dangerBright,
    svg: makeBadgeSvg(
      '#FFE4E6',
      '#FB7185',
      '<path d="M8.5 7V11.2C8.5 12.1 9.2 12.8 10 12.8C10.8 12.8 11.5 12.1 11.5 11.2V7M10 12.8V17.2M15.2 7V17.2M15.2 7C16.7 7.5 17 9.8 16.7 12H15.2" fill="none" stroke="#BE123C" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>',
    ),
  },
  adventure: {
    label: 'ADVENTURE',
    text: COLORS.cyan,
    bg: COLORS.cyanSoft,
    accent: COLORS.cyanBright,
    svg: makeBadgeSvg(
      '#CFFAFE',
      '#22D3EE',
      '<path d="M5.5 16.5L10.2 8.5L13.4 13.3L15.4 10.6L18.5 16.5H5.5Z" fill="none" stroke="#0E7490" stroke-width="1.4" stroke-linejoin="round"/>',
    ),
  },
  break: {
    label: 'BREAK',
    text: COLORS.warning,
    bg: COLORS.warningSoft,
    accent: COLORS.warningBright,
    svg: makeBadgeSvg(
      '#FEF3C7',
      '#FBBF24',
      '<path d="M7.5 10H14.5V14C14.5 15.7 13.1 17 11.4 17H10.6C8.9 17 7.5 15.7 7.5 14V10Z" fill="none" stroke="#B45309" stroke-width="1.35"/>'
      + '<path d="M14.5 10.8H15.8C16.7 10.8 17.3 11.4 17.3 12.3C17.3 13.1 16.7 13.8 15.8 13.8H14.5" fill="none" stroke="#B45309" stroke-width="1.35"/>'
      + '<path d="M9.5 7.5V8.5M12.5 7.5V8.5" stroke="#B45309" stroke-width="1.2" stroke-linecap="round"/>',
    ),
  },
  sightseeing: {
    label: 'SIGHTSEEING',
    text: COLORS.purple,
    bg: COLORS.purpleSoft,
    accent: COLORS.purpleBright,
    svg: makeBadgeSvg(
      '#EDE9FE',
      '#A78BFA',
      '<rect x="6.5" y="9" width="11" height="7.5" rx="1.6" fill="none" stroke="#6D28D9" stroke-width="1.35"/>'
      + '<path d="M9.5 9L10.4 7.2H13.6L14.5 9" fill="none" stroke="#6D28D9" stroke-width="1.35" stroke-linejoin="round"/>'
      + '<circle cx="12" cy="12.8" r="2" fill="none" stroke="#6D28D9" stroke-width="1.35"/>',
    ),
  },
}

const COMPASS_LOGO_SVG = (
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="22" height="22">'
  + '<rect x="1" y="1" width="26" height="26" rx="7" fill="#1E2D45" stroke="#FF9F43" stroke-opacity="0.55" stroke-width="1.5"/>'
  + '<circle cx="14" cy="14" r="7.5" fill="none" stroke="#FF9F43" stroke-width="1.5"/>'
  + '<polygon points="14,8.5 16,14 14,19.5 12,14" fill="#FF9F43"/>'
  + '</svg>'
)

const HERO_PLACEHOLDER_SVG = (
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 155" width="195" height="126">'
  + '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
  + '<stop offset="0%" stop-color="#172337"/><stop offset="100%" stop-color="#1E3A5F"/>'
  + '</linearGradient></defs>'
  + '<rect width="240" height="155" rx="12" fill="url(#g)" stroke="#334155" stroke-width="1.5"/>'
  + '<circle cx="182" cy="42" r="14" fill="#FF9F43" fill-opacity="0.85"/>'
  + '<path d="M16 128L76 58L116 104L148 70L224 128H16Z" fill="#0B1120" fill-opacity="0.65"/>'
  + '<path d="M16 128L76 58L116 104L148 70L224 128H16Z" fill="none" stroke="#38BDF8" stroke-opacity="0.45" stroke-width="1.5" stroke-linejoin="round"/>'
  + '<line x1="28" y1="138" x2="212" y2="138" stroke="#38BDF8" stroke-opacity="0.3" stroke-width="1"/>'
  + '</svg>'
)

const getActivityStyle = (title = '') => {
  const text = String(title).toLocaleLowerCase('en-IN')
  if (/breakfast|lunch|dinner|meal|food|cafe|restaurant|tiffin|snack/.test(text)) {
    return ACTIVITY_STYLES.food
  }
  if (/tea break|coffee break|wake up|get ready|pack\b/.test(text)) {
    return ACTIVITY_STYLES.break
  }
  if (/travel|transfer|drive|bus|train|flight|cab|taxi|depart|journey|return|pickup|drop|ride|commute|arrival|arrive|boarding|board\b/.test(text)) {
    return ACTIVITY_STYLES.transport
  }
  if (/sleep|overnight|hotel|homestay|resort|check-in|check in|check out|checkout|stay|accommodation|lodge/.test(text)) {
    return ACTIVITY_STYLES.stay
  }
  if (/waterfall|falls\b|raft|trek|hike|adventure|kayak|boat|zip|safari|cycle|ski|swim|beach/.test(text)) {
    return ACTIVITY_STYLES.adventure
  }
  if (/freshen|coffee|rest\b|break\b|relax|leisure/.test(text)) {
    return ACTIVITY_STYLES.break
  }
  return ACTIVITY_STYLES.sightseeing
}

const buildTimelineRow = (activity) => {
  const style = getActivityStyle(activity.title)
  const description = displayValue(activity.description) || 'No additional description provided.'
  const details = getActivityDetails(activity).replaceAll('→', ' to ')
  const endTime = `${formatTime(activity.endTime)}${activity.endDayOffset === 1 ? ' (+1d)' : ''}`
  const durationLabel = getDurationLabel(activity.startTime, activity.endTime, activity.endDayOffset)

  return [
    {
      stack: [
        { text: 'START', fontSize: 5.5, bold: true, color: COLORS.textMuted, characterSpacing: 0.5 },
        { text: formatTime(activity.startTime), fontSize: 7.5, bold: true, color: COLORS.midnight, margin: [0, 1, 0, 0] },
        { text: 'END', fontSize: 5.5, bold: true, color: COLORS.textMuted, characterSpacing: 0.5, margin: [0, 5, 0, 0] },
        { text: endTime, fontSize: 7.2, bold: true, color: style.text, margin: [0, 1, 0, 0] },
        ...(durationLabel
          ? [{ text: durationLabel, fontSize: 6.2, color: COLORS.textMuted, margin: [0, 3, 0, 0] }]
          : []),
      ],
      fillColor: COLORS.cardLight,
      margin: [5, 7, 4, 7],
    },
    {
      stack: [
        { svg: style.svg, width: 20, height: 20, alignment: 'center' },
      ],
      margin: [0, 8, 0, 0],
    },
    {
      table: {
        widths: ['*'],
        body: [[{
          stack: [
            {
              columns: [
                {
                  text: style.label,
                  fontSize: 6,
                  bold: true,
                  color: style.text,
                  characterSpacing: 0.5,
                  width: 'auto',
                },
                {
                  text: formatINR(activity.estimatedCostGroupINR),
                  fontSize: 7.8,
                  bold: true,
                  color: COLORS.midnight,
                  alignment: 'right',
                },
              ],
            },
            { text: displayValue(activity.title) || 'Activity', fontSize: 9.2, bold: true, color: COLORS.text, margin: [0, 2.5, 0, 0] },
            { text: description, fontSize: 7.7, color: COLORS.textSecondary, lineHeight: 1.28, margin: [0, 2, 0, 0] },
            ...(details
              ? [{ text: details, fontSize: 6.7, color: COLORS.textMuted, lineHeight: 1.2, margin: [0, 3.5, 0, 0] }]
              : []),
          ],
          fillColor: COLORS.white,
          border: [true, true, true, true],
          borderColor: [style.accent, COLORS.border, COLORS.border, COLORS.border],
          margin: [8, 6, 8, 6],
        }]],
      },
      layout: {
        hLineWidth: () => 0.6,
        vLineWidth: (i) => i === 0 ? 2.4 : 0.6,
        paddingLeft: () => 0,
        paddingRight: () => 0,
        paddingTop: () => 0,
        paddingBottom: () => 0,
      },
      margin: [4, 3, 0, 4],
    },
  ]
}

const buildBudgetCard = (label, value, subtitle, stripeColor, bgColor, valueColor) => ({
  table: {
    widths: ['*'],
    body: [[{
      stack: [
        { text: label, fontSize: 6.4, bold: true, color: COLORS.textMuted, characterSpacing: 0.6 },
        { text: value, fontSize: 12.5, bold: true, color: valueColor, margin: [0, 4, 0, 2] },
        { text: subtitle, fontSize: 6.6, color: COLORS.textSecondary },
      ],
      fillColor: bgColor,
      border: [false, true, false, false],
      borderColor: [stripeColor, stripeColor, stripeColor, stripeColor],
      margin: [9, 8, 9, 8],
    }]],
  },
  layout: {
    hLineWidth: (i) => i === 0 ? 2.5 : 0.5,
    vLineWidth: () => 0.5,
    hLineColor: (i) => i === 0 ? stripeColor : COLORS.border,
    vLineColor: () => COLORS.border,
    paddingLeft: () => 0,
    paddingRight: () => 0,
    paddingTop: () => 0,
    paddingBottom: () => 0,
  },
})

const buildOverviewCell = (label, value) => ({
  stack: [
    { text: label.toUpperCase(), fontSize: 6, bold: true, color: COLORS.textMuted, characterSpacing: 0.5 },
    { text: value, fontSize: 8.6, bold: true, color: COLORS.text, margin: [0, 2, 0, 0] },
  ],
  margin: [6, 5, 6, 5],
})

const buildCategoryBarsSection = (daysList) => {
  const totals = new Map()
  for (const day of daysList) {
    for (const activity of Array.isArray(day?.schedule) ? day.schedule : []) {
      const cost = Number(activity?.estimatedCostGroupINR) || 0
      if (cost <= 0) continue
      const category = categorizeItineraryActivity(activity)
      totals.set(category, (totals.get(category) || 0) + cost)
    }
  }
  const entries = [...totals.entries()].sort((a, b) => b[1] - a[1])
  const grandSum = entries.reduce((sum, [, val]) => sum + val, 0)
  if (!entries.length || grandSum <= 0) return []

  const barMaxWidth = 230
  return [
    {
      table: {
        widths: ['*'],
        body: [[{
          stack: [
            { text: 'ESTIMATED CATEGORY BREAKDOWN', fontSize: 6.8, bold: true, color: COLORS.midnight, characterSpacing: 0.7, margin: [0, 0, 0, 5] },
            ...entries.map(([category, amount]) => {
              const pct = Math.round((amount / grandSum) * 100)
              const fillW = Math.max(4, Math.round((amount / grandSum) * barMaxWidth))
              const barColor = CATEGORY_BAR_COLORS[category] || '#94A3B8'
              const labelText = category === 'Sightseeing and entry tickets' ? 'Sightseeing & tickets' : category
              return {
                columns: [
                  { text: labelText, width: 120, fontSize: 7.4, color: COLORS.text },
                  {
                    width: barMaxWidth + 8,
                    canvas: [
                      { type: 'rect', x: 0, y: 2, w: barMaxWidth, h: 6, r: 3, color: '#E2E8F0' },
                      { type: 'rect', x: 0, y: 2, w: fillW, h: 6, r: 3, color: barColor },
                    ],
                  },
                  {
                    text: `${pct}%  ·  ${formatINR(Math.round(amount))}`,
                    width: '*',
                    alignment: 'right',
                    fontSize: 7.3,
                    bold: true,
                    color: COLORS.text,
                  },
                ],
                margin: [0, 2, 0, 2],
              }
            }),
          ],
          fillColor: COLORS.cardLight,
          margin: [10, 8, 10, 7],
        }]],
      },
      layout: {
        hLineWidth: () => 0.6,
        vLineWidth: () => 0.6,
        hLineColor: () => COLORS.border,
        vLineColor: () => COLORS.border,
        paddingLeft: () => 0,
        paddingRight: () => 0,
        paddingTop: () => 0,
        paddingBottom: () => 0,
      },
      margin: [0, 6, 0, 6],
    },
  ]
}

export const buildTripItineraryPdfDefinition = ({
  itinerary,
  departureLocation,
  destination,
  travellers,
  days,
  budget,
  budgetType,
  travelDates,
  destinationImage = null,
}) => {
  const tripName = (displayValue(itinerary.title)
    || `${displayValue(destination) || 'Your destination'} Trip Itinerary`)
    .replaceAll('→', ' to ')
    .replaceAll('↗', '')
  const tripDestination = normalizeCityDisplayName((displayValue(destination) || 'Not provided')
    .replaceAll('→', ' to ')
    .replaceAll('↗', ''))
  const tripDeparture = normalizeCityDisplayName(displayValue(departureLocation) || 'Not provided')
  const daysList = Array.isArray(itinerary.days) ? itinerary.days : []
  const tripDays = Number(days) || daysList.length
  const travellerCount = Number(travellers)
  const safeTravellers = Math.max(1, Number.isFinite(travellerCount) && travellerCount > 0 ? travellerCount : 1)
  const travelDateRange = readTravelDates(itinerary, travelDates)

  const targetGroup = Number.isFinite(Number(budget)) && Number(budget) > 0
    ? (budgetType === 'total' ? Number(budget) : Number(budget) * safeTravellers)
    : 0
  const estGroup = Number(itinerary.estimatedCostGroupINR)
  const hasComparison = targetGroup > 0 && Number.isFinite(estGroup)
  const diff = hasComparison ? Math.round(estGroup - targetGroup) : 0
  const isOverBudget = diff > 0

  const isMulti = itinerary?.tripMode === 'multi' && Array.isArray(itinerary?.destinations) && itinerary.destinations.length >= 2
  const circuitStops = isMulti ? itinerary.destinations : parseCircuitDestinations(tripDestination)
  const mapsDirUrl = isMulti && circuitStops.length >= 2
    ? `https://www.google.com/maps/dir/${[tripDeparture, ...circuitStops, tripDeparture].map(encodeURIComponent).join('/')}`
    : `https://www.google.com/maps/dir/${encodeURIComponent(tripDeparture)}/${encodeURIComponent(tripDestination)}`

  // --- PAGE 1 HERO INTRO (Compact, zero-waste) ---
  const heroRightColumn = destinationImage?.dataUrl
    ? {
      width: 196,
      stack: [
        {
          image: destinationImage.dataUrl,
          fit: [194, 126],
          alignment: 'center',
        },
        ...(destinationImage.attribution
          ? [{
            text: `Photo: ${destinationImage.attribution}`,
            fontSize: 5.5,
            color: '#94A3B8',
            alignment: 'right',
            margin: [0, 3, 0, 0],
          }]
          : []),
      ],
      margin: [10, 0, 0, 0],
    }
    : {
      width: 196,
      stack: [
        { svg: HERO_PLACEHOLDER_SVG, width: 194, height: 125 },
        {
          text: tripDestination,
          fontSize: 6.2,
          color: '#94A3B8',
          alignment: 'center',
          margin: [0, 2, 0, 0],
        },
      ],
      margin: [10, 0, 0, 0],
    }

  const overviewItems = [
    buildOverviewCell('Departure', tripDeparture),
    buildOverviewCell('Destination', tripDestination),
    buildOverviewCell('Duration', `${tripDays} ${tripDays === 1 ? 'day' : 'days'}`),
    buildOverviewCell(
      'Travellers',
      Number.isFinite(travellerCount) && travellerCount > 0
        ? `${travellerCount} ${travellerCount === 1 ? 'traveller' : 'travellers'}`
        : 'Not provided',
    ),
    ...(travelDateRange ? [buildOverviewCell('Travel dates', travelDateRange)] : []),
  ]

  const content = [
    // Hero Banner (#0B1120 Midnight Navy + #FF9F43 / #38BDF8 accents + Scenic photo)
    {
      table: {
        widths: ['*'],
        body: [
          [{
            columns: [
              {
                width: '*',
                stack: [
                  {
                    columns: [
                      { svg: COMPASS_LOGO_SVG, width: 20, height: 20 },
                      {
                        text: [
                          { text: 'TripPartner', bold: true, color: COLORS.white, fontSize: 12.5 },
                          { text: '.', bold: true, color: COLORS.accent, fontSize: 12.5 },
                        ],
                        margin: [6, 3, 0, 0],
                      },
                    ],
                  },
                  {
                    text: 'PERSONALIZED TRAVEL ITINERARY',
                    fontSize: 6.8,
                    bold: true,
                    color: COLORS.accent,
                    characterSpacing: 1.4,
                    margin: [0, 12, 0, 2],
                  },
                  { text: tripDestination, fontSize: 22, bold: true, color: COLORS.white, lineHeight: 1.1 },
                  { text: tripName, fontSize: 10.2, bold: true, color: COLORS.sky, margin: [0, 3, 0, 0] },
                  ...(displayValue(itinerary.overview)
                    ? [{
                      text: displayValue(itinerary.overview),
                      fontSize: 7.9,
                      color: '#CBD5E1',
                      lineHeight: 1.32,
                      margin: [0, 6, 0, 0],
                    }]
                    : []),
                  {
                    text: isMulti
                      ? `${tripDeparture}  to  ${circuitStops.join(' to ')}   ·   ${tripDays} ${tripDays === 1 ? 'day' : 'days'}   ·   ${safeTravellers} ${safeTravellers === 1 ? 'traveller' : 'travellers'}`
                      : `${tripDeparture}  to  ${tripDestination}   ·   ${tripDays} ${tripDays === 1 ? 'day' : 'days'}   ·   ${safeTravellers} ${safeTravellers === 1 ? 'traveller' : 'travellers'}`,
                    fontSize: 7.4,
                    bold: true,
                    color: '#F1F5F9',
                    margin: [0, 9, 0, 0],
                  },
                ],
              },
              heroRightColumn,
            ],
            fillColor: COLORS.midnight,
            margin: [16, 15, 15, 14],
          }],
          // Thin Midnight Explorer sunset-orange accent strip
          [{ text: '', fillColor: COLORS.accent, margin: [0, 1.5, 0, 1.5] }],
        ],
      },
      layout: {
        hLineWidth: () => 0,
        vLineWidth: () => 0,
        paddingLeft: () => 0,
        paddingRight: () => 0,
        paddingTop: () => 0,
        paddingBottom: () => 0,
      },
      margin: [0, 0, 0, 10],
    },

    // Trip Overview Strip
    {
      table: {
        widths: overviewItems.map(() => '*'),
        body: [overviewItems],
      },
      layout: {
        hLineWidth: () => 0.6,
        vLineWidth: (i, node) => (i === 0 || i === node.table.widths.length ? 0.6 : 0.4),
        hLineColor: () => COLORS.border,
        vLineColor: () => COLORS.border,
        fillColor: () => COLORS.cardLight,
        paddingLeft: () => 2,
        paddingRight: () => 2,
        paddingTop: () => 2,
        paddingBottom: () => 2,
      },
      margin: [0, 0, 0, 11],
    },

    // Budget Summary Cards
    {
      text: 'BUDGET OVERVIEW',
      fontSize: 7.6,
      bold: true,
      color: COLORS.midnight,
      characterSpacing: 1.1,
      margin: [0, 0, 0, 4],
    },
    {
      columns: [
        {
          width: '*',
          ...buildBudgetCard(
            'ESTIMATED TRIP TOTAL',
            formatINR(itinerary.estimatedCostGroupINR),
            `For ${safeTravellers} ${safeTravellers === 1 ? 'traveller' : 'travellers'} across ${tripDays} ${tripDays === 1 ? 'day' : 'days'}`,
            COLORS.accent,
            COLORS.accentSoft,
            COLORS.midnight,
          ),
        },
        { width: 6, text: '' },
        {
          width: '*',
          ...buildBudgetCard(
            'ESTIMATED PER PERSON',
            formatINR(itinerary.estimatedCostPerPersonINR),
            'Approximate share of total estimate',
            COLORS.sky,
            COLORS.skySoft,
            COLORS.skyDark,
          ),
        },
        { width: 6, text: '' },
        {
          width: '*',
          ...buildBudgetCard(
            'YOUR BUDGET TARGET',
            Number.isFinite(Number(budget))
              ? `${formatINR(budget)} ${budgetType === 'person' ? '/person' : 'total'}`
              : 'Not provided',
            hasComparison
              ? (isOverBudget ? `Shortfall: ${formatINR(diff)}` : `Buffer: ${formatINR(Math.abs(diff))}`)
              : 'Target budget entered',
            isOverBudget ? COLORS.dangerBright : COLORS.successBright,
            isOverBudget ? COLORS.dangerSoft : COLORS.successSoft,
            isOverBudget ? COLORS.danger : COLORS.success,
          ),
        },
      ],
      margin: [0, 0, 0, 6],
    },

    // Honest Budget Comparison Banner
    ...(hasComparison
      ? [{
        table: {
          widths: ['*'],
          body: [[{
            text: isOverBudget
              ? `Budget comparison: Estimated group total exceeds your target (${formatINR(targetGroup)}) by approximately ${formatINR(diff)} (${formatINR(Math.round(diff / safeTravellers))} per traveller).`
              : `Budget comparison: Estimated group total fits within your target (${formatINR(targetGroup)}) with approximately ${formatINR(Math.abs(diff))} remaining.`,
            fontSize: 7.4,
            bold: true,
            color: isOverBudget ? COLORS.warning : COLORS.success,
            fillColor: isOverBudget ? COLORS.warningSoft : COLORS.successSoft,
            margin: [9, 6, 9, 6],
          }]],
        },
        layout: {
          hLineWidth: () => 0.6,
          vLineWidth: (i) => i === 0 ? 2.5 : 0.6,
          hLineColor: () => isOverBudget ? COLORS.warningBorder : COLORS.successBorder,
          vLineColor: () => isOverBudget ? COLORS.warning : COLORS.success,
          paddingLeft: () => 0,
          paddingRight: () => 0,
          paddingTop: () => 0,
          paddingBottom: () => 0,
        },
        margin: [0, 0, 0, 4],
      }]
      : []),

    // Category Breakdown Horizontal Bars
    ...buildCategoryBarsSection(daysList),

    ...(displayValue(itinerary.costEstimateNote)
      ? [{
        text: `${displayValue(itinerary.costEstimateNote)} Actual group expenses are tracked separately inside TripPartner.`,
        fontSize: 6.7,
        italics: true,
        color: COLORS.textMuted,
        margin: [0, 0, 0, 8],
      }]
      : []),

    // Tiny Activity Colour Key
    {
      columns: [
        { text: 'TIMELINE KEY:', width: 64, fontSize: 6, bold: true, color: COLORS.textMuted, margin: [0, 1, 0, 0] },
        ...([
          ['Transport', COLORS.sky],
          ['Stay', COLORS.successBright],
          ['Food', COLORS.dangerBright],
          ['Sightseeing', COLORS.purpleBright],
          ['Adventure', COLORS.cyanBright],
          ['Breaks', COLORS.warningBright],
        ].map(([label, hex]) => ({
          width: 'auto',
          columns: [
            { width: 8, canvas: [{ type: 'ellipse', x: 3.5, y: 3.5, r1: 2.8, r2: 2.8, color: hex }] },
            { width: 'auto', text: label, fontSize: 6.5, color: COLORS.textSecondary, margin: [0, 0, 8, 0] },
          ],
        }))),
      ],
      margin: [0, 2, 0, 10],
    },
  ]

  // --- DAY-WISE CONNECTED VERTICAL TIMELINE ---
  for (const day of daysList) {
    const dayNumber = Number(day.day) || 0
    const dayTitle = displayValue(day.title) || 'Itinerary'
    const dayTypeText = displayValue(day.dayType).replaceAll('_', ' ') || 'Trip day'

    // Keep DAY heading with first row cleanly (headlineLevel used by pageBreakBefore)
    content.push({
      headlineLevel: 1,
      unbreakable: true,
      table: {
        widths: [30, '*', 95],
        body: [[
          {
            text: String(dayNumber).padStart(2, '0'),
            fontSize: 12,
            bold: true,
            color: COLORS.midnight,
            alignment: 'center',
            fillColor: COLORS.accent,
            margin: [4, 7, 4, 7],
          },
          {
            stack: [
              { text: `DAY ${dayNumber}${day.destination ? `  ·  ${displayValue(day.destination)}` : ''}  ·  ${dayTitle}`, fontSize: 11.2, bold: true, color: COLORS.white },
              {
                text: `${dayTypeText.toUpperCase()}${day.stayLocation ? `  ·  STAY: ${displayValue(day.stayLocation).toUpperCase()}` : ''}`,
                fontSize: 6,
                bold: true,
                color: '#94A3B8',
                characterSpacing: 0.8,
                margin: [0, 1.5, 0, 0],
              },
            ],
            fillColor: COLORS.midnight,
            margin: [10, 6, 8, 6],
          },
          {
            stack: [
              { text: 'DAILY ESTIMATE', fontSize: 5.5, bold: true, color: '#94A3B8', alignment: 'right', characterSpacing: 0.5 },
              { text: formatINR(day.estimatedCostGroupINR), fontSize: 9.5, bold: true, color: COLORS.sky, alignment: 'right', margin: [0, 1.5, 0, 0] },
            ],
            fillColor: COLORS.midnight,
            margin: [6, 6, 10, 6],
          },
        ]],
      },
      layout: {
        hLineWidth: () => 0,
        vLineWidth: () => 0,
        paddingLeft: () => 0,
        paddingRight: () => 0,
        paddingTop: () => 0,
        paddingBottom: () => 0,
      },
      margin: [0, 10, 0, 5],
    })

    const attractions = Array.isArray(day.attractions)
      ? day.attractions.map(displayValue).filter(Boolean)
      : []
    if (attractions.length) {
      content.push({
        text: [
          { text: 'HIGHLIGHTS  ', bold: true, color: COLORS.accent },
          { text: attractions.join('  •  '), color: COLORS.textSecondary },
        ],
        fontSize: 7,
        margin: [2, 0, 2, 5],
      })
    }

    const schedule = Array.isArray(day.schedule) ? day.schedule : []
    const orderedSchedule = schedule
      .map((activity, index) => ({ activity, index }))
      .sort((first, second) => {
        const firstTime = displayValue(first.activity.startTime)
        const secondTime = displayValue(second.activity.startTime)
        return firstTime.localeCompare(secondTime) || first.index - second.index
      })

    if (orderedSchedule.length === 0) {
      content.push({
        text: 'No activities were provided for this day.',
        fontSize: 8,
        color: COLORS.textMuted,
        margin: [2, 2, 0, 8],
      })
      continue
    }

    const hasVeryLongRow = orderedSchedule.some(
      ({ activity }) => displayValue(activity.description).length > 1800,
    )

    content.push({
      table: {
        dontBreakRows: !hasVeryLongRow,
        widths: [62, 24, '*'],
        body: orderedSchedule.map(({ activity }) => buildTimelineRow(activity)),
      },
      layout: {
        hLineWidth: () => 0,
        vLineWidth: (i) => (i === 2 ? 1.2 : 0),
        vLineColor: () => COLORS.borderStrong,
        paddingLeft: () => 0,
        paddingRight: () => 0,
        paddingTop: () => 0,
        paddingBottom: () => 0,
      },
      margin: [0, 0, 0, 6],
    })

    const food = Array.isArray(day.localFoodSuggestions)
      ? day.localFoodSuggestions.map(displayValue).filter(Boolean)
      : []
    const tips = Array.isArray(day.travelTips)
      ? day.travelTips.map(displayValue).filter(Boolean)
      : []

    if (food.length || tips.length) {
      content.push({
        unbreakable: true,
        table: {
          widths: ['*'],
          body: [[{
            stack: [
              ...(food.length
                ? [{
                  text: [
                    { text: 'LOCAL FOOD  ', bold: true, color: COLORS.danger },
                    { text: food.join('  •  '), color: COLORS.textSecondary },
                  ],
                  fontSize: 7,
                  lineHeight: 1.25,
                }]
                : []),
              ...(tips.length
                ? [{
                  text: [
                    { text: 'TRAVEL TIPS  ', bold: true, color: COLORS.warning },
                    { text: tips.join('  •  '), color: COLORS.textSecondary },
                  ],
                  fontSize: 7,
                  lineHeight: 1.25,
                  margin: [0, food.length ? 3 : 0, 0, 0],
                }]
                : []),
            ],
            fillColor: COLORS.cardLight,
            margin: [9, 6, 9, 6],
          }]],
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: (i) => i === 0 ? 2 : 0.5,
          hLineColor: () => COLORS.border,
          vLineColor: () => COLORS.borderStrong,
          paddingLeft: () => 0,
          paddingRight: () => 0,
          paddingTop: () => 0,
          paddingBottom: () => 0,
        },
        margin: [0, 2, 0, 10],
      })
    }
  }

  // --- ROUTE & GOOGLE MAPS SECTION ---
  const routeStops = daysList.flatMap((day) => {
    const dayDest = normalizeCityDisplayName(displayValue(day.destination) || (circuitStops[0] || tripDestination))
    const stops = (Array.isArray(day.schedule) ? day.schedule : []).filter((activity) => (
      displayValue(activity?.location)
      && !/sleep|overnight|night stay|breakfast|lunch|dinner|rest|freshen|wake up/i.test(activity.title ?? '')
    ))
    return stops.map((stop) => ({
      day: Number(day.day) || 0,
      title: displayValue(stop.title) || 'Stop',
      location: displayValue(stop.location),
      time: formatTime(stop.startTime),
      isGenericStay: isGenericAccommodationLocation(stop.location, stop.title),
      url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${stop.location}, ${dayDest}`)}`,
    }))
  })

  content.push({
    headlineLevel: 1,
    unbreakable: true,
    margin: [0, 10, 0, 4],
    table: {
      widths: ['*'],
      body: [[{
        stack: [
          {
            columns: [
              {
                stack: [
                  { text: 'ROUTE & TRAVEL LINKS', fontSize: 6.8, bold: true, color: COLORS.sky, characterSpacing: 1.1 },
                  { text: `${tripDeparture}  to  ${tripDestination}`, fontSize: 12, bold: true, color: COLORS.white, margin: [0, 2, 0, 0] },
                ],
                width: '*',
              },
              {
                text: 'Open directions in Google Maps',
                link: mapsDirUrl,
                fontSize: 7.8,
                bold: true,
                color: COLORS.accent,
                decoration: 'underline',
                alignment: 'right',
                width: 'auto',
                margin: [0, 6, 0, 0],
              },
            ],
          },
          {
            text: (() => {
              const parts = ['Travel times and transport modes are approximate estimates — confirm live traffic, routes, tickets, and attraction hours before setting off.']
              const returnLeg = Array.isArray(itinerary.transfers) && itinerary.transfers.length > circuitStops.length
                ? itinerary.transfers.at(-1)
                : null
              if (returnLeg?.approxDistanceKm) {
                parts.push(`Return (${returnLeg.from} to ${returnLeg.to}): ~${returnLeg.approxDistanceKm.min}–${returnLeg.approxDistanceKm.max} km (~${returnLeg.estimatedHours.min}–${returnLeg.estimatedHours.max}h est.).`)
              }
              if (itinerary.feasibility?.totalRoundTripKm) {
                parts.push(`Total est. round trip: ~${itinerary.feasibility.totalRoundTripKm.min.toLocaleString('en-IN')}–${itinerary.feasibility.totalRoundTripKm.max.toLocaleString('en-IN')} km (~${itinerary.feasibility.totalRoundTripHours?.min ?? itinerary.feasibility.estimatedTotalTravelHours}–${itinerary.feasibility.totalRoundTripHours?.max ?? itinerary.feasibility.estimatedTotalTravelHours}h est.).`)
              }
              return parts.join('  ')
            })(),
            fontSize: 6.7,
            color: '#94A3B8',
            margin: [0, 5, 0, 0],
          },
        ],
        fillColor: COLORS.midnight,
        margin: [12, 10, 12, 10],
      }]],
    },
    layout: {
      hLineWidth: () => 0,
      vLineWidth: () => 0,
      paddingLeft: () => 0,
      paddingRight: () => 0,
      paddingTop: () => 0,
      paddingBottom: () => 0,
    },
  })

  if (routeStops.length > 0) {
    content.push({
      table: {
        headerRows: 1,
        keepWithHeaderRows: 1,
        widths: [36, '*', 95, 42],
        body: [
          [
            { text: 'DAY', fontSize: 6.3, bold: true, color: COLORS.textMuted, margin: [6, 5, 4, 5] },
            { text: 'ORDERED STOP', fontSize: 6.3, bold: true, color: COLORS.textMuted, margin: [6, 5, 4, 5] },
            { text: 'LOCATION', fontSize: 6.3, bold: true, color: COLORS.textMuted, margin: [4, 5, 4, 5] },
            { text: 'MAP', fontSize: 6.3, bold: true, color: COLORS.textMuted, alignment: 'right', margin: [4, 5, 6, 5] },
          ],
          ...routeStops.slice(0, 40).map((stop, idx) => ([
            { text: `D${stop.day}`, fontSize: 7.2, bold: true, color: COLORS.accent, margin: [6, 4.5, 4, 4.5] },
            {
              text: `${idx + 1}. ${stop.title} (${stop.time})`,
              fontSize: 7.3,
              bold: true,
              color: COLORS.text,
              margin: [6, 4.5, 4, 4.5],
            },
            { text: stop.location.replaceAll('→', ' to '), fontSize: 7.1, color: COLORS.textSecondary, margin: [4, 4.5, 4, 4.5] },
            stop.isGenericStay
              ? { text: '—', fontSize: 7.1, color: COLORS.textMuted, alignment: 'right', margin: [4, 4.5, 6, 4.5] }
              : {
                text: 'View map',
                link: stop.url,
                fontSize: 7.1,
                bold: true,
                color: COLORS.skyDark,
                decoration: 'underline',
                alignment: 'right',
                margin: [4, 4.5, 6, 4.5],
              },
          ])),
        ],
      },
      layout: {
        hLineWidth: (i) => i === 1 ? 0.8 : 0.4,
        vLineWidth: () => 0,
        hLineColor: () => COLORS.border,
        fillColor: (rowIndex) => rowIndex === 0 ? COLORS.cardLight : (rowIndex % 2 === 0 ? '#FAFCFF' : null),
      },
      margin: [0, 0, 0, 0],
    })
  }

  return {
    info: {
      title: `${tripDestination} Trip Itinerary | TripPartner`,
      author: 'TripPartner',
      subject: 'Personalized travel itinerary',
    },
    pageSize: 'A4',
    pageMargins: [34, 48, 34, 38],
    defaultStyle: {
      font: 'Roboto',
      fontSize: 8.5,
      color: COLORS.text,
      lineHeight: 1.25,
    },
    header: (currentPage) => currentPage === 1
      ? null
      : ({
        stack: [
          {
            columns: [
              {
                text: [
                  { text: 'TRIPPARTNER', bold: true, fontSize: 8, color: COLORS.midnight, characterSpacing: 1.2 },
                  { text: '.', bold: true, fontSize: 9, color: COLORS.accent },
                ],
              },
              {
                text: `${tripDestination}  ·  ${tripDays}-Day Itinerary`,
                fontSize: 7.5,
                color: COLORS.textMuted,
                alignment: 'right',
              },
            ],
          },
          {
            canvas: [{ type: 'line', x1: 0, y1: 4, x2: 527, y2: 4, lineWidth: 0.7, lineColor: COLORS.border }],
          },
        ],
        margin: [34, 18, 34, 0],
      }),
    footer: (currentPage, pageCount) => ({
      stack: [
        {
          canvas: [{ type: 'line', x1: 0, y1: 0, x2: 527, y2: 0, lineWidth: 0.6, lineColor: COLORS.border }],
        },
        {
          columns: [
            { text: 'TripPartner  ·  Personalized travel plan', fontSize: 7, color: COLORS.textMuted },
            { text: `Page ${currentPage} of ${pageCount}`, fontSize: 7, bold: true, color: COLORS.midnight, alignment: 'right' },
          ],
          margin: [0, 5, 0, 0],
        },
      ],
      margin: [34, 0, 34, 14],
    }),
    pageBreakBefore: (currentNode, followingNodesOnPage) => (
      currentNode.headlineLevel === 1
      && (followingNodesOnPage.length === 0 || (currentNode.startPosition?.verticalRatio ?? 0) > 0.72)
    ),
    content,
  }
}

export const createTripItineraryPdf = (trip) => (
  pdfMake.createPdf(buildTripItineraryPdfDefinition(trip))
)

export const getTripItineraryFilename = (destination) => {
  const safeDestination = (displayValue(destination) || 'Trip')
    .normalize('NFKC')
    .replace(/[→↗]+/g, '_')
    .replace(/->/g, '_')
    .replace(/[<>:"/\\|?*]/g, '')
    .split('')
    .filter((character) => character.charCodeAt(0) >= 32)
    .join('')
    .replace(/[\s_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/[. ]+$/g, '')

  return `TripPartner_${safeDestination || 'Trip'}_Itinerary.pdf`
}

const loadImageAsJpegDataUrl = async (url, timeoutMs = 4500) => {
  if (typeof window === 'undefined' || typeof fetch !== 'function' || !url) {
    return null
  }
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { signal: controller.signal, mode: 'cors', referrerPolicy: 'no-referrer' })
    if (!response.ok) return null
    const blob = await response.blob()
    if (!blob.type.startsWith('image/')) return null

    const bitmapUrl = URL.createObjectURL(blob)
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image()
        el.onload = () => resolve(el)
        el.onerror = reject
        el.src = bitmapUrl
      })
      const maxW = 900
      const maxH = 600
      const scale = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight)
      const width = Math.max(1, Math.round(img.naturalWidth * scale))
      const height = Math.max(1, Math.round(img.naturalHeight * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      ctx.drawImage(img, 0, 0, width, height)
      return canvas.toDataURL('image/jpeg', 0.78)
    } finally {
      URL.revokeObjectURL(bitmapUrl)
    }
  } catch {
    return null
  } finally {
    window.clearTimeout(timer)
  }
}

export const downloadTripItineraryPdf = async (trip) => {
  let destinationImage = null
  try {
    const primaryImageName = (
      trip.itinerary?.tripMode === 'multi'
      && Array.isArray(trip.itinerary?.destinations)
      && trip.itinerary.destinations[0]
    ) || parseCircuitDestinations(trip.destination)[0] || trip.destination
    const details = await loadDestinationImageDetails(primaryImageName)
    if (details?.url) {
      const dataUrl = await loadImageAsJpegDataUrl(details.url)
      if (dataUrl) {
        destinationImage = {
          dataUrl,
          attribution: formatAttributionText(details),
        }
      }
    }
  } catch {
    destinationImage = null
  }

  createTripItineraryPdf({
    ...trip,
    destinationImage,
  }).download(getTripItineraryFilename(trip.destination))
}
