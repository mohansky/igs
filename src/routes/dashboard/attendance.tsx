import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { AttendanceMarker } from '#/components/dashboard/AttendanceMarker'
import { AttendanceHistory } from '#/components/dashboard/AttendanceHistory'
import { AttendanceLog } from '#/components/dashboard/AttendanceLog'
import { LowAttendance } from '#/components/dashboard/LowAttendance'
import { getChildrenByParent } from '#/server/students'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { Skeleton } from '#/components/ui/skeleton'
import { Card, CardContent } from '#/components/ui/card'

const ATTENDANCE_TABS = ['mark', 'history', 'low'] as const
type AttendanceTab = (typeof ATTENDANCE_TABS)[number]

export const Route = createFileRoute('/dashboard/attendance')({
  // ?tab=low etc., so the dashboard alert can link to a tab.
  validateSearch: (
    search: Record<string, unknown>,
  ): { tab?: AttendanceTab } => ({
    tab: ATTENDANCE_TABS.includes(search.tab as AttendanceTab)
      ? (search.tab as AttendanceTab)
      : undefined,
  }),
  component: AttendancePage,
})

function AttendancePage() {
  const { session } = Route.useRouteContext()
  const userRole = (session.user as { role?: string }).role ?? 'student'
  const { tab = 'mark' } = Route.useSearch()
  const navigate = Route.useNavigate()
  const isStaffOrAdmin = userRole === 'admin' || userRole === 'staff'
  // Auditors are view-only: the history log, no marking.
  const isAuditor = userRole === 'auditor'

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Attendance</h1>

      {isAuditor ? (
        <AttendanceLog />
      ) : isStaffOrAdmin ? (
        <Tabs
          value={tab}
          onValueChange={(next) =>
            navigate({
              // The first tab is the default, so leave it out of the URL.
              search: {
                tab: next === 'mark' ? undefined : (next as AttendanceTab),
              },
              replace: true,
            })
          }
        >
          <TabsList>
            <TabsTrigger value="mark">Mark Attendance</TabsTrigger>
            <TabsTrigger value="history">View History</TabsTrigger>
            <TabsTrigger value="low">Low Attendance</TabsTrigger>
          </TabsList>
          <TabsContent value="mark">
            <AttendanceMarker />
          </TabsContent>
          <TabsContent value="history">
            <AttendanceLog />
          </TabsContent>
          <TabsContent value="low">
            <LowAttendance />
          </TabsContent>
        </Tabs>
      ) : (
        <ParentAttendanceView />
      )}
    </div>
  )
}

function ParentAttendanceView() {
  const { data: children = [], isLoading } = useQuery({
    queryKey: ['children'],
    queryFn: () => getChildrenByParent(),
  })

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="flex gap-2">
          <Skeleton className="h-9 w-28" />
          <Skeleton className="h-9 w-28" />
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
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (children.length > 0) {
    return (
      <Tabs defaultValue={String(children[0].id)}>
        <TabsList>
          {children.map((child) => (
            <TabsTrigger key={child.id} value={String(child.id)}>
              {child.studentName}
            </TabsTrigger>
          ))}
        </TabsList>
        {children.map((child) => (
          <TabsContent key={child.id} value={String(child.id)}>
            <AttendanceHistory studentProfileId={child.id} />
          </TabsContent>
        ))}
      </Tabs>
    )
  }

  // Fallback: no children linked
  return <AttendanceHistory />
}
