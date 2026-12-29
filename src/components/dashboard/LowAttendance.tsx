import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { ColumnDef } from '@tanstack/react-table'
import { Badge } from '#/components/ui/badge'
import { Label } from '#/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { classLabel } from '#/lib/class-label'
import {
  LOW_ATTENDANCE_DAYS,
  LOW_ATTENDANCE_PERCENT,
  RECENT_PERIOD,
  monthsBySchoolYear,
} from '#/lib/low-attendance'
import { academicYearLabel } from '#/lib/financial-year'
import { listAttendanceMonths, listLowAttendance } from '#/server/attendance'
import { CustomDataTable } from './CustomDataTable'

type LowAttendanceRow = Awaited<ReturnType<typeof listLowAttendance>>[number]

const columns: ColumnDef<LowAttendanceRow>[] = [
  {
    accessorKey: 'studentName',
    header: 'Student',
    cell: ({ row }) => (
      <Link
        to="/dashboard/students/$studentId"
        params={{ studentId: String(row.original.id) }}
        className="font-medium text-primary hover:underline"
      >
        {row.original.studentName}
        {row.original.admissionNumber && (
          <span className="ml-2 text-xs text-muted-foreground">
            ({row.original.admissionNumber})
          </span>
        )}
      </Link>
    ),
  },
  {
    id: 'class',
    header: 'Class',
    accessorFn: (r) => classLabel(r.className, r.classSection),
  },
  {
    id: 'rate',
    header: 'Attendance',
    accessorFn: (r) => r.present / r.marked,
    cell: ({ row }) => (
      // Rounded down, so 74.6% doesn't read as 75%.
      <Badge variant="destructive">
        {Math.floor((row.original.present * 100) / row.original.marked)}%
      </Badge>
    ),
  },
  { accessorKey: 'present', header: 'Present' },
  { accessorKey: 'late', header: 'Late' },
  { accessorKey: 'absent', header: 'Absent' },
  { accessorKey: 'marked', header: 'Days marked' },
]

export function LowAttendance() {
  // Starts on the alert's own period, so the list matches its count.
  const [period, setPeriod] = useState(RECENT_PERIOD)
  const { data: months = [] } = useQuery({
    queryKey: ['attendance', 'months'],
    queryFn: () => listAttendanceMonths(),
  })
  const {
    data = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['attendance', 'low', period],
    queryFn: () => listLowAttendance({ data: { period } }),
  })

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Label htmlFor="low-attendance-period">Period</Label>
        <Select value={period} onValueChange={setPeriod}>
          <SelectTrigger id="low-attendance-period" className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={RECENT_PERIOD}>
              Last {LOW_ATTENDANCE_DAYS} days
            </SelectItem>
            {monthsBySchoolYear(months).map(({ startYear, months: list }) => (
              <SelectGroup key={startYear}>
                <SelectLabel>{academicYearLabel(startYear)}</SelectLabel>
                <SelectItem value={`year:${startYear}`}>
                  Whole year {academicYearLabel(startYear)}
                </SelectItem>
                {list.map((month) => (
                  <SelectItem key={month} value={`month:${month}`}>
                    {format(parseISO(`${month}-01`), 'MMMM yyyy')}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>
      <p className="text-sm text-muted-foreground">
        Students present on fewer than {LOW_ATTENDANCE_PERCENT}% of their marked
        days in this period. Late days don&apos;t count as present.
      </p>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : isError ? (
        <p className="text-sm text-destructive">
          Couldn&apos;t load the list. Please refresh the page.
        </p>
      ) : data.length === 0 ? (
        <p className="text-sm">No students have low attendance.</p>
      ) : (
        <CustomDataTable
          key={period}
          tableId="low-attendance"
          columns={columns}
          data={data}
        />
      )}
    </div>
  )
}
