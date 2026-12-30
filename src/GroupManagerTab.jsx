import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BedDouble,
  Bus,
  Camera,
  CheckCircle2,
  Clock,
  Compass,
  History,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
  Utensils,
  Wallet,
  X,
} from 'lucide-react'
import {
  formatPaiseINR,
  rupeesToPaise,
} from '../shared/groupFinance.js'
import { isSafeCategoryName, TRIP_LIMITS } from '../shared/tripLimits.js'
import { useAuth } from './auth/useAuth.js'
import { clearOperationKey, getOrCreateOperationKey } from './operationKeys.js'
import { AnimatedCounter } from './components/ui/Animations.jsx'
import { ConfirmDialog, StatusNotice } from './components/ui/Primitives.jsx'
import {
  addGroupExpense,
  addGroupPayment,
  addGroupTraveller,
  deleteGroupExpense,
  deleteGroupPayment,
  getTripGroup,
  removeGroupTraveller,
  updateGroupExpense,
  updateGroupPayment,
  updateGroupTraveller,
} from './tripApi.js'

const TRACKER_CATEGORIES = [
  { value: 'Transportation', label: 'Transportation', icon: Bus, color: 'text-[#38BDF8]', bg: 'bg-[#38BDF8]/12 border-[#38BDF8]/25' },
  { value: 'Accommodation', label: 'Accommodation', icon: BedDouble, color: 'text-[#4ADE80]', bg: 'bg-[#4ADE80]/12 border-[#4ADE80]/25' },
  { value: 'Food', label: 'Food', icon: Utensils, color: 'text-[#FB7185]', bg: 'bg-[#FB7185]/12 border-[#FB7185]/25' },
  { value: 'Sightseeing', label: 'Sightseeing', icon: Camera, color: 'text-[#A78BFA]', bg: 'bg-[#A78BFA]/12 border-[#A78BFA]/25' },
  { value: 'Activities', label: 'Activities', icon: Sparkles, color: 'text-[#22D3EE]', bg: 'bg-[#22D3EE]/12 border-[#22D3EE]/25' },
  { value: 'Miscellaneous', label: 'Miscellaneous', icon: MoreHorizontal, color: 'text-[#FBBF24]', bg: 'bg-[#FBBF24]/12 border-[#FBBF24]/25' },
]

const getCategoryMeta = (category) => {
  const lower = String(category || '').toLocaleLowerCase('en-IN')
  if (lower.startsWith('sightseeing')) return TRACKER_CATEGORIES[3]
  return TRACKER_CATEGORIES.find((item) => item.value.toLocaleLowerCase('en-IN') === lower)
    || { value: category, label: category, icon: Wallet, color: 'text-[#FF9F43]', bg: 'bg-[#FF9F43]/12 border-[#FF9F43]/25' }
}

const formatDisplayCategory = (category) => (
  category === 'Sightseeing and entry tickets' ? 'Sightseeing' : category
)

const STATUS_BADGE = {
  paid: { label: 'Paid', className: 'border-[#4ADE80]/35 bg-[#4ADE80]/12 text-[#4ADE80]' },
  partial: { label: 'Partially Paid', className: 'border-[#FBBF24]/35 bg-[#FBBF24]/12 text-[#FBBF24]' },
  pending: { label: 'Pending', className: 'border-[#FB7185]/35 bg-[#FB7185]/12 text-[#FB7185]' },
  overpaid: { label: 'Overpaid', className: 'border-[#38BDF8]/35 bg-[#38BDF8]/12 text-[#38BDF8]' },
  no_dues: { label: 'No dues', className: 'border-[#334155] bg-[#10192B] text-[#94A3B8]' },
}

const todayIso = () => new Date().toISOString().slice(0, 10)

const fieldClass = 'h-10 w-full rounded-xl border border-[#334155] bg-[#0B1120] px-3 text-sm text-[#F1F5F9] placeholder:text-[#64748B] outline-none transition focus:border-[#FF9F43] focus:ring-2 focus:ring-[#FF9F43]/15'

function StatusBadge({ status }) {
  const meta = STATUS_BADGE[status] ?? STATUS_BADGE.pending
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.className}`}>
      {meta.label}
    </span>
  )
}

function DashboardKpi({ icon: Icon, label, paise, hint, accentColor, iconBg }) {
  return (
    <article className="rounded-2xl border border-[#334155] bg-[#172337] p-4 shadow-md shadow-black/20 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#94A3B8]">{label}</p>
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${iconBg} ${accentColor}`} aria-hidden="true">
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className={`tp-tabular mt-2.5 font-display text-2xl font-bold tracking-tight ${accentColor}`}>
        <AnimatedCounter
          value={paise}
          formatter={(val) => (paise % 100 === 0
            ? formatPaiseINR(Math.round(val / 100) * 100)
            : formatPaiseINR(val))}
        />
      </p>
      {hint && <p className="mt-1 text-xs text-[#94A3B8]">{hint}</p>}
    </article>
  )
}

function ModalShell({ open, title, subtitle, onClose, busy = false, maxWidth = 'max-w-md', children }) {
  useEffect(() => {
    if (!open) return undefined
    const handleKey = (event) => {
      if (event.key === 'Escape' && !busy) {
        onClose?.()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [busy, onClose, open])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-[#060A14]/80 p-4 backdrop-blur-sm"
      onClick={() => { if (!busy) onClose?.() }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className={`tp-animate-scale-in relative max-h-[calc(100dvh-2rem)] w-full overflow-y-auto ${maxWidth} rounded-3xl border border-[#334155] bg-[#172337] p-5 shadow-2xl shadow-black/60 sm:p-6`}
      >
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          aria-label="Close dialog"
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full border border-[#334155] bg-[#10192B] text-[#94A3B8] transition hover:text-[#F1F5F9]"
        >
          <X className="h-4 w-4" />
        </button>
        <h3 className="pr-10 font-display text-lg font-bold text-[#F1F5F9]">{title}</h3>
        {subtitle && <p className="mt-1 text-xs leading-5 text-[#94A3B8]">{subtitle}</p>}
        <div className="mt-5">{children}</div>
      </div>
    </div>
  )
}

export default function GroupManagerTab({ tripId }) {
  const { csrfToken } = useAuth()
  const [group, setGroup] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyAction, setBusyAction] = useState('')

  // Compact Expense Form state
  const [editingExpense, setEditingExpense] = useState(null)
  const [expenseForm, setExpenseForm] = useState({
    category: 'Transportation',
    customCategory: '',
    title: '',
    amountINR: '',
  })

  // Traveller controls
  const [showAddTraveller, setShowAddTraveller] = useState(false)
  const [newTravellerName, setNewTravellerName] = useState('')
  const [renameTarget, setRenameTarget] = useState(null)
  const [renameValue, setRenameValue] = useState('')

  // Record Payment dialog
  const [paymentTarget, setPaymentTarget] = useState(null)
  const [paymentAmount, setPaymentAmount] = useState('')

  // Payment History dialog
  const [historyTargetId, setHistoryTargetId] = useState('')
  const [editingPaymentId, setEditingPaymentId] = useState('')
  const [editPaymentAmount, setEditPaymentAmount] = useState('')

  // Legacy split viewer dialog
  const [legacyExpense, setLegacyExpense] = useState(null)

  // Confirm dialog
  const [pendingConfirm, setPendingConfirm] = useState(null)

  const paymentSubmitLock = useRef(false)
  const expenseSubmitLock = useRef(false)

  useEffect(() => {
    let active = true
    getTripGroup(tripId)
      .then((data) => {
        if (!active) return
        setGroup(data)
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load expense tracker.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [tripId])

  const travellersById = useMemo(
    () => new Map((group?.travellers ?? []).map((t) => [t.id, t])),
    [group],
  )
  const activeTravellers = useMemo(
    () => (group?.dashboard?.travellerSummaries ?? []).filter((t) => t.isActive),
    [group],
  )
  const archivedTravellers = useMemo(
    () => (group?.dashboard?.travellerSummaries ?? []).filter((t) => !t.isActive),
    [group],
  )
  const historyTarget = historyTargetId
    ? group?.dashboard?.travellerSummaries?.find((t) => t.travellerId === historyTargetId) || null
    : null
  const historyPayments = useMemo(() => (
    historyTargetId
      ? (group?.payments ?? []).filter((p) => p.travellerId === historyTargetId)
      : []
  ), [group, historyTargetId])

  const showSuccess = (message) => {
    setError('')
    setNotice(message)
  }

  const resetExpenseForm = () => {
    setEditingExpense(null)
    setExpenseForm({
      category: 'Transportation',
      customCategory: '',
      title: '',
      amountINR: '',
    })
  }

  // --- Expense handlers ---
  const handleSaveExpense = async (event) => {
    event.preventDefault()
    if (expenseSubmitLock.current || busyAction) return

    const category = expenseForm.category === '__custom__'
      ? expenseForm.customCategory.trim()
      : expenseForm.category
    const label = expenseForm.title.trim() || category
    const amountPaise = rupeesToPaise(expenseForm.amountINR)

    if (!isSafeCategoryName(category)) {
      setError('Enter a valid category name.')
      return
    }
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > TRIP_LIMITS.MAX_EXPENSE_INR * 100) {
      setError(`Enter a total group amount between ₹0.01 and ₹${TRIP_LIMITS.MAX_EXPENSE_INR.toLocaleString('en-IN')}.`)
      return
    }

    expenseSubmitLock.current = true
    setBusyAction('save-expense')
    setError('')
    setNotice('')

    try {
      if (editingExpense) {
        const isLegacySplit = editingExpense.splitType !== 'equal'
        const payload = isLegacySplit
          ? { title: label, category }
          : {
            title: label,
            category,
            amountINR: Number(expenseForm.amountINR),
            splitType: 'equal',
          }
        const result = await updateGroupExpense(tripId, editingExpense.id, payload, csrfToken)
        setGroup(result.group)
        resetExpenseForm()
        showSuccess(
          isLegacySplit
            ? 'Updated legacy expense label and category while preserving its existing split shares.'
            : 'Expense updated and split equally among active travellers.',
        )
      } else {
        const payload = {
          title: label,
          category,
          description: '',
          amountINR: Number(expenseForm.amountINR),
          splitType: 'equal',
        }
        const scope = `group-expense:${tripId}`
        const key = getOrCreateOperationKey(scope, payload)
        const result = await addGroupExpense(tripId, payload, csrfToken, key)
        clearOperationKey(scope)
        setGroup(result.group)
        resetExpenseForm()
        showSuccess(
          result.duplicate
            ? 'This expense was already recorded.'
            : `Added ${label} (${formatPaiseINR(amountPaise)}) split equally.`,
        )
      }
    } catch (err) {
      setError(err.message)
    } finally {
      expenseSubmitLock.current = false
      setBusyAction('')
    }
  }

  const startEditExpense = (expense) => {
    const normalizedCat = formatDisplayCategory(expense.category)
    const isStandard = TRACKER_CATEGORIES.some((item) => item.value === normalizedCat)
    setEditingExpense(expense)
    setExpenseForm({
      category: isStandard ? normalizedCat : '__custom__',
      customCategory: isStandard ? '' : expense.category,
      title: expense.title,
      amountINR: String(expense.amountINR),
    })
    setError('')
    setNotice('')
  }

  const executeDeleteExpense = async (expense) => {
    setBusyAction(`delete-expense:${expense.id}`)
    setError('')
    setNotice('')
    try {
      const result = await deleteGroupExpense(tripId, expense.id, csrfToken)
      setGroup(result.group)
      if (editingExpense?.id === expense.id) resetExpenseForm()
      if (legacyExpense?.id === expense.id) setLegacyExpense(null)
      setPendingConfirm(null)
      showSuccess(`Deleted "${expense.title}" and recalculated balances.`)
    } catch (err) {
      setError(err.message)
      setPendingConfirm(null)
    } finally {
      setBusyAction('')
    }
  }

  // --- Traveller handlers ---
  const handleAddTraveller = async (event) => {
    event.preventDefault()
    const name = newTravellerName.trim()
    if (!name || busyAction) return
    setBusyAction('add-traveller')
    setError('')
    setNotice('')
    try {
      const result = await addGroupTraveller(tripId, { name }, csrfToken)
      setGroup(result.group)
      setNewTravellerName('')
      setShowAddTraveller(false)
      showSuccess(`Added ${result.traveller.name}. Equal expenses recalculated.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyAction('')
    }
  }

  const openRenameDialog = (summary) => {
    setRenameTarget(summary)
    setRenameValue(summary.name)
    setError('')
  }

  const handleRenameTraveller = async (event) => {
    event.preventDefault()
    const name = renameValue.trim()
    if (!renameTarget || !name || busyAction) return
    setBusyAction('rename-traveller')
    setError('')
    setNotice('')
    try {
      // Omit pickupLocation & pickupTime so existing DB values are preserved untouched
      const result = await updateGroupTraveller(tripId, renameTarget.travellerId, { name }, csrfToken)
      setGroup(result.group)
      setRenameTarget(null)
      setRenameValue('')
      showSuccess(`Renamed traveller to ${result.traveller.name}.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyAction('')
    }
  }

  const executeRemoveTraveller = async (summary) => {
    setBusyAction(`remove-traveller:${summary.travellerId}`)
    setError('')
    setNotice('')
    try {
      const result = await removeGroupTraveller(tripId, summary.travellerId, csrfToken)
      setGroup(result.group)
      setPendingConfirm(null)
      if (result.action === 'archived') {
        showSuccess(`${summary.name} was archived so payment history is preserved.`)
      } else {
        showSuccess(`Removed ${summary.name} and recalculated equal splits.`)
      }
    } catch (err) {
      setError(err.message)
      setPendingConfirm(null)
    } finally {
      setBusyAction('')
    }
  }

  const handleRestoreTraveller = async (summary) => {
    if (busyAction) return
    setBusyAction(`restore-traveller:${summary.travellerId}`)
    setError('')
    setNotice('')
    try {
      const result = await updateGroupTraveller(tripId, summary.travellerId, { isActive: true }, csrfToken)
      setGroup(result.group)
      showSuccess(`Restored ${summary.name}.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyAction('')
    }
  }

  // --- Payment handlers ---
  const openRecordPayment = (summary) => {
    setPaymentTarget(summary)
    setPaymentAmount(summary.remainingPaise > 0 ? String(summary.remainingPaise / 100) : '')
    setError('')
  }

  const submitPaymentAmount = async (rawAmount) => {
    if (!paymentTarget || paymentSubmitLock.current || busyAction) return
    const amountPaise = rupeesToPaise(rawAmount)
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > TRIP_LIMITS.MAX_PAYMENT_INR * 100) {
      setError(`Enter an amount received between ₹0.01 and ₹${TRIP_LIMITS.MAX_PAYMENT_INR.toLocaleString('en-IN')}.`)
      return
    }

    const payload = {
      travellerId: paymentTarget.travellerId,
      category: null,
      amountINR: Number(rawAmount),
      paymentDate: todayIso(),
      paymentMethod: 'Other',
      notes: '',
    }

    paymentSubmitLock.current = true
    setBusyAction('record-payment')
    setError('')
    setNotice('')
    try {
      const scope = `group-payment:${tripId}:${paymentTarget.travellerId}`
      const key = getOrCreateOperationKey(scope, payload)
      const result = await addGroupPayment(tripId, payload, csrfToken, key)
      clearOperationKey(scope)
      setGroup(result.group)
      setPaymentTarget(null)
      setPaymentAmount('')
      showSuccess(
        result.duplicate
          ? 'Duplicate payment prevented — this payment was already recorded.'
          : `Recorded ${formatPaiseINR(amountPaise)} from ${paymentTarget.name}.`,
      )
    } catch (err) {
      setError(err.message)
    } finally {
      paymentSubmitLock.current = false
      setBusyAction('')
    }
  }

  const handleSavePaymentCorrection = async (payment) => {
    const amountPaise = rupeesToPaise(editPaymentAmount)
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > TRIP_LIMITS.MAX_PAYMENT_INR * 100 || busyAction) {
      setError(`Enter a valid payment amount between ₹0.01 and ₹${TRIP_LIMITS.MAX_PAYMENT_INR.toLocaleString('en-IN')}.`)
      return
    }
    setBusyAction(`edit-payment:${payment.id}`)
    setError('')
    setNotice('')
    try {
      // Omit date/method/category/notes so historical metadata is preserved
      const result = await updateGroupPayment(tripId, payment.id, { amountINR: Number(editPaymentAmount) }, csrfToken)
      setGroup(result.group)
      setEditingPaymentId('')
      setEditPaymentAmount('')
      showSuccess('Payment updated and balances recalculated.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyAction('')
    }
  }

  const executeDeletePayment = async (payment) => {
    setBusyAction(`delete-payment:${payment.id}`)
    setError('')
    setNotice('')
    try {
      const result = await deleteGroupPayment(tripId, payment.id, csrfToken)
      setGroup(result.group)
      if (editingPaymentId === payment.id) {
        setEditingPaymentId('')
        setEditPaymentAmount('')
      }
      setPendingConfirm(null)
      showSuccess('Payment deleted and balances recalculated.')
    } catch (err) {
      setError(err.message)
      setPendingConfirm(null)
    } finally {
      setBusyAction('')
    }
  }

  if (loading) {
    return (
      <section className="rounded-3xl border border-[#334155] bg-[#172337] p-10 text-center" role="status">
        <Compass className="tp-compass-drift mx-auto mb-3 h-8 w-8 text-[#FF9F43]" aria-hidden="true" />
        <p className="text-sm font-medium text-[#94A3B8]">Loading expense tracker…</p>
      </section>
    )
  }

  if (!group) {
    return (
      <section className="rounded-3xl border border-[#FB7185]/35 bg-[#172337] p-6">
        <StatusNotice tone="error">{error || 'Unable to load expense tracker.'}</StatusNotice>
      </section>
    )
  }

  const { dashboard } = group
  const hasLegacyExpenses = group.expenses.some((expense) => expense.splitType !== 'equal')

  return (
    <section aria-label="Expense tracker" className="space-y-6 pb-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FF9F43]">Shared expenses</p>
        <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#F1F5F9]">
          Expense Tracker
        </h2>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Add total group expenses, split equally among active travellers, and track who has paid.
        </p>
      </div>

      {error && <StatusNotice tone="error">{error}</StatusNotice>}
      {notice && <StatusNotice tone="success">{notice}</StatusNotice>}

      {/* 1. Simplified Dashboard (4 KPI cards + progress bar) */}
      <div className="space-y-4">
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <DashboardKpi
            icon={Wallet}
            label="Total trip expenses"
            paise={dashboard.totalExpensePaise}
            hint={`${group.expenses.length} ${group.expenses.length === 1 ? 'entry' : 'entries'} recorded`}
            accentColor="text-[#FF9F43]"
            iconBg="border-[#FF9F43]/25 bg-[#FF9F43]/12"
          />
          <DashboardKpi
            icon={Users}
            label="Amount per person"
            paise={dashboard.equalSplitPerPersonPaise}
            hint={
              hasLegacyExpenses
                ? `Avg across ${dashboard.totalTravellers} active (includes legacy split)`
                : `Split across ${dashboard.totalTravellers} active ${dashboard.totalTravellers === 1 ? 'traveller' : 'travellers'}`
            }
            accentColor="text-[#38BDF8]"
            iconBg="border-[#38BDF8]/25 bg-[#38BDF8]/12"
          />
          <DashboardKpi
            icon={CheckCircle2}
            label="Total amount collected"
            paise={dashboard.totalCollectedPaise}
            hint={`${dashboard.collectionPercent}% of total expenses`}
            accentColor="text-[#4ADE80]"
            iconBg="border-[#4ADE80]/25 bg-[#4ADE80]/12"
          />
          <DashboardKpi
            icon={dashboard.totalPendingPaise > 0 ? Clock : TrendingUp}
            label="Total pending amount"
            paise={dashboard.totalPendingPaise}
            hint={dashboard.totalOverpaidPaise > 0
              ? `Includes ${formatPaiseINR(dashboard.totalOverpaidPaise)} overpaid elsewhere`
              : (dashboard.totalPendingPaise === 0 && dashboard.totalExpensePaise > 0 ? 'All settled up' : 'Remaining to collect')}
            accentColor={dashboard.totalPendingPaise > 0 ? 'text-[#FBBF24]' : 'text-[#4ADE80]'}
            iconBg={dashboard.totalPendingPaise > 0 ? 'border-[#FBBF24]/25 bg-[#FBBF24]/12' : 'border-[#4ADE80]/25 bg-[#4ADE80]/12'}
          />
        </div>

        <article className="rounded-2xl border border-[#334155] bg-[#172337] px-5 py-4 shadow-md shadow-black/20">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#F1F5F9]">Collection progress</h3>
            <span className="tp-tabular text-sm font-bold text-[#4ADE80]">{dashboard.collectionPercent}%</span>
          </div>
          <div
            className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#0B1120]"
            role="progressbar"
            aria-valuenow={dashboard.collectionPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Payment collection progress"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#FF9F43] via-[#38BDF8] to-[#4ADE80] transition-all duration-700"
              style={{ width: `${dashboard.collectionPercent}%` }}
            />
          </div>
        </article>
      </div>

      {/* 2. Compact Trip Expenses Section */}
      <article className="rounded-3xl border border-[#334155] bg-[#172337] p-4 shadow-md shadow-black/20 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-bold text-[#F1F5F9]">Trip expenses</h3>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Enter <strong className="font-semibold text-[#F1F5F9]">total group amounts</strong> — new entries split equally among {dashboard.totalTravellers} active {dashboard.totalTravellers === 1 ? 'traveller' : 'travellers'}.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSaveExpense}
          className="mt-4 grid gap-2.5 rounded-2xl border border-[#334155]/80 bg-[#10192B]/80 p-3.5 sm:grid-cols-[1.1fr_1fr_0.95fr_auto] sm:items-end"
        >
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#94A3B8]">
            Category
            <select
              value={expenseForm.category}
              onChange={(e) => setExpenseForm((prev) => ({ ...prev, category: e.target.value }))}
              className={`mt-1 ${fieldClass}`}
            >
              {TRACKER_CATEGORIES.map((cat) => (
                <option key={cat.value} value={cat.value}>{cat.label}</option>
              ))}
              <option value="__custom__">Custom category…</option>
            </select>
          </label>

          {expenseForm.category === '__custom__' ? (
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#94A3B8]">
              Custom category
              <input
                required
                maxLength={60}
                value={expenseForm.customCategory}
                onChange={(e) => setExpenseForm((prev) => ({ ...prev, customCategory: e.target.value }))}
                placeholder="e.g. Toll & Parking"
                className={`mt-1 ${fieldClass}`}
              />
            </label>
          ) : (
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#94A3B8]">
              Label <span className="font-normal normal-case text-[#64748B]">(optional)</span>
              <input
                maxLength={120}
                value={expenseForm.title}
                onChange={(e) => setExpenseForm((prev) => ({ ...prev, title: e.target.value }))}
                placeholder={expenseForm.category}
                className={`mt-1 ${fieldClass}`}
              />
            </label>
          )}

          <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#94A3B8]">
            Total group (₹)
            <input
              required
              disabled={editingExpense && editingExpense.splitType !== 'equal'}
              type="number"
              min="0.01"
              step="0.01"
              value={expenseForm.amountINR}
              onChange={(e) => setExpenseForm((prev) => ({ ...prev, amountINR: e.target.value }))}
              placeholder="e.g. 7500"
              className={`numeric-input tp-tabular mt-1 disabled:opacity-50 ${fieldClass}`}
            />
          </label>

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={Boolean(busyAction)}
              className="tp-btn-press inline-flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#FF9F43] px-4 text-sm font-bold text-[#0B1120] hover:bg-[#FFB366] disabled:opacity-60 sm:flex-none"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              {editingExpense ? 'Save' : 'Add'}
            </button>
            {editingExpense && (
              <button
                type="button"
                onClick={resetExpenseForm}
                className="h-10 rounded-xl border border-[#334155] bg-[#172337] px-3 text-xs font-semibold text-[#F1F5F9] hover:border-[#475569]"
              >
                Cancel
              </button>
            )}
          </div>

          {editingExpense && editingExpense.splitType !== 'equal' && (
            <p className="text-xs text-[#FBBF24] sm:col-span-4">
              This is a legacy {editingExpense.splitType} split. Editing updates only its category/label so existing allocated shares remain intact.
            </p>
          )}
        </form>

        {group.expenses.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-[#334155] bg-[#10192B]/50 px-4 py-6 text-center text-sm text-[#94A3B8]">
            No expenses added yet. Add Transportation, Accommodation, Food, or Sightseeing above.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-[#334155]/60 rounded-2xl border border-[#334155]/70 bg-[#10192B]/60">
            {group.expenses.map((expense) => {
              const meta = getCategoryMeta(expense.category)
              const Icon = meta.icon
              const isLegacy = expense.splitType !== 'equal'
              const displayCat = formatDisplayCategory(expense.category)
              const showSubtitle = expense.title.toLocaleLowerCase('en-IN') !== displayCat.toLocaleLowerCase('en-IN')

              return (
                <li
                  key={expense.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 transition hover:bg-[#1E2D45]/40 sm:px-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${meta.bg} ${meta.color}`} aria-hidden="true">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-[#F1F5F9]">
                          {showSubtitle ? expense.title : displayCat}
                        </p>
                        {isLegacy && (
                          <button
                            type="button"
                            onClick={() => setLegacyExpense(expense)}
                            className="rounded-full border border-[#FBBF24]/35 bg-[#FBBF24]/12 px-2 py-0.5 text-[10px] font-bold text-[#FBBF24] hover:bg-[#FBBF24]/20"
                          >
                            Legacy {expense.splitType} split
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-[#94A3B8]">
                        {displayCat}
                        {isLegacy ? ` · ${expense.shares.length} allocated shares` : ' · Equal split'}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2.5">
                    <span className="tp-tabular text-sm font-bold text-[#F1F5F9] sm:text-base">
                      {formatPaiseINR(expense.amountPaise)}
                    </span>
                    <button
                      type="button"
                      onClick={() => startEditExpense(expense)}
                      aria-label={`Edit ${expense.title}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#334155] bg-[#172337] text-[#94A3B8] transition hover:border-[#38BDF8]/50 hover:text-[#38BDF8]"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => setPendingConfirm({
                        title: `Delete "${expense.title}"?`,
                        description: `Remove this ${formatPaiseINR(expense.amountPaise)} expense and recalculate traveller balances?`,
                        confirmLabel: 'Delete',
                        destructive: true,
                        onConfirm: () => executeDeleteExpense(expense),
                      })}
                      aria-label={`Delete ${expense.title}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#FB7185]/30 bg-[#FB7185]/10 text-[#FB7185] transition hover:bg-[#FB7185]/20 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </article>

      {/* 3. Integrated Traveller & Payment Tracker */}
      <article className="rounded-3xl border border-[#334155] bg-[#172337] p-4 shadow-md shadow-black/20 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-[#F1F5F9]">Traveller payments</h3>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              {activeTravellers.length} active {activeTravellers.length === 1 ? 'traveller' : 'travellers'}
              {archivedTravellers.length > 0 ? ` · ${archivedTravellers.length} archived` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddTraveller((open) => !open)}
            className="tp-btn-press inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/40 bg-[#38BDF8]/12 px-3.5 py-2 text-xs font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/20"
          >
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Add traveller
          </button>
        </div>

        {showAddTraveller && (
          <form onSubmit={handleAddTraveller} className="tp-animate-fade-up mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-[#334155] bg-[#10192B]/80 p-3">
            <label htmlFor="new-traveller-name" className="sr-only">Traveller name</label>
            <input
              id="new-traveller-name"
              required
              autoFocus
              maxLength={80}
              value={newTravellerName}
              onChange={(e) => setNewTravellerName(e.target.value)}
              placeholder="Enter traveller name"
              className={`min-w-[180px] flex-1 ${fieldClass}`}
            />
            <button
              type="submit"
              disabled={Boolean(busyAction)}
              className="tp-btn-press h-10 rounded-xl bg-[#FF9F43] px-4 text-xs font-bold text-[#0B1120] hover:bg-[#FFB366] disabled:opacity-60"
            >
              Save traveller
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAddTraveller(false)
                setNewTravellerName('')
              }}
              className="h-10 rounded-xl border border-[#334155] bg-[#172337] px-3 text-xs font-semibold text-[#94A3B8] hover:text-[#F1F5F9]"
            >
              Cancel
            </button>
          </form>
        )}

        {/* Desktop Compact Table */}
        <div className="mt-4 hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#334155] text-[11px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
                <th className="py-2.5 pr-3">Traveller</th>
                <th className="py-2.5 pr-3 text-right">Owed</th>
                <th className="py-2.5 pr-3 text-right">Paid</th>
                <th className="py-2.5 pr-3 text-right">Remaining</th>
                <th className="py-2.5 pr-3 text-center">Status</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#334155]/50">
              {group.dashboard.travellerSummaries.map((summary) => {
                const paymentCount = group.payments.filter((p) => p.travellerId === summary.travellerId).length
                return (
                  <tr
                    key={summary.travellerId}
                    className={summary.isActive ? 'transition hover:bg-[#1E2D45]/45' : 'bg-[#0B1120]/45 text-[#94A3B8]'}
                  >
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#F1F5F9]">{summary.name}</span>
                        {!summary.isActive && (
                          <span className="rounded-full border border-[#334155] bg-[#10192B] px-2 py-0.5 text-[10px] font-semibold text-[#94A3B8]">
                            Archived
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="tp-tabular py-3 pr-3 text-right font-medium text-[#F1F5F9]">
                      {formatPaiseINR(summary.owedPaise)}
                    </td>
                    <td className="tp-tabular py-3 pr-3 text-right font-semibold text-[#4ADE80]">
                      {formatPaiseINR(summary.paidPaise)}
                    </td>
                    <td className="tp-tabular py-3 pr-3 text-right font-medium text-[#F1F5F9]">
                      {summary.overpaidPaise > 0
                        ? `+${formatPaiseINR(summary.overpaidPaise)} overpaid`
                        : formatPaiseINR(summary.remainingPaise)}
                    </td>
                    <td className="py-3 pr-3 text-center">
                      <StatusBadge status={summary.status} />
                    </td>
                    <td className="whitespace-nowrap py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openRecordPayment(summary)}
                          className="tp-btn-press rounded-lg bg-[#FF9F43] px-3 py-1.5 text-xs font-bold text-[#0B1120] hover:bg-[#FFB366]"
                        >
                          Record payment
                        </button>
                        {paymentCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setHistoryTargetId(summary.travellerId)
                              setEditingPaymentId('')
                            }}
                            title="Payment history"
                            aria-label={`Payment history for ${summary.name}`}
                            className="flex h-8 items-center gap-1 rounded-lg border border-[#334155] bg-[#10192B] px-2 text-xs font-semibold text-[#38BDF8] hover:border-[#38BDF8]/50"
                          >
                            <History className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{paymentCount}</span>
                          </button>
                        )}
                        {summary.isActive ? (
                          <>
                            <button
                              type="button"
                              onClick={() => openRenameDialog(summary)}
                              title="Rename traveller"
                              aria-label={`Rename ${summary.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#334155] bg-[#10192B] text-[#94A3B8] hover:border-[#38BDF8]/50 hover:text-[#38BDF8]"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() => setPendingConfirm({
                                title: `Remove "${summary.name}"?`,
                                description: 'If they have payment history or legacy expense allocations, they will be archived instead of deleted so records stay safe.',
                                confirmLabel: 'Remove',
                                destructive: true,
                                onConfirm: () => executeRemoveTraveller(summary),
                              })}
                              title="Remove traveller"
                              aria-label={`Remove ${summary.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#FB7185]/30 bg-[#FB7185]/10 text-[#FB7185] hover:bg-[#FB7185]/20 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => handleRestoreTraveller(summary)}
                            title="Restore traveller"
                            aria-label={`Restore ${summary.name}`}
                            className="flex h-8 items-center gap-1 rounded-lg border border-[#4ADE80]/35 bg-[#4ADE80]/10 px-2.5 text-xs font-semibold text-[#4ADE80] hover:bg-[#4ADE80]/20"
                          >
                            <RotateCcw className="h-3 w-3" aria-hidden="true" />
                            Restore
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Compact Traveller Cards */}
        <ul className="mt-4 space-y-3 md:hidden">
          {group.dashboard.travellerSummaries.map((summary) => {
            const paymentCount = group.payments.filter((p) => p.travellerId === summary.travellerId).length
            return (
              <li
                key={summary.travellerId}
                className={`rounded-2xl border p-4 ${
                  summary.isActive
                    ? 'border-[#334155] bg-[#10192B]/85'
                    : 'border-dashed border-[#334155] bg-[#0B1120]/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-display text-base font-bold text-[#F1F5F9]">
                      {summary.name}
                    </p>
                    {!summary.isActive && (
                      <span className="mt-0.5 inline-block text-[10px] font-semibold uppercase tracking-wide text-[#94A3B8]">
                        Archived
                      </span>
                    )}
                  </div>
                  <StatusBadge status={summary.status} />
                </div>

                <dl className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-[#334155]/60 bg-[#172337] p-2.5 text-xs">
                  <div>
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-[#94A3B8]">Owed</dt>
                    <dd className="tp-tabular mt-0.5 font-bold text-[#F1F5F9]">{formatPaiseINR(summary.owedPaise)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-[#94A3B8]">Paid</dt>
                    <dd className="tp-tabular mt-0.5 font-bold text-[#4ADE80]">{formatPaiseINR(summary.paidPaise)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-[#94A3B8]">
                      {summary.overpaidPaise > 0 ? 'Overpaid' : 'Remaining'}
                    </dt>
                    <dd className={`tp-tabular mt-0.5 font-bold ${summary.overpaidPaise > 0 ? 'text-[#38BDF8]' : 'text-[#F1F5F9]'}`}>
                      {summary.overpaidPaise > 0
                        ? `+${formatPaiseINR(summary.overpaidPaise)}`
                        : formatPaiseINR(summary.remainingPaise)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openRecordPayment(summary)}
                    className="tp-btn-press flex-1 whitespace-nowrap rounded-xl bg-[#FF9F43] px-3 py-2 text-xs font-bold text-[#0B1120] hover:bg-[#FFB366]"
                  >
                    Record payment
                  </button>
                  {paymentCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setHistoryTargetId(summary.travellerId)
                        setEditingPaymentId('')
                      }}
                      aria-label={`Payment history for ${summary.name}`}
                      className="flex h-8 items-center gap-1 rounded-xl border border-[#334155] bg-[#172337] px-2.5 text-xs font-semibold text-[#38BDF8]"
                    >
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{paymentCount}</span>
                    </button>
                  )}
                  {summary.isActive ? (
                    <>
                      <button
                        type="button"
                        onClick={() => openRenameDialog(summary)}
                        aria-label={`Rename ${summary.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#334155] bg-[#172337] text-[#94A3B8]"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => setPendingConfirm({
                          title: `Remove "${summary.name}"?`,
                          description: 'If they have payment history or legacy expense allocations, they will be archived instead of deleted so records stay safe.',
                          confirmLabel: 'Remove',
                          destructive: true,
                          onConfirm: () => executeRemoveTraveller(summary),
                        })}
                        aria-label={`Remove ${summary.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#FB7185]/30 bg-[#FB7185]/10 text-[#FB7185]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => handleRestoreTraveller(summary)}
                      className="flex h-8 items-center gap-1 rounded-xl border border-[#4ADE80]/35 bg-[#4ADE80]/10 px-2.5 text-xs font-semibold text-[#4ADE80]"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      Restore
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </article>

      {/* Dialog: Record Payment */}
      <ModalShell
        open={Boolean(paymentTarget)}
        title="Record payment"
        subtitle={paymentTarget ? `Automatic date: ${todayIso()}` : ''}
        busy={Boolean(busyAction)}
        onClose={() => {
          setPaymentTarget(null)
          setPaymentAmount('')
        }}
      >
        {paymentTarget && (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              submitPaymentAmount(paymentAmount)
            }}
            className="space-y-4"
          >
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#334155] bg-[#10192B] p-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#94A3B8]">Traveller</p>
                <p className="font-display text-base font-bold text-[#F1F5F9]">{paymentTarget.name}</p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#94A3B8]">Remaining</p>
                <p className={`tp-tabular font-display text-lg font-bold ${paymentTarget.remainingPaise > 0 ? 'text-[#FBBF24]' : 'text-[#4ADE80]'}`}>
                  {formatPaiseINR(paymentTarget.remainingPaise)}
                </p>
              </div>
            </div>

            <label className="block text-sm font-semibold text-[#F1F5F9]">
              Amount received (₹)
              <input
                required
                autoFocus
                type="number"
                min="0.01"
                step="0.01"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                placeholder="e.g. 2000"
                className={`numeric-input tp-tabular mt-1.5 h-12 ${fieldClass}`}
              />
            </label>

            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="submit"
                disabled={Boolean(busyAction)}
                className="tp-btn-press flex-1 rounded-xl bg-[#FF9F43] px-4 py-3 text-sm font-bold text-[#0B1120] hover:bg-[#FFB366] disabled:opacity-60"
              >
                {busyAction === 'record-payment' ? 'Saving…' : 'Save payment'}
              </button>
              {paymentTarget.remainingPaise > 0 && (
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => submitPaymentAmount(String(paymentTarget.remainingPaise / 100))}
                  className="tp-btn-press flex-1 rounded-xl border border-[#4ADE80]/40 bg-[#4ADE80]/12 px-4 py-3 text-sm font-bold text-[#4ADE80] hover:bg-[#4ADE80]/20 disabled:opacity-60"
                >
                  Mark fully paid ({formatPaiseINR(paymentTarget.remainingPaise)})
                </button>
              )}
            </div>
          </form>
        )}
      </ModalShell>

      {/* Dialog: Rename Traveller */}
      <ModalShell
        open={Boolean(renameTarget)}
        title="Rename traveller"
        subtitle="Existing payment history is preserved."
        busy={Boolean(busyAction)}
        onClose={() => setRenameTarget(null)}
      >
        <form onSubmit={handleRenameTraveller} className="space-y-4">
          <label className="block text-sm font-semibold text-[#F1F5F9]">
            Traveller name
            <input
              required
              autoFocus
              maxLength={80}
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className={`mt-1.5 h-11 ${fieldClass}`}
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRenameTarget(null)}
              className="rounded-xl border border-[#334155] bg-[#10192B] px-4 py-2 text-sm font-semibold text-[#F1F5F9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={Boolean(busyAction)}
              className="tp-btn-press rounded-xl bg-[#FF9F43] px-5 py-2 text-sm font-bold text-[#0B1120] hover:bg-[#FFB366]"
            >
              Save name
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Dialog: Payment History */}
      <ModalShell
        open={Boolean(historyTarget)}
        title={`Payment history · ${historyTarget?.name || ''}`}
        subtitle="Correct an amount or delete an accidental payment entry."
        maxWidth="max-w-lg"
        busy={Boolean(busyAction)}
        onClose={() => {
          setHistoryTargetId('')
          setEditingPaymentId('')
        }}
      >
        {historyPayments.length === 0 ? (
          <p className="py-4 text-center text-sm text-[#94A3B8]">No payments recorded yet.</p>
        ) : (
          <ul className="space-y-2.5">
            {historyPayments.map((payment) => {
              const isEditing = editingPaymentId === payment.id
              const legacyMeta = [
                payment.category ? formatDisplayCategory(payment.category) : '',
                payment.paymentMethod && payment.paymentMethod !== 'Other' ? payment.paymentMethod : '',
                payment.notes || '',
              ].filter(Boolean).join(' · ')

              return (
                <li
                  key={payment.id}
                  className="rounded-2xl border border-[#334155] bg-[#10192B] p-3.5"
                >
                  {isEditing ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={editPaymentAmount}
                        onChange={(e) => setEditPaymentAmount(e.target.value)}
                        aria-label="Corrected payment amount"
                        className={`numeric-input tp-tabular w-32 ${fieldClass}`}
                      />
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => handleSavePaymentCorrection(payment)}
                        className="rounded-xl bg-[#FF9F43] px-3.5 py-2 text-xs font-bold text-[#0B1120] hover:bg-[#FFB366]"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPaymentId('')
                          setEditPaymentAmount('')
                        }}
                        className="rounded-xl border border-[#334155] px-3 py-2 text-xs font-semibold text-[#94A3B8]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="tp-tabular text-sm font-bold text-[#4ADE80]">
                          {formatPaiseINR(payment.amountPaise)}
                        </p>
                        <p className="text-xs text-[#94A3B8]">
                          {payment.paymentDate}
                          {legacyMeta ? ` · ${legacyMeta}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPaymentId(payment.id)
                            setEditPaymentAmount(String(payment.amountINR))
                          }}
                          className="rounded-lg border border-[#334155] bg-[#172337] px-2.5 py-1 text-xs font-semibold text-[#F1F5F9] hover:border-[#38BDF8]/50 hover:text-[#38BDF8]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() => setPendingConfirm({
                            title: 'Delete payment?',
                            description: `Remove the ${formatPaiseINR(payment.amountPaise)} payment from ${historyTarget?.name || 'traveller'}?`,
                            confirmLabel: 'Delete',
                            destructive: true,
                            onConfirm: () => executeDeletePayment(payment),
                          })}
                          className="rounded-lg border border-[#FB7185]/35 bg-[#FB7185]/10 px-2.5 py-1 text-xs font-semibold text-[#FB7185] hover:bg-[#FB7185]/20"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </ModalShell>

      {/* Dialog: Legacy Split Viewer */}
      <ModalShell
        open={Boolean(legacyExpense)}
        title={legacyExpense ? `Legacy shares · ${legacyExpense.title}` : 'Legacy shares'}
        subtitle="Preserved from an earlier custom or selected-traveller expense allocation."
        onClose={() => setLegacyExpense(null)}
      >
        {legacyExpense && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-[#334155] bg-[#10192B] px-4 py-2.5 text-sm">
              <span className="text-[#94A3B8]">Total expense</span>
              <span className="tp-tabular font-bold text-[#F1F5F9]">{formatPaiseINR(legacyExpense.amountPaise)}</span>
            </div>
            <ul className="space-y-2">
              {legacyExpense.shares.map((share) => (
                <li
                  key={share.travellerId}
                  className="flex items-center justify-between rounded-xl border border-[#334155]/70 bg-[#10192B]/70 px-3.5 py-2 text-sm"
                >
                  <span className="text-[#F1F5F9]">{travellersById.get(share.travellerId)?.name || 'Unknown'}</span>
                  <span className="tp-tabular font-semibold text-[#38BDF8]">{formatPaiseINR(share.sharePaise)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </ModalShell>

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title || ''}
        description={pendingConfirm?.description || ''}
        confirmLabel={pendingConfirm?.confirmLabel || 'Confirm'}
        destructive={Boolean(pendingConfirm?.destructive)}
        busy={Boolean(busyAction)}
        onConfirm={() => pendingConfirm?.onConfirm?.()}
        onCancel={() => setPendingConfirm(null)}
      />
    </section>
  )
}
