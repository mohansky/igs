import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { ColumnDef } from '@tanstack/react-table'
import { Badge } from '#/components/ui/badge'
import { classLabel } from '#/lib/class-label'
import {
  LOW_ATTENDANCE_DAYS,
  LOW_ATTENDANCE_PERCENT,
} from '#/lib/low-attendance'
import { listLowAttendance } from '#/server/attendance'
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
  const {
    data = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['attendance', 'low'],
    queryFn: () => listLowAttendance(),
  })

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Loading...</p>
  }
  if (isError) {
    return (
      <p className="text-sm text-destructive">
        Couldn&apos;t load the list. Please refresh the page.
      </p>
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Students present on fewer than {LOW_ATTENDANCE_PERCENT}% of their marked
        days in the last {LOW_ATTENDANCE_DAYS} days. Late days don&apos;t count
        as present.
      </p>
      {data.length === 0 ? (
        <p className="text-sm">No students have low attendance.</p>
      ) : (
        <CustomDataTable
          tableId="low-attendance"
          columns={columns}
          data={data}
        />
      )}
    </div>
  )
}
