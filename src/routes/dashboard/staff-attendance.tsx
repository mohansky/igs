import { createFileRoute } from '@tanstack/react-router'
import { requireRouteRole, useIsAuditor } from '#/lib/route-guards'
import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import type { ColumnDef } from '@tanstack/react-table'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { Badge } from '#/components/ui/badge'
import { formatDate } from '#/lib/utils'
import { Card, CardContent } from '#/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { CustomDataTable } from '#/components/dashboard/CustomDataTable'
import { Skeleton } from '#/components/ui/skeleton'
import { schoolToday } from '#/lib/fee-math'
import { StaffTimings } from '#/components/dashboard/StaffTimings'
import { ConfirmDialog } from '#/components/dashboard/ConfirmDialog'
import {
  clearStaffAttendance,
  getStaffAttendanceByDate,
  markStaffAttendance,
  listStaffAttendance,
  getLeaveBalances,
} from '#/server/staff-attendance'
import LoadIcon from '#/components/icons/LoadIcon'
import type { StaffAttendanceStatus } from '#/server/staff-attendance'
import { LeaveBalanceCompact } from '#/components/dashboard/LeaveBalance'
import { LastSavedBy, MarkedBy } from '#/components/dashboard/MarkedBy'
import { fyStartYearOf } from '#/lib/financial-year'
import { attendanceStatusLabel } from '#/lib/leave-policy'
import type { LeaveType } from '#/lib/leave-policy'
import {
  MONTH_COLUMN_ID,
  monthColumn,
  monthFilterOptions,
} from '#/components/dashboard/data-table/month-filter'

export const Route = createFileRoute('/dashboard/staff-attendance')({
  beforeLoad: ({ context }) => {
    requireRouteRole(context, ['admin'])
  },
  component: StaffAttendancePage,
})

// ── Mark tab ──────────────────────────────────────────────────

interface StaffRecord {
  userId: string
  name: string
  status: StaffAttendanceStatus
  leaveType: LeaveType | null
  checkIn: string
  checkOut: string
  notes: string
}

function StaffAttendanceMarker() {
  const queryClient = useQueryClient()
  // School time (India), not UTC, so early mornings don't default to
  // yesterday.
  const [date, setDate] = useState(() => schoolToday())
  const [clearOpen, setClearOpen] = useState(false)
  const [staff, setStaff] = useState<StaffRecord[]>([])
  const [loaded, setLoaded] = useState(false)
  const [loading, setLoading] = useState(false)
  // Saved rows for the loaded date, kept for the "Last saved by" line.
  const [savedRecords, setSavedRecords] = useState<
    { markedByName: string | null; updatedAt: Date | string | null }[]
  >([])

  const loadAttendance = async () => {
    setLoading(true)
    try {
      const result = (await getStaffAttendanceByDate({
        data: { date },
      })) as {
        staff: {
          id: string
          name: string
          defaultCheckIn: string | null
          defaultCheckOut: string | null
        }[]
        records: {
          userId: string
          status: string
          leaveType: string | null
          checkIn: string | null
          checkOut: string | null
          notes: string | null
          markedByName: string | null
          updatedAt: Date | string | null
        }[]
      }
      setSavedRecords(result.records)

      const records = result.staff.map((s): StaffRecord => {
        const existing = result.records.find((r) => r.userId === s.id)
        const savedType = existing?.leaveType
        return {
          userId: s.id,
          name: s.name,
          // Rows predate the status enum, so narrow defensively.
          status:
            (existing?.status as StaffAttendanceStatus | undefined) ??
            'present',
          leaveType:
            savedType === 'casual' || savedType === 'sick' ? savedType : null,
          checkIn: existing?.checkIn ?? s.defaultCheckIn ?? '',
          checkOut: existing?.checkOut ?? s.defaultCheckOut ?? '',
          notes: existing?.notes ?? '',
        }
      })
      setStaff(records)
      setLoaded(true)
    } catch {
      setStaff([])
      setSavedRecords([])
      setLoaded(false)
    } finally {
      setLoading(false)
    }
  }

  const summary = useMemo(
    () => ({
      total: staff.length,
      present: staff.filter((s) => s.status === 'present').length,
      absent: staff.filter((s) => s.status === 'absent').length,
      late: staff.filter((s) => s.status === 'late').length,
      leave: staff.filter((s) => s.status === 'leave').length,
    }),
    [staff],
  )

  const setStatus = (
    userId: string,
    status: StaffAttendanceStatus,
    leaveType: LeaveType | null = null,
  ) => {
    setStaff((prev) =>
      prev.map((s) => (s.userId === userId ? { ...s, status, leaveType } : s)),
    )
  }

  // Balances for the school year of the date being marked. Counts saved
  // records only, so it updates after Save.
  const leaveYear = fyStartYearOf(date)
  const { data: leave } = useQuery({
    queryKey: ['leave-balances', leaveYear],
    queryFn: () => getLeaveBalances({ data: { year: leaveYear } }),
    enabled: loaded,
  })
  const usedByUser = new Map((leave?.used ?? []).map((u) => [u.userId, u]))

  const setField = (
    userId: string,
    field: 'checkIn' | 'checkOut' | 'notes',
    value: string,
  ) => {
    setStaff((prev) =>
      prev.map((s) => (s.userId === userId ? { ...s, [field]: value } : s)),
    )
  }

  const saveMutation = useMutation({
    mutationFn: () =>
      markStaffAttendance({
        data: {
          date,
          records: staff.map((s) => ({
            userId: s.userId,
            status: s.status,
            leaveType: s.leaveType ?? undefined,
            checkIn: s.checkIn || undefined,
            checkOut: s.checkOut || undefined,
            notes: s.notes || undefined,
          })),
        },
      }),
    onSuccess: async ({ leaveOnly }) => {
      toast.success(
        leaveOnly
          ? 'Planned leave saved (future date: only CL/SL are kept)'
          : 'Staff attendance saved',
      )
      queryClient.invalidateQueries({ queryKey: ['leave-balances'] })
      queryClient.invalidateQueries({ queryKey: ['staff-attendance'] })
      const fresh = await getStaffAttendanceByDate({ data: { date } })
      setSavedRecords(fresh.records)
    },
    onError: () => toast.error('Failed to save staff attendance'),
  })

  // Undo: delete every staff record saved for this date.
  const clearMutation = useMutation({
    mutationFn: () => clearStaffAttendance({ data: { date } }),
    onSuccess: async ({ deleted }) => {
      toast.success(
        `Cleared ${deleted} staff record${deleted === 1 ? '' : 's'} for ${date}`,
      )
      queryClient.invalidateQueries({ queryKey: ['leave-balances'] })
      queryClient.invalidateQueries({ queryKey: ['staff-attendance'] })
      await loadAttendance()
    },
    onError: () => toast.error('Failed to clear staff attendance'),
  })

  // A future day only keeps planned leave (the server drops the rest).
  const isFuture = date > schoolToday()

  const statusVariant = (status: string) => {
    switch (status) {
      case 'present':
        return 'default' as const
      case 'absent':
        return 'destructive' as const
      case 'late':
        return 'warning' as const
      case 'leave':
        return 'success' as const
      default:
        return 'outline' as const
    }
  }

  return (
    <div className="space-y-4">
      <Card className="max-w-fit border-0 bg-transparent shadow-none">
        <CardContent>
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-2">
              <Label>Date</Label>
              <Input
                type="date"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value)
                  setLoaded(false)
                }}
                className="w-40"
              />
            </div>
            <Button onClick={loadAttendance} disabled={loading}>
              {loading ? (
                <LoadIcon className="h-4 w-4 animate-spin" />
              ) : (
                <LoadIcon className="h-4 w-4" />
              )}
              {loading ? 'Loading...' : 'Load Staff'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {loaded && staff.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium text-muted-foreground">
              {date}
            </span>
            <Badge variant="outline">{summary.total} staff</Badge>
            <Badge variant="default">{summary.present} present</Badge>
            <Badge variant="destructive">{summary.absent} absent</Badge>
            <Badge variant="warning">{summary.late} late</Badge>
            <Badge variant="success">{summary.leave} leave</Badge>
            <LastSavedBy records={savedRecords} />
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">#</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-60">Actions</TableHead>
                {leave?.policy && <TableHead>Leave used</TableHead>}
                <TableHead className="w-28">Check In</TableHead>
                <TableHead className="w-28">Check Out</TableHead>
                <TableHead>Notes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {staff.map((s, i) => (
                <TableRow key={s.userId}>
                  <TableCell className="text-muted-foreground">
                    {i + 1}
                  </TableCell>
                  <TableCell className="font-medium">{s.name}</TableCell>
                  <TableCell>
                    <Badge variant={statusVariant(s.status)}>
                      {attendanceStatusLabel(s.status, s.leaveType)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button
                        variant={s.status === 'present' ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setStatus(s.userId, 'present')}
                      >
                        P
                      </Button>
                      <Button
                        variant={
                          s.status === 'absent' ? 'destructive' : 'outline'
                        }
                        size="sm"
                        onClick={() => setStatus(s.userId, 'absent')}
                      >
                        A
                      </Button>
                      <Button
                        variant={s.status === 'late' ? 'warning' : 'outline'}
                        size="sm"
                        onClick={() => setStatus(s.userId, 'late')}
                      >
                        L
                      </Button>
                      <Button
                        variant={
                          s.status === 'leave' && s.leaveType === 'casual'
                            ? 'success'
                            : 'ghost'
                        }
                        size="sm"
                        title="Casual leave"
                        onClick={() => setStatus(s.userId, 'leave', 'casual')}
                      >
                        CL
                      </Button>
                      <Button
                        variant={
                          s.status === 'leave' && s.leaveType === 'sick'
                            ? 'success'
                            : 'ghost'
                        }
                        size="sm"
                        title="Sick leave"
                        onClick={() => setStatus(s.userId, 'leave', 'sick')}
                      >
                        SL
                      </Button>
                    </div>
                  </TableCell>
                  {leave?.policy && (
                    <TableCell>
                      <LeaveBalanceCompact
                        policy={leave.policy}
                        used={usedByUser.get(s.userId)}
                      />
                    </TableCell>
                  )}
                  <TableCell>
                    <Input
                      type="time"
                      value={s.checkIn}
                      onChange={(e) =>
                        setField(s.userId, 'checkIn', e.target.value)
                      }
                      className="h-8 w-full"
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      type="time"
                      value={s.checkOut}
                      onChange={(e) =>
                        setField(s.userId, 'checkOut', e.target.value)
                      }
                      className="h-8 w-full"
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      value={s.notes}
                      onChange={(e) =>
                        setField(s.userId, 'notes', e.target.value)
                      }
                      placeholder="Optional"
                      className="h-8"
                    />
                  </TableCell>
                </TableRow>
              ))}
              {staff.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={leave?.policy ? 8 : 7}
                    className="text-center text-muted-foreground"
                  >
                    No staff members found
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>

          <div className="flex flex-wrap items-center gap-4">
            <Button
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending}
            >
              {saveMutation.isPending
                ? 'Saving...'
                : isFuture
                  ? 'Save Planned Leave'
                  : 'Save Attendance'}
            </Button>
            {savedRecords.length > 0 && (
              <Button
                variant="outline"
                onClick={() => setClearOpen(true)}
                disabled={clearMutation.isPending}
              >
                {clearMutation.isPending ? 'Clearing...' : 'Clear day'}
              </Button>
            )}
            <span className="text-sm text-muted-foreground">
              {isFuture
                ? `${date} is in the future: only CL/SL are saved. Mark everyone else on the day.`
                : `Saves attendance for all ${summary.total} staff members`}
            </span>
          </div>

          <ConfirmDialog
            open={clearOpen}
            onOpenChange={setClearOpen}
            title="Clear this day's staff attendance?"
            description={`Deletes all ${savedRecords.length} staff record${savedRecords.length === 1 ? '' : 's'} saved for ${date}, including any leave (which goes back to the balance).`}
            confirmLabel="Clear day"
            onConfirm={() => clearMutation.mutate()}
          />
        </>
      )}

      {loaded && staff.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No staff members found. Add users with the &quot;staff&quot; role
          first.
        </p>
      )}
    </div>
  )
}

// ── History tab ───────────────────────────────────────────────

interface StaffAttendanceRecord {
  id: number
  date: string
  status: string
  leaveType: string | null
  checkIn: string | null
  checkOut: string | null
  notes: string | null
  userId: string
  staffName: string | null
  staffEmail: string | null
  markedByName: string | null
  markedAt: Date | string | null
}

const logStatusVariant = (status: string) => {
  switch (status) {
    case 'present':
      return 'default' as const
    case 'absent':
      return 'destructive' as const
    case 'late':
      return 'warning' as const
    case 'leave':
      return 'success' as const
    default:
      return 'outline' as const
  }
}

const historyColumns: ColumnDef<StaffAttendanceRecord>[] = [
  {
    accessorKey: 'date',
    header: 'Date',
    cell: ({ row }) => formatDate(row.getValue('date')),
  },
  {
    accessorKey: 'staffName',
    header: 'Staff',
    cell: ({ row }) => (
      <span className="font-medium">
        {(row.getValue('staffName') as string | null) ?? '-'}
      </span>
    ),
    filterFn: (row, _id, value) => {
      if (!value || value === 'all') return true
      return row.getValue('staffName') === value
    },
  },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => {
      const status = row.getValue('status') as string
      return (
        <Badge className="capitalize" variant={logStatusVariant(status)}>
          {attendanceStatusLabel(status, row.original.leaveType)}
        </Badge>
      )
    },
    filterFn: (row, _id, value) => {
      if (!value || value === 'all') return true
      return row.getValue('status') === value
    },
  },
  {
    accessorKey: 'checkIn',
    header: 'Check In',
    cell: ({ row }) => row.getValue('checkIn') ?? '-',
  },
  {
    accessorKey: 'checkOut',
    header: 'Check Out',
    cell: ({ row }) => row.getValue('checkOut') ?? '-',
  },
  {
    accessorKey: 'notes',
    header: 'Notes',
    cell: ({ row }) => (
      <span className="text-muted-foreground">
        {(row.getValue('notes') as string | null) ?? '-'}
      </span>
    ),
  },
  {
    accessorKey: 'markedByName',
    header: 'Marked by',
    cell: ({ row }) => (
      <MarkedBy name={row.original.markedByName} at={row.original.markedAt} />
    ),
  },
  monthColumn<StaffAttendanceRecord>(),
]

function StaffAttendanceHistory() {
  const [filteredRows, setFilteredRows] = useState<StaffAttendanceRecord[]>([])

  const { data: records = [], isLoading } = useQuery({
    queryKey: ['staff-attendance', 'all'],
    queryFn: () =>
      listStaffAttendance({ data: {} }) as Promise<StaffAttendanceRecord[]>,
  })

  const summary = useMemo(
    () => ({
      total: filteredRows.length,
      present: filteredRows.filter((r) => r.status === 'present').length,
      absent: filteredRows.filter((r) => r.status === 'absent').length,
      late: filteredRows.filter((r) => r.status === 'late').length,
      leave: filteredRows.filter((r) => r.status === 'leave').length,
    }),
    [filteredRows],
  )

  const monthOptions = useMemo(
    () => monthFilterOptions(records.map((r) => r.date)),
    [records],
  )

  const staffOptions = useMemo(() => {
    const names = new Set<string>()
    for (const r of records) if (r.staffName) names.add(r.staffName)
    return [
      { label: 'All staff', value: 'all' },
      ...Array.from(names)
        .sort((a, b) => a.localeCompare(b))
        .map((name) => ({ label: name, value: name })),
    ]
  }, [records])

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-6 w-24 rounded-full" />
          ))}
        </div>
        <Card>
          <CardContent className="p-0">
            <div className="flex gap-2 border-b p-4">
              <Skeleton className="h-9 w-48" />
              <Skeleton className="h-9 w-32" />
            </div>
            <div className="divide-y">
              {Array.from({ length: 6 }).map((_, r) => (
                <div key={r} className="flex items-center gap-4 px-4 py-3">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-4 w-20" />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  const summaryBar = (
    <div className="mb-2 flex flex-wrap items-center gap-2">
      <Badge variant="outline">Total: {summary.total}</Badge>
      <Badge variant="default">Present: {summary.present}</Badge>
      <Badge variant="destructive">Absent: {summary.absent}</Badge>
      <Badge variant="warning">Late: {summary.late}</Badge>
      <Badge variant="success">Leave: {summary.leave}</Badge>
    </div>
  )

  return (
    <div className="space-y-4">
      <CustomDataTable
        columns={historyColumns}
        data={records}
        showDatePicker
        dateField="date"
        onFilteredRowsChange={setFilteredRows}
        summarySlot={summaryBar}
        hiddenColumns={[MONTH_COLUMN_ID]}
        filters={[
          {
            column: MONTH_COLUMN_ID,
            placeholder: 'Filter by month',
            label: 'Month',
            type: 'select',
            options: monthOptions,
          },
          {
            column: 'staffName',
            placeholder: 'Select staff...',
            label: 'Staff',
            type: 'combobox',
            options: staffOptions,
            emptyText: 'No staff found.',
          },
          {
            column: 'status',
            placeholder: 'Filter by status',
            label: 'Status',
            type: 'select',
            options: [
              { label: 'All', value: 'all' },
              { label: 'Present', value: 'present' },
              { label: 'Absent', value: 'absent' },
              { label: 'Late', value: 'late' },
              { label: 'Leave', value: 'leave' },
            ],
          },
        ]}
      />
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────

function StaffAttendancePage() {
  // Auditors are view-only: history, no marking.
  const isAuditor = useIsAuditor()
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Staff Attendance</h1>
      <Tabs defaultValue={isAuditor ? 'history' : 'mark'}>
        <TabsList>
          {!isAuditor && (
            <TabsTrigger value="mark">Mark Attendance</TabsTrigger>
          )}
          <TabsTrigger value="history">View History</TabsTrigger>
          <TabsTrigger value="timings">Timings</TabsTrigger>
        </TabsList>
        {!isAuditor && (
          <TabsContent value="mark">
            <StaffAttendanceMarker />
          </TabsContent>
        )}
        <TabsContent value="history">
          <StaffAttendanceHistory />
        </TabsContent>
        <TabsContent value="timings">
          <StaffTimings />
        </TabsContent>
      </Tabs>
    </div>
  )
}
