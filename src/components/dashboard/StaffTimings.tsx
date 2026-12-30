import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Label } from '#/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { downloadCsv } from '#/lib/csv'
import {
  EXPECTED_SIGN_IN,
  LATE_AFTER,
  LEFT_EARLY_MINUTES,
  formatClock,
  formatDuration,
  isException,
  summariseTimings,
  timingDays,
} from '#/lib/staff-timings'
import type { TimingDay, TimingSummary } from '#/lib/staff-timings'
import { formatDate } from '#/lib/utils'
import { listStaffAttendance } from '#/server/staff-attendance'
import { CustomDataTable } from './CustomDataTable'
import { monthFilterOptions } from './data-table/month-filter'

const VIEWS = {
  exceptions: 'All exceptions',
  late: `Late (after ${LATE_AFTER})`,
  early: 'Left early',
  afterExpected: `In after ${EXPECTED_SIGN_IN}`,
  days: 'Every day',
} as const
type View = keyof typeof VIEWS

const inView: Record<View, (d: TimingDay) => boolean> = {
  exceptions: isException,
  late: (d) => d.late,
  early: (d) => d.leftEarlyBy > 0,
  afterExpected: (d) => d.afterExpectedBy > 0,
  days: () => true,
}

const ALL_STAFF = 'all'

const dayColumns: ColumnDef<TimingDay>[] = [
  {
    accessorKey: 'date',
    header: 'Date',
    cell: ({ row }) => formatDate(row.original.date),
  },
  {
    accessorKey: 'staffName',
    header: 'Staff',
    cell: ({ row }) => (
      <span className="font-medium">{row.original.staffName}</span>
    ),
  },
  {
    accessorKey: 'checkIn',
    header: 'In',
    cell: ({ row }) => row.original.checkIn ?? '-',
  },
  {
    accessorKey: 'checkOut',
    header: 'Out',
    cell: ({ row }) => row.original.checkOut ?? '-',
  },
  {
    accessorKey: 'worked',
    header: 'Hours',
    cell: ({ row }) => formatDuration(row.original.worked),
  },
  {
    id: 'flags',
    header: 'What stands out',
    // Sorts by how far off the day was.
    accessorFn: (d) => Math.max(d.afterExpectedBy, d.leftEarlyBy),
    cell: ({ row }) => {
      const d = row.original
      return (
        <div className="flex flex-wrap gap-1">
          {d.late && <Badge variant="destructive">Late</Badge>}
          {d.afterExpectedBy > 0 && (
            <Badge variant="outline">
              {d.afterExpectedBy} min after {EXPECTED_SIGN_IN}
            </Badge>
          )}
          {d.leftEarlyBy > 0 && (
            <Badge variant="destructive">
              Left {d.leftEarlyBy} min before the others (
              {formatClock(d.typicalSignOut)})
            </Badge>
          )}
          {d.unconfirmed && (
            <Badge variant="outline">
              {d.checkIn && d.checkOut ? 'Default times' : 'Time missing'}
            </Badge>
          )}
        </div>
      )
    },
  },
  {
    accessorKey: 'notes',
    header: 'Notes',
    cell: ({ row }) => (
      <span className="text-muted-foreground">{row.original.notes ?? '-'}</span>
    ),
  },
]

export function StaffTimings() {
  const [pickedMonth, setPickedMonth] = useState<string | null>(null)
  const [staffId, setStaffId] = useState(ALL_STAFF)
  const [view, setView] = useState<View>('exceptions')

  const {
    data: records = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['staff-attendance', 'all'],
    queryFn: () => listStaffAttendance({ data: {} }),
  })

  // Months with records, newest first; opens on the newest.
  const months = useMemo(
    () => monthFilterOptions(records.map((r) => r.date)).slice(1),
    [records],
  )
  const month = pickedMonth ?? months.at(0)?.value ?? ''

  const { days, summary } = useMemo(() => {
    const inMonth = records.filter((r) => r.date.startsWith(month))
    const monthDays = timingDays(inMonth)
    return { days: monthDays, summary: summariseTimings(inMonth, monthDays) }
  }, [records, month])

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Loading...</p>
  }
  if (isError) {
    return (
      <p className="text-sm text-destructive">
        Couldn&apos;t load the timings. Please refresh the page.
      </p>
    )
  }
  if (months.length === 0) {
    return <p className="text-sm">No staff attendance has been saved yet.</p>
  }

  // Someone picked in another month may have no records in this one.
  const person = summary.find((s) => s.userId === staffId)
  const shownDays = days.filter(
    (d) => inView[view](d) && (!person || d.userId === person.userId),
  )
  const unconfirmed = summary.reduce((n, s) => n + s.unconfirmed, 0)

  const showPerson = (userId: string) => {
    setStaffId(userId)
    setView('days')
  }

  const summaryColumns: ColumnDef<TimingSummary>[] = [
    {
      accessorKey: 'staffName',
      header: 'Staff',
      cell: ({ row }) => (
        <button
          type="button"
          className="font-medium text-primary hover:underline"
          onClick={() => showPerson(row.original.userId)}
        >
          {row.original.staffName}
        </button>
      ),
    },
    { accessorKey: 'daysIn', header: 'Days in' },
    { accessorKey: 'leave', header: 'Leave' },
    { accessorKey: 'absent', header: 'Absent' },
    {
      accessorKey: 'avgIn',
      header: 'Avg in',
      cell: ({ row }) => formatClock(row.original.avgIn),
    },
    {
      accessorKey: 'avgOut',
      header: 'Avg out',
      cell: ({ row }) => formatClock(row.original.avgOut),
    },
    {
      accessorKey: 'avgWorked',
      header: 'Avg hours',
      cell: ({ row }) => formatDuration(row.original.avgWorked),
    },
    { accessorKey: 'afterExpected', header: `In after ${EXPECTED_SIGN_IN}` },
    { accessorKey: 'late', header: `Late (after ${LATE_AFTER})` },
    { accessorKey: 'leftEarly', header: 'Left early' },
    { accessorKey: 'unconfirmed', header: 'Not confirmed' },
  ]

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-center gap-2">
            <Label htmlFor="timings-month">Month</Label>
            <Select value={month} onValueChange={setPickedMonth}>
              <SelectTrigger id="timings-month" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {months.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              downloadCsv(
                summary.map((s) => ({
                  ...s,
                  avgIn: formatClock(s.avgIn),
                  avgOut: formatClock(s.avgOut),
                  avgWorked: formatDuration(s.avgWorked),
                })),
                [
                  { key: 'staffName', label: 'Staff' },
                  { key: 'daysIn', label: 'Days in' },
                  { key: 'leave', label: 'Leave' },
                  { key: 'absent', label: 'Absent' },
                  { key: 'avgIn', label: 'Avg in' },
                  { key: 'avgOut', label: 'Avg out' },
                  { key: 'avgWorked', label: 'Avg hours' },
                  {
                    key: 'afterExpected',
                    label: `In after ${EXPECTED_SIGN_IN}`,
                  },
                  { key: 'late', label: `Late (after ${LATE_AFTER})` },
                  { key: 'leftEarly', label: 'Left early' },
                  { key: 'unconfirmed', label: 'Not confirmed' },
                ],
                `staff-timings-${month}`,
              )
            }
          >
            Export CSV
          </Button>
        </div>
        <CustomDataTable
          key={month}
          tableId="staff-timings-summary"
          columns={summaryColumns}
          data={summary}
        />
        <p className="text-sm text-muted-foreground">
          Teachers are expected by {EXPECTED_SIGN_IN}, but only sign-ins after{' '}
          {LATE_AFTER} count as late. &ldquo;Left early&rdquo; means{' '}
          {LEFT_EARLY_MINUTES} minutes or more before most others that day, so
          short days don&apos;t count.
          {unconfirmed > 0 &&
            ` ${unconfirmed} day${unconfirmed === 1 ? ' has' : 's have'} a missing time or unchanged default times ("Not confirmed"); those times aren't used.`}
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">
          {view === 'days' || view === 'afterExpected' ? 'Days' : 'Exceptions'}
        </h2>
        <div className="flex flex-wrap gap-4">
          <div className="flex items-center gap-2">
            <Label htmlFor="timings-staff">Staff</Label>
            <Select
              value={person ? staffId : ALL_STAFF}
              onValueChange={setStaffId}
            >
              <SelectTrigger id="timings-staff" className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_STAFF}>All staff</SelectItem>
                {summary.map((s) => (
                  <SelectItem key={s.userId} value={s.userId}>
                    {s.staffName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="timings-view">Show</Label>
            <Select value={view} onValueChange={(v) => setView(v as View)}>
              <SelectTrigger id="timings-view" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(VIEWS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {shownDays.length === 0 ? (
          <p className="text-sm">Nothing to show for this choice.</p>
        ) : (
          <CustomDataTable
            key={`${month} ${staffId} ${view}`}
            tableId="staff-timings-days"
            columns={dayColumns}
            data={shownDays}
          />
        )}
      </section>
    </div>
  )
}
